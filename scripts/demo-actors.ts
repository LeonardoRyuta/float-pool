// pnpm demo:actors <round1|netted|refusal|visitor> [--skip <name>]...
// Scripted cast actions. `--skip ana|ben|cy|dee` leaves that person's actions to the human on camera; `--skip close`
// leaves closing to the keeper. The amounts chosen for the round driven are appended to stage.json.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { abis, formatDollars, readMember, readRound, readRoundTxs } from "@float/core";
import { keysDir, setting } from "@float/core/node";
import { parseEventLogs } from "viem";
import { generatePrivateKey } from "viem/accounts";
import * as env from "../keeper/env.js";
import { finishRound } from "../keeper/finish.js";
import { disclose, readStage, writeStage, type CastName, type Stage } from "../keeper/stage.js";

const args = process.argv.slice(2).filter((a) => a !== "--" && a !== "--local");
const scene = args.shift();
const skip = new Set<string>();
while (args.length) {
  const flag = args.shift();
  const name = args.shift();
  if (scene === "round1" || flag !== "--skip" || !name || !["ana", "ben", "cy", "dee", "close"].includes(name)) fail(usage());
  skip.add(name);
}
if (scene !== "round1" && scene !== "netted" && scene !== "refusal" && scene !== "visitor") fail(usage());

await env.assertChain();
const d = env.deployment();
if (setting("KEEPER_PAUSED")) fail("KEEPER_PAUSED is set (emergency stop): nothing sent");
const found = readStage();
const stage = found && found.pool === d.pool ? found : null;
const say = (message: string) => console.log(message);
const log = (event: string, extra: Record<string, unknown> = {}) =>
  say(`  ${event} ${Object.entries(extra).map(([k, v]) => `${k}=${v}`).join(" ")}`);

if (scene === "round1") await round1(need(stage));
else if (scene === "netted") await netted(need(stage));
else if (scene === "refusal") await refusal(need(stage));
else await visitor();
env.closeZama();
process.exit(0);

function usage(): string {
  return "usage: pnpm demo:actors <round1 | netted|refusal|visitor [--skip ana|ben|cy|dee|close]>";
}
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
function need(s: Stage | null): Stage {
  return s ?? fail("no staged cast for this deployment: run `pnpm demo:stage --fresh` first");
}

/**
 * The keeper finishes a round of five on its own. Straight after `demo:stage --fresh`, with `ROUND_MIN_MEMBERS=5 pnpm
 * keeper --loop --no-house` running: Ana pays Ben, then Ben leaves and Ana and Eli join beside Cy and Dee. Nobody here closes, settles or claims; the
 * script waits and then checks on chain who sent each of those transactions.
 */
