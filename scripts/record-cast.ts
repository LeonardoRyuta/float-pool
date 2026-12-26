// tsx scripts/record-cast.ts [--visitor 0x...]
// Adds the staged cast (FLOAT_KEYS_DIR/stage-97.json) to evidence/casts.json, so that the site names those wallets as ours
// after the recording, and shows the amounts we chose for their rounds. Sends nothing. A netted round's 200 in and 80 out
// were typed in the browser, not by the staging script; they are written down only if they add up to the net on chain.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { disclosedKey, movedVersusSeen, readRound, type Address, type CastInfo } from "@float/core";
import { getAddress } from "viem";
import * as env from "../keeper/env.js";
import { readStage } from "../keeper/stage.js";
import { ROOT } from "@float/core/node";

const FILE = join(ROOT, "evidence", "casts.json");
const U = env.DOLLAR;
if (env.LOCAL) throw new Error("only casts of chain 97 are recorded");
await env.assertChain();

const args = process.argv.slice(2).filter((a) => a !== "--");
const all: CastInfo = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as CastInfo) : { labels: {}, disclosed: {} };
const save = () => writeFileSync(FILE, JSON.stringify(all, null, 2) + "\n");

if (args[0] === "--visitor") {
  all.labels[getAddress(args[1]!)] = { label: "Test visitor", role: "a throwaway wallet of ours, made in the page by a browser test" };
  save();
  console.log(`${args[1]} recorded as a test visitor of ours`);
} else {
  const stage = readStage();
  if (!stage) throw new Error("no staged cast");
  const d = env.deployment();
  if (!env.sameAddress(stage.pool, d.pool)) throw new Error("the staged cast belongs to another pool");
  const who = Object.fromEntries(Object.keys(stage.labels).map((a) => [stage.labels[a as Address]!.label, a as Address]));
  const [ana, ben, cy] = [who.Ana!, who.Ben!, who.Cy!];
  const disclosed: CastInfo["disclosed"] = {};
  for (const [key, amounts] of Object.entries(stage.disclosed)) {
    const id = Number(key.split(":")[1]);
    const round = await readRound(env.pc, d, id);
    const netted = round.members.length === 3 && [ana, ben, cy].every((a) => round.members.some((m) => env.sameAddress(m, a)));
    const said = netted
      ? { joins: { ...amounts.joins, [ana]: String(200n * U), [cy]: String(100n * U) }, exits: { [ben]: String(80n * U) } }
      : amounts;
    const matches = movedVersusSeen({ labels: {}, disclosed: { [disclosedKey(d.pool, id)]: said } }, d, round)?.matchesChain;
    console.log(`round ${id}: ${matches ? "the amounts add up to the net on chain" : "does not add up or is not settled: left out"}`);
    if (matches) disclosed[key] = said;
  }
  // Every cast has a Ben. Two of them on one page have to be told apart; the recorded runs keep the plain names.
  for (const [address, info] of Object.entries(stage.labels)) all.labels[address as Address] = { ...info, label: `${info.label} (test cast ${stage.cast})` };
  Object.assign(all.disclosed, disclosed);
  save();
  console.log(`cast ${stage.cast} recorded in evidence/casts.json`);
}
process.exit(0);
