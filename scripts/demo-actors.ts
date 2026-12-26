// pnpm demo:actors <netted|refusal|visitor> [--skip <name>]...
// Scripted cast actions. `--skip ana|ben|cy|dee` leaves that person's actions to the human on camera; `--skip close`
// leaves closing to the keeper. The amounts chosen for the round driven are appended to stage.json.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { abis, formatDollars, readRound } from "@float/core";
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
  if (flag !== "--skip" || !name || !["ana", "ben", "cy", "dee", "close"].includes(name)) fail(usage());
  skip.add(name);
}
if (scene !== "netted" && scene !== "refusal" && scene !== "visitor") fail(usage());

await env.assertChain();
const d = env.deployment();
if (setting("KEEPER_PAUSED")) fail("KEEPER_PAUSED is set (emergency stop): nothing sent");
const found = readStage();
const stage = found && found.pool === d.pool ? found : null;
const say = (message: string) => console.log(message);
const log = (event: string, extra: Record<string, unknown> = {}) =>
  say(`  ${event} ${Object.entries(extra).map(([k, v]) => `${k}=${v}`).join(" ")}`);

if (scene === "netted") await netted(need(stage));
else if (scene === "refusal") await refusal(need(stage));
else await visitor();
env.closeZama();
process.exit(0);

function usage(): string {
  return "usage: pnpm demo:actors <netted|refusal|visitor> [--skip ana|ben|cy|dee|close]";
}
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
function need(s: Stage | null): Stage {
  return s ?? fail("no staged cast for this deployment: run `pnpm demo:stage --fresh` first");
}

/** Beats A2 and A3: Ana pays Ben 80; Ben leaves with it, Ana joins 200, Cy's 100 is in: Venus sees 220. */
async function netted(s: Stage): Promise<void> {
  const cast = (name: CastName) => env.who(s.keys[name]);
  const [ana, ben, cy] = [cast("ana"), cast("ben"), cast("cy")];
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
  if (!skip.has("cy") && (await env.memberKinds(round, cy.address)) === 0) {
    await (await cy.act()).join(100n * env.DOLLAR);
    disclose(s, round, cy.address, "joins", 100n * env.DOLLAR);
    writeStage(s);
    say("cy: joined 100");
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