async function round1(s: Stage): Promise<void> {
  const names = ["ana", "ben", "cy", "dee", "eli"] as const;
  const cast = Object.fromEntries(names.map((n) => [n, env.who(s.keys[n])])) as Record<CastName, env.Who>;
  const round = await env.currentRound();
  const waiting = (await readRound(env.pc, d, round)).members;
  if (waiting.length !== 2 || ![cast.cy, cast.dee].every((w) => waiting.some((m) => env.sameAddress(m, w.address))))
    fail(`round ${round} should hold the joins of Cy and Dee and nothing else: run \`pnpm demo:stage --fresh\` first. Nothing sent`);
  await (await cast.ana.act()).pay(cast.ben.address, 80n * env.DOLLAR);
  say("ana: paid ben 80.00 (amount sealed on chain)");

  // At the same time: with three members in, the keeper may close at its next pass.
  const joins = { ana: 200n, eli: 30n } as const;
  await Promise.all([
    (async () => (await cast.ben.act()).leave("all"))(),
    ...(Object.keys(joins) as (keyof typeof joins)[]).map(async (n) => (await cast[n].act()).join(joins[n] * env.DOLLAR)),
  ]);
  const started = Date.now();
  const kinds = await Promise.all(names.map((n) => env.memberKinds(round, cast[n].address)));
  const late = names.filter((_, i) => kinds[i] === 0);
  if (kinds[1] !== 0) disclose(s, round, cast.ben.address, "exits", 80n * env.DOLLAR);
  for (const n of ["ana", "eli"] as const) if (!late.includes(n)) disclose(s, round, cast[n].address, "joins", joins[n] * env.DOLLAR);
  writeStage(s);
  if (late.length) fail(`the keeper closed round ${round} before ${late.join(" and ")} got in: stage a fresh cast and run again`);
  say(`round ${round} has five members; nobody here sends anything more`);

  const paidIn = async (n: CastName) => (await env.poolRead<readonly [number, bigint, bigint]>("memberInfo", [BigInt(round), cast[n].address]))[2];
  while ((await Promise.all(names.map(paidIn))).some((block) => block === 0n)) {
    if (Date.now() - started > 180_000) fail("not finished after 180 s: is `ROUND_MIN_MEMBERS=5 pnpm keeper --loop --no-house` running?");
    await env.sleep(2000);
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  const { closeTx, settleTx } = await readRoundTxs(env.pc, d, round);
  const claims = await Promise.all(names.map(async (n) => (await readMember(env.pc, d, round, cast[n].address)).claimTx));
  if (!closeTx || !settleTx || claims.some((c) => !c)) fail(`round ${round} is finished, but this node does not serve all of its transactions`);
  const senders = await Promise.all([closeTx, settleTx, ...claims].map(async (hash) => (await env.pc.getTransaction({ hash: hash! })).from));
  const own = senders.filter((from) => names.some((n) => env.sameAddress(from, cast[n].address)));
  if (own.length) fail(`${own.length} of the close, settle and claim transactions came from a member, not from the keeper`);
  say(`close  ${closeTx}\nsettle ${settleTx}`);
  names.forEach((n, i) => say(`claim  ${claims[i]}  (${n})`));
  const net = (await readRound(env.pc, d, round)).netSupply ?? 0n;
  say(`round ${round}: closed, settled (${formatDollars(net)} U supplied) and five claims in ${seconds} s, none sent by a member`);
}

/** Beats A2 and A3: Ana pays Ben 80; Ben leaves with it, Ana joins 200, Cy's 60 and Dee's 40 are in: Venus sees 220. */
async function netted(s: Stage): Promise<void> {
  const cast = (name: CastName) => env.who(s.keys[name]);
  const [ana, ben] = [cast("ana"), cast("ben")];
  const round = await env.currentRound();
  if (!skip.has("ana")) {
    await (await ana.act()).pay(ben.address, 80n * env.DOLLAR);
    say("ana: paid ben 80.00 (amount sealed on chain)");
  }
  if (!skip.has("ben")) {
    const act = await ben.act();
    if ((await act.balances()).shareUnits === 0n) fail("ben has no pool balance: he has not been paid yet");
    await act.leave("all");
    disclose(s, round, ben.address, "exits", 80n * env.DOLLAR);
    writeStage(s);
    say("ben: left the pool with all of it");
  }
  if (!skip.has("ana")) {
    await (await ana.act()).join(200n * env.DOLLAR);
    disclose(s, round, ana.address, "joins", 200n * env.DOLLAR);
    writeStage(s);
    say("ana: joined 200");
  }
  for (const [name, dollars] of [["cy", 60n], ["dee", 40n]] as const) {
    const w = cast(name);
    if (skip.has(name) || (await env.memberKinds(round, w.address)) !== 0) continue; // the staging put them in
    await (await w.act()).join(dollars * env.DOLLAR);
    disclose(s, round, w.address, "joins", dollars * env.DOLLAR);
    writeStage(s);
    say(`${name}: joined ${dollars}`);
  }
  // While the human still has to act, closing would leave them out of the round.
  if (skip.has("close") || skip.has("ana") || skip.has("ben")) return say(`round ${round} left open`);
  await closeAndFinish(round);
  const net = (await readRound(env.pc, d, round)).netSupply ?? 0n;
  say(`round ${round} settled: ${formatDollars(net)} U supplied to Venus`);
}

async function closeAndFinish(round: number): Promise<void> {
  const deployer = await env.who("deployer").act();
  if ((await readRound(env.pc, d, round)).state === "open") {
    try {
      await deployer.close();
    } catch (error) {
      if ((await readRound(env.pc, d, round)).state === "open") throw error;
    }
  }
  await finishRound(round, deployer, log);
}

/** Beat A5: Dee leaves alone, close is refused, she takes it back. No close transaction is sent. */
async function refusal(s: Stage): Promise<void> {
  if (skip.has("dee")) return say("dee skipped: nothing to do");
  const dee = env.who(s.keys.dee);
  const act = await dee.act();
  const round = await env.currentRound();
  await act.leave("all");
  say(`dee: left alone in round ${round}`);
  const can = await act.canClose();
  if (can.ok) fail("close would succeed: other members are in the round, so this is not the refusal scene");
  say(`close refused: ${can.members} of ${can.minMembers} members`);
  await act.withdrawPending();
  say("dee: took it back");
}

/** A lone visitor on a fresh key: joins 100, sends nothing else, and waits for the keeper. */
async function visitor(): Promise<void> {
  mkdirSync(join(keysDir(), "visitors"), { recursive: true });
  const name = `visitors/v${Date.now()}`;
  writeFileSync(join(keysDir(), `${name}.key`), generatePrivateKey(), { flag: "wx", mode: 0o600 });
  const w = env.who(name);
  await env.fund(w.address);
  const act = await w.act();
  await act.getTestDollars();
  const sent = await act.addToPool(100n * env.DOLLAR);
  const receipt = await env.pc.getTransactionReceipt({ hash: sent.at(-1)!.hash });
  const round = Number(parseEventLogs({ abi: abis.pool, eventName: "Joined", logs: receipt.logs })[0]!.args.round);
  const joined = Date.now();
  say(`visitor ${w.address} joined 100.00 in round ${round}; sending nothing else`);
  if (stage) {
    stage.labels[w.address] = { label: "Visitor", role: "a fresh key made by demo:actors" };
    disclose(stage, round, w.address, "joins", 100n * env.DOLLAR);
    writeStage(stage);
  }
  const claimed = async () => (await env.poolRead<readonly [number, bigint, bigint]>("memberInfo", [BigInt(round), w.address]))[2] > 0n;
  while (!(await claimed())) {
    if (Date.now() - joined > 180_000) fail("not claimed after 180 s: is a house keeper running (`pnpm keeper --loop --house`)?");
    await env.sleep(2000);
  }
  say(`claimed: round ${round} closed, settled and claimed ${Math.round((Date.now() - joined) / 1000)} s after the join`);
}
