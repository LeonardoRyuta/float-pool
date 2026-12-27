// Private network mode: nothing leaves except through the function that stands for the mixnet.
import assert from "node:assert/strict";
import { test } from "node:test";
import { keccak256 } from "viem";
import { freshRequest } from "../src/fresh.js";
import { closeOtherWaysOut, DirectConnectionRefused, inFewRequests, mixnetFetch, type Fetch, type Flow } from "../src/route.js";

const SITE = "https://site.example";
const RPC = "https://rpc.example/";

function network(mixnet: Fetch = async () => new Response('{"ok":1}')) {
  const direct: string[] = [];
  const mixed: { url: string; init?: RequestInit }[] = [];
  const flows = new Set<Flow>();
  const own: Fetch = async (input) => {
    direct.push(String(input));
    return String(input).includes("missing") ? new Response("", { status: 404 }) : new Response("file");
  };
  const mix = async (): Promise<Fetch> => async (input, init) => {
    mixed.push({ url: String(input), init });
    return mixnet(input, init);
  };
  const make = (more: Partial<Parameters<typeof mixnetFetch>[0]> = {}) => mixnetFetch({ mix, own, site: SITE, onFlow: (f) => flows.add(f), ...more });
  return { direct, mixed, flows, make };
}

test("route: another host is reached through the mixnet only, this site directly", async () => {
  const { direct, mixed, flows, make } = network();
  const fetch = make();
  const body = JSON.stringify([{ method: "eth_call", params: ["0xsecret"] }, { method: "eth_blockNumber" }, { method: "eth_call" }]);
  assert.deepEqual(await (await fetch(RPC, { method: "POST", body, headers: { "content-type": "application/json" } })).json(), { ok: 1 });
  await fetch(new Request(RPC, { method: "POST", body: "{}" }));
  await fetch(new URL(`${RPC}v2/keyurl`));
  await fetch("guest-wallets.json");
  await fetch(`${SITE}/a.js`);
  await fetch("data:text/plain,hi");
  assert.deepEqual(direct, ["guest-wallets.json", `${SITE}/a.js`, "data:text/plain,hi"]);
  assert.deepEqual(mixed.map((m) => m.url), [RPC, RPC, `${RPC}v2/keyurl`]);
  assert.equal(mixed[0]!.init!.body, body);
  assert.equal(mixed[1]!.init!.body, "{}");
  assert.deepEqual([...flows].map((f) => [f.via, f.what]), [["mixnet", "eth_blockNumber + eth_call"], ["mixnet", "/"], ["mixnet", "/v2/keyurl"]]);
  assert.ok(![...flows].some((f) => JSON.stringify(f).includes("secret")), "the log holds no parameter");
});

test("route: when the mixnet fails or cannot start, the request fails and nothing goes out directly", async () => {
  const broken = network(async () => { throw new Error("exit gone"); });
  await assert.rejects(broken.make()(RPC), /exit gone/);
  await assert.rejects(broken.make({ mix: async () => { throw new Error("no gateway"); } })(RPC), /no gateway/);
  const silent = network((_, init) => new Promise((_ok, no) => init!.signal!.addEventListener("abort", () => no(new Error("timed out")))));
  const keep = setTimeout(() => {}, 5_000); // AbortSignal.timeout does not keep Node alive
  await assert.rejects(silent.make({ timeoutMs: 20 })(RPC), /timed out/);
  clearTimeout(keep);
  assert.deepEqual([...broken.direct, ...silent.direct], []);
  assert.deepEqual([...broken.flows].map((f) => f.error), ["exit gone", "no gateway"]);
});

test("route: a public file comes from this site's copy, and through the mixnet when there is none", async () => {
  const { direct, mixed, flows, make } = network();
  const fetch = make({ copy: (url) => (url.pathname === "/key" ? "zama/key.bin" : url.pathname === "/new" ? "zama/missing.bin" : undefined) });
  assert.equal(await (await fetch("https://files.example/key")).text(), "file");
  await fetch("https://files.example/new");
  await fetch("https://files.example/other");
  assert.deepEqual(direct, ["zama/key.bin", "zama/missing.bin"]);
  assert.deepEqual(mixed.map((m) => m.url), ["https://files.example/new", "https://files.example/other"]);
  assert.deepEqual([...flows].map((f) => f.via), ["site", "mixnet", "mixnet"]);
});

