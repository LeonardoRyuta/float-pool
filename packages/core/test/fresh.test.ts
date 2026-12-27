import assert from "node:assert/strict";
import { test } from "node:test";
import { freshRequest } from "../src/fresh.js";

const hex = (n: number) => `0x${n.toString(16)}`;

/** Two nodes behind one address: every other answer comes from one that is `behind` blocks late. */
function rpc(behind: () => number) {
  let turn = 0;
  const chain = { head: 100, value: new Map([[0, "0x0"]]) };
  const asked: string[] = [];
  const at = (block: number) => [...chain.value].filter(([b]) => b <= block).at(-1)![1];
  const ask = async ({ method, params }: { method: string; params?: unknown }) => {
    const p = (params ?? []) as any[];
    const head = chain.head - (turn++ % 2 ? 0 : behind());
    asked.push(`${method} ${p[1] ?? ""}`.trim());
    if (method === "eth_blockNumber") return hex(head);
    if (method === "eth_getTransactionReceipt") return Number(p[0]) <= head ? { blockNumber: hex(Number(p[0])) } : null;
    if (method === "eth_getBlockByNumber") return Number(p[0]) <= head ? { number: p[0] } : null;
    const block = p[1] === "latest" || p[1] === undefined ? head : Number(p[1]);
    if (block > head) throw new Error("header not found");
    return at(block);
  };
  return { chain, ask, asked };
}

test("after a receipt a late node is asked again instead of believed", async () => {
  let behind = 0;
  const { chain, ask } = rpc(() => behind);
  let clock = 0;
  const request = freshRequest(ask, () => clock, async (ms) => void (clock += ms));
  const read = () => request({ method: "eth_call", params: [{}, "latest"] });
  assert.equal(await read(), "0x0");
  chain.head = 105;
  chain.value.set(105, "0x1");
  behind = 5;
  // The receipt comes from the node that has it; every read after it knows the transaction.
  while (!(await request({ method: "eth_getTransactionReceipt", params: [hex(105)] })));
  for (let i = 0; i < 12; i++) assert.equal(await read(), "0x1");
  for (let i = 0; i < 4; i++) assert.equal(await request({ method: "eth_blockNumber" }), hex(105));
  for (let i = 0; i < 4; i++) assert.ok(await request({ method: "eth_getTransactionReceipt", params: [hex(105)] }));
  for (let i = 0; i < 4; i++) assert.ok(await request({ method: "eth_getBlockByNumber", params: [hex(105), false] }));
  // Without it, the late node's old answer gets through.
  assert.ok((await Promise.all([1, 2].map(() => ask({ method: "eth_call", params: [{}, "latest"] })))).includes("0x0"));
});

test("someone else's transaction: what was read once is not read older from a late node", async () => {
  let behind = 0;
  const { chain, ask } = rpc(() => behind);
  let clock = 0;
  const request = freshRequest(ask, () => clock, async (ms) => void (clock += ms));
  const read = () => request({ method: "eth_call", params: [{}, "latest"] });
  assert.equal(await read(), "0x0");
  // The keeper settles in block 105. This page has no receipt; half of the answers come from a node five blocks late.
  chain.head = 105;
  chain.value.set(105, "0x1");
  behind = 5;
  let settled = false;
  for (let i = 0; i < 40; i++) {
    clock += 700; // so that the look at the head falls on both nodes
    const now = (await read()) === "0x1";
    assert.ok(now || !settled, `read ${i} went back to before the settlement`);
    settled ||= now;
  }
  assert.ok(settled);
});

test("reads that start together share one look at the head, and with no head to be had they are asked as they are", async () => {
  const { ask, asked } = rpc(() => 0);
  const request = freshRequest(ask);
  await Promise.all([1, 2, 3].map(() => request({ method: "eth_call", params: [{}, "latest"] })));
  assert.deepEqual(asked, ["eth_blockNumber", ...Array(3).fill("eth_call 0x64")]);
  const seen: unknown[] = [];
  const blind = freshRequest(async ({ method, params }) => {
    if (method === "eth_blockNumber") throw new Error("not supported");
    seen.push((params as unknown[])[1]);
    return "0x1";
  });
  assert.equal(await blind({ method: "eth_call", params: [{}, "latest"] }), "0x1");
  assert.deepEqual(seen, ["latest"]);
});

test("a second host takes over when the first fails, with the same memory", async (t) => {
  const { createServer } = await import("node:http");
  const { createPublicClient } = await import("viem");
  const { freshHttp } = await import("../src/fresh.js");
  const asked = [0, 0];
  let firstUp = true;
  const urls = await Promise.all([0, 1].map((n) => new Promise<string>((done) => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c)).on("end", () => {
        asked[n]!++;
        if (n === 0 && !firstUp) return void res.writeHead(503).end();
        const { id, method, params } = JSON.parse(body);
        // The second host is ten blocks late: it does not have the block the first one named.
        const late = method === "eth_getBalance" && Number(params[1]) > 90 && asked[1]! < 4;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ jsonrpc: "2.0", id, ...(late && n === 1 ? { error: { code: -32000, message: "header not found" } } : { result: method === "eth_blockNumber" ? hex(n ? 90 : 100) : hex(7) }) }));
      });
    }).listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as { port: number }).port}`));
    t.after(() => server.close());
  })));
  const pc = createPublicClient({ transport: freshHttp(urls) });
  const read = () => pc.getBalance({ address: `0x${"1".repeat(40)}` });
  assert.equal(await read(), 7n);
  assert.equal(asked[1], 0, "the second host is only asked when the first fails");
  firstUp = false;
  assert.equal(await read(), 7n);
  assert.ok(asked[1]! >= 4, "asked again until it had the block that the first host had named");
});

test("a revert is not asked again", async () => {
  let calls = 0;
  const request = freshRequest(async ({ method }) => {
    if (method === "eth_getTransactionReceipt") return { blockNumber: "0x64" };
    if (method === "eth_blockNumber") return "0x64";
    calls++;
    throw new Error("execution reverted");
  });
  await assert.rejects(request({ method: "eth_call", params: [{}, "latest"] }), /reverted/);
  await request({ method: "eth_getTransactionReceipt", params: ["0x1"] });
  await assert.rejects(request({ method: "eth_call", params: [{}, "latest"] }), /reverted/);
  assert.equal(calls, 2);
});

test("a method that no node of chain 97 has is not asked for", async () => {
  const { ask, asked } = rpc(() => 0);
  await assert.rejects(freshRequest(ask)({ method: "eth_fillTransaction", params: [{}] }), { name: "MethodNotFoundRpcError" });
  assert.deepEqual(asked, []);
});
