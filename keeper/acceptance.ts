// The local-chain acceptance check of the keeper (mock chain only). Start `pnpm local` and
// `pnpm keeper --loop --house` first, then: VITE_FLOAT_CHAIN=local pnpm exec tsx keeper/acceptance.ts
// It times: two house members in the open round; one fresh key joins and sends nothing else; its round is closed,
// settled and claimed; the next open round is back at two house members.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { abis, readRound } from "@float/core";
import { keysDir } from "@float/core/node";
import { parseEventLogs } from "viem";
import { generatePrivateKey } from "viem/accounts";
import * as env from "./env.js";

assert.equal(env.CHAIN_ID, 31337, "local chain only");
await env.assertChain();
const houses = [env.who("house1"), env.who("house2")];

async function until(what: string, limitSeconds: number, done: () => Promise<boolean>): Promise<void> {
  const started = Date.now();
  while (!(await done())) {
    assert.ok(Date.now() - started < limitSeconds * 1000, `${what}: not within ${limitSeconds} s`);
    await env.sleep(500);
  }
  console.log(`PASS ${what}: ${((Date.now() - started) / 1000).toFixed(1)} s (limit ${limitSeconds} s)`);
}
const houseSeated = async (round: number) => {
  for (const h of houses) if ((await env.memberKinds(round, h.address)) === 0) return false;
  return true;
};

await until("open round shows two house members", 30, async () => houseSeated(await env.currentRound()));

mkdirSync(join(keysDir(), "visitors"), { recursive: true });
const name = `visitors/a${Date.now()}`;
writeFileSync(join(keysDir(), `${name}.key`), generatePrivateKey(), { flag: "wx", mode: 0o600 });
const visitor = env.who(name);
await env.fund(visitor.address);
const act = await visitor.act();
await act.getTestDollars();
const sent = await act.addToPool(100n * env.DOLLAR);
const receipt = await env.pc.getTransactionReceipt({ hash: sent.at(-1)!.hash });
const round = Number(parseEventLogs({ abi: abis.pool, eventName: "Joined", logs: receipt.logs })[0]!.args.round);
const nonce = await env.pc.getTransactionCount({ address: visitor.address });
console.log(`visitor ${visitor.address} joined round ${round} with ${nonce} transactions sent`);

await until(`round ${round} closed, settled and claimed`, 90, async () => {
  const r = await readRound(env.pc, env.deployment(), round);
  if (r.state !== "settled") return false;
  for (const member of r.members) if (await env.hasPending(round, member)) return false;
  return true;
});
await until("next open round back at two house members", 30, async () => {
  const current = await env.currentRound();
  return current > round && houseSeated(current);
});
assert.equal(await env.pc.getTransactionCount({ address: visitor.address }), nonce, "the visitor sent nothing else");
console.log(`PASS the visitor sent nothing after joining (nonce still ${nonce})`);
env.closeZama();
process.exit(0);