test("route: every other way out of the page or a worker throws and is reported", () => {
  const refused: string[] = [];
  class Real {}
  const scope: any = { fetch: () => "direct", XMLHttpRequest: Real, WebSocket: Real, EventSource: Real, RTCPeerConnection: Real, Worker: Real, navigator: { sendBeacon: () => true } };
  const routed: Fetch = async () => new Response();
  closeOtherWaysOut(scope, routed, (what) => refused.push(what));
  assert.equal(scope.fetch, routed);
  for (const name of ["XMLHttpRequest", "WebSocket", "EventSource", "RTCPeerConnection"]) assert.throws(() => new scope[name]("https://rpc.example"), DirectConnectionRefused);
  assert.throws(() => scope.navigator.sendBeacon("https://rpc.example"), DirectConnectionRefused);
  assert.throws(() => new scope.Worker("https://site.example/assets/zama.js"), DirectConnectionRefused);
  assert.ok(new scope.Worker("blob:https://site.example/1") instanceof Real);
  assert.deepEqual(refused, ["XMLHttpRequest", "WebSocket", "EventSource", "RTCPeerConnection", "sendBeacon", "a worker from a file"]);
  assert.ok(!("WebTransport" in scope), "nothing is added");
});

test("a sent transaction whose answer got lost is looked up before anyone is told it failed", async () => {
  const raw = "0x02f8aa";
  const node = (known: boolean, message: string) => {
    const asked: string[] = [];
    const request = freshRequest(async ({ method, params }) => {
      asked.push(method);
      if (method === "eth_sendRawTransaction") throw new Error(message);
      return known && (params as string[])[0] === keccak256(raw) ? { hash: keccak256(raw) } : null;
    }, undefined, async () => {});
    return { asked, send: () => request({ method: "eth_sendRawTransaction", params: [raw] }) };
  };
  assert.equal(await node(true, "The request took too long").send(), keccak256(raw));
  assert.equal(await node(true, "already known").send(), keccak256(raw));
  await assert.rejects(node(false, "The request took too long").send(), /too long/);
  const poor = node(true, "insufficient funds for gas");
  await assert.rejects(poor.send(), /insufficient/);
  assert.deepEqual(poor.asked, ["eth_sendRawTransaction"]);
});

test("route: reads that come up while others are under way leave together, equal ones once; a transaction goes alone", async () => {
  const bodies: any[] = [];
  const open: (() => void)[] = [];
  const send: Fetch = async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    bodies.push(body);
    await new Promise<void>((done) => open.push(done));
    const answer = (c: any) => ({ jsonrpc: "2.0", id: c.id, result: `${c.method}:${c.params ?? ""}` });
    // In another order than asked, as the standard allows.
    return new Response(JSON.stringify(Array.isArray(body) ? body.map(answer).reverse() : answer(body)));
  };
  const fetch = inFewRequests(send, { lanes: 1, gatherMs: 0 });
  const ask = async (body: unknown) => (await fetch(RPC, { method: "POST", body: JSON.stringify(body) })).json();
  const soon = () => new Promise((done) => setTimeout(done, 20));
  const first = ask({ id: 7, method: "a", params: [1] });
  await soon();
  const rest = [ask({ id: 7, method: "b", params: [1] }), ask([{ id: 1, method: "b", params: [2] }, { id: 2, method: "b", params: [1] }]), ask({ id: 9, method: "b", params: [1] })];
  const tx = ask({ id: 3, method: "eth_sendRawTransaction", params: ["0x"] });
  await soon();
  assert.equal(bodies.length, 2, "the transaction did not wait");
  open.splice(0).forEach((go) => go());
  assert.deepEqual(await first, { jsonrpc: "2.0", id: 7, result: "a:1" });
  assert.equal((await tx).id, 3);
  await soon();
  open.splice(0).forEach((go) => go());
  assert.deepEqual((await Promise.all(rest)).map((r) => (Array.isArray(r) ? r.map((x) => [x.id, x.result]) : [r.id, r.result])), [[7, "b:1"], [[1, "b:2"], [2, "b:1"]], [9, "b:1"]]);
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].length, 2, "asked once each");
});

test("route: a refusal of the whole batch reaches everyone who waits for it", async () => {
  const fetch = inFewRequests(async () => new Response('{"error":{"code":-32005,"message":"limit"}}'), { gatherMs: 0 });
  const answers = await Promise.all([1, 2].map((id) => fetch(RPC, { method: "POST", body: JSON.stringify({ id, method: `m${id}` }) })));
  assert.deepEqual(answers.map((a) => a.status), [502, 502]);
  const broken = inFewRequests(async () => { throw new Error("gone"); }, { gatherMs: 0 });
  await assert.rejects(broken(RPC, { method: "POST", body: '{"id":1,"method":"a"}' }), /gone/);
});
