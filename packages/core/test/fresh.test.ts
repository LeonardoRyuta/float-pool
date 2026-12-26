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

test("a revert is not asked again, and without a transaction nothing is pinned", async () => {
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
  const { ask, asked } = rpc(() => 0);
  await freshRequest(ask)({ method: "eth_call", params: [{}, "latest"] });
  assert.deepEqual(asked, ["eth_call latest"]);
});
