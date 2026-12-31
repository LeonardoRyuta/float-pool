// Private mode: what a refusal of the node leads to (web/src/app/calm.ts).
import assert from "node:assert/strict";
import test from "node:test";
import { calm, isRefusal, REST_MS } from "../../web/src/app/calm";

const busy = Object.assign(new Error("HTTP"), { status: 429 });
function node() {
  const seen: { method: string; retryCount?: number }[] = [];
  const state = { answer: (): unknown => "0x1", time: 0, acting: false, seen };
  const ask = calm(async ({ method }, options) => (seen.push({ method, ...options }), state.answer()), () => state.acting, () => state.time);
  return { state, seen, ask: (method: string) => ask({ method }) };
}
const refuse = () => { throw busy; };

test("a refusal is told from a request without an answer, also as the cause of another error", () => {
  assert.equal(isRefusal(new Error("outer", { cause: busy })), true);
  assert.equal(isRefusal({ code: -32005 }), true);
  assert.equal(isRefusal({ status: 503 }), true);
  for (const other of [new Error("fetch failed"), { status: 404 }, { code: 3 }, undefined]) assert.equal(isRefusal(other), false);
});

test("after a refusal the reads rest, the last block is still asked for, and its answer ends the rest", async () => {
  const { state, seen, ask } = node();
  state.answer = refuse;
  await assert.rejects(ask("eth_call"), busy);
  for (const method of ["eth_call", "eth_getBalance", "eth_getTransactionReceipt"]) await assert.rejects(ask(method), busy);
  assert.deepEqual(seen, [{ method: "eth_call", retryCount: 0 }]);
  await assert.rejects(ask("eth_blockNumber"), busy);
  assert.equal(seen.length, 2);
  state.answer = () => "0x2";
  await assert.rejects(ask("eth_call"), busy);
  assert.equal(await ask("eth_blockNumber"), "0x2");
  assert.equal(await ask("eth_call"), "0x2");
});

test("the rest ends by itself, and no answer at all is no reason for one", async () => {
  const { state, ask } = node();
  state.answer = refuse;
  await assert.rejects(ask("eth_call"));
  state.answer = () => "0x2";
  state.time = REST_MS;
  assert.equal(await ask("eth_call"), "0x2");
  state.answer = () => { throw new Error("timeout"); };
  await assert.rejects(ask("eth_call"), /timeout/);
  state.answer = () => "0x3";
  assert.equal(await ask("eth_call"), "0x3");
});

test("an action and a transaction keep viem's own patience", async () => {
  const { state, seen, ask } = node();
  state.answer = refuse;
  await assert.rejects(ask("eth_sendRawTransaction"));
  state.acting = true;
  await assert.rejects(ask("eth_call"));
  await assert.rejects(ask("eth_call"));
  assert.deepEqual(seen, [{ method: "eth_sendRawTransaction" }, { method: "eth_call" }, { method: "eth_call" }]);
});
