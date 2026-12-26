// pnpm demo:stage --fresh    stop house seating, retire the old cast, fresh cast, staged four-join round, Cy's 60 and Dee's 40
// pnpm demo:stage --resume   restart house seating (hosted keeper if approved, else a local one) until "house seated"
// Fay, Gus and Hal are persistent: nothing here takes money out of their positions or gives them a new key.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { abis, exchangeRate, formatDollars, readRound, sharesToDollars, type Address } from "@float/core";
import { keysDir, ROOT, setting } from "@float/core/node";
import { generatePrivateKey } from "viem/accounts";
import * as env from "../keeper/env.js";
import { finishRound } from "../keeper/finish.js";
import { hostedApproved, startHosted, stopHosted } from "../keeper/hosted.js";
import { recentHouseKeepers } from "../keeper/log.js";
import { runPass } from "../keeper/pass.js";
import { readStatus } from "../keeper/status.js";
import { rawKey } from "./lib/key.js";
import { refusePersistent } from "./lib/persistent.js";
import { CAST, disclose, readStage, writeStage, type CastName, type Stage } from "../keeper/stage.js";

const STAGED: Record<Exclude<CastName, "ben">, bigint> = { ana: 120n, cy: 90n, dee: 200n, eli: 140n };
/**
 * Two joins wait, not one of 100: Ana knows her own 200 and the 80 she paid Ben, so in a round with a single other joiner
 * she could work that amount out. With two she knows only their sum.
 */
const NEXT = { cy: 60n, dee: 40n } as const;
const VENUS_LIMIT = 1_100n * env.DOLLAR;
const HOUSE = ["house1", "house2"] as const;
/** Our own non-persistent wallets that can make up the numbers so a retiring round can close. Never Ben. */
const FILLERS = ["house1", "house2", "keeper", "deployer"] as const;
const pidFile = () => join(env.stateDir(), `keeper-local-${env.CHAIN_ID}.pid`);

const args = process.argv.slice(2).filter((a) => a !== "--" && a !== "--local");
if (args.length !== 1 || (args[0] !== "--fresh" && args[0] !== "--resume")) fail("usage: pnpm demo:stage --fresh | --resume");

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function say(message: string): void {
  console.log(message);
}
const log = (event: string, extra: Record<string, unknown> = {}) =>
  say(`  ${event} ${Object.entries(extra).map(([k, v]) => `${k}=${v}`).join(" ")}`);

// ---------------------------------------------------------------- stop seating

/** Stops the local keeper that `--resume` started, if it is still the one logging. Returns its process id. */
function stopOwnKeeper(): number | null {
  const { pid } = env.readJson<{ pid: number }>(pidFile(), { pid: 0 });
  // Only a process that logged a house pass just now: a stale id may belong to something else by now.
  if (!pid || !recentHouseKeepers(env.CHAIN_ID, 90).includes(pid)) return null;
  try {
    process.kill(pid);
  } catch {
    return null;
  }
  say(`stopped the local house keeper that --resume started (process ${pid})`);
  return pid;
}

async function stopSeating(): Promise<void> {
  if (!env.LOCAL && hostedApproved()) {
    say("stopping the hosted keeper");
    await stopHosted();
  }
  const stopped = stopOwnKeeper();
  const others = recentHouseKeepers(env.CHAIN_ID, 60).filter((pid) => pid !== stopped);
  if (others.length)
    fail(`a local house keeper logged a pass in the last 60 s (process ${others.join(", ")}): stop it, wait a minute, run again`);
  const { stopped: noGas } = await runPass({ house: false, guests: false }); // finishes any closed round
  if (noGas) fail(noGas);
  const round = await env.currentRound();
  for (const name of HOUSE) {
    const house = env.who(name);
    if (!(await env.hasPending(round, house.address))) continue;
    await (await house.act()).withdrawPending();
    say(`took back what ${name} had pending in round ${round}`);
  }
}

// ---------------------------------------------------------------- the limit on what we hold

async function poolUnits(address: Address, name: string): Promise<bigint> {
  const zama = await env.who(name).zama();
  return zama.userDecrypt(await env.shareHandle(address), env.deployment().shares);
}

/**
 * Our own money that this staging will not take out: the persistent wallets' positions and those of the visitor keys
 * `demo:actors` made. The previous cast, the house and the fillers leave when they are retired, and strangers' deposits
 * are not ours (and we could not withdraw them), so neither counts.
 */
async function keptInVenus(): Promise<bigint> {
  const persistent = env.fixedWallets().filter((w) => w.persistent && env.hasKey(w.name)).map((w) => w.name);
  const dir = join(keysDir(), "visitors");
  const visitors = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".key")).map((f) => `visitors/${f.slice(0, -4)}`) : [];
  let units = 0n;
  for (const name of [...persistent, ...visitors]) units += await poolUnits(env.who(name).address, name);
  return sharesToDollars(units, await exchangeRate(env.pc, env.deployment().vToken));
}

// ---------------------------------------------------------------- retire the old cast

function oldCast(): string[] {
  return [...new Set([...CAST, ...Object.values(readStage()?.keys ?? {})])].filter((name) => env.hasKey(name));
}

/** The old cast and the house wallets leave with everything in one round, which this script finishes itself. */
async function retire(): Promise<void> {
  const round = await env.currentRound();
  const last = round > 1 ? await readRound(env.pc, env.deployment(), round - 1) : null;
  // A rescued round stays "closed" in the contract for good. Everyone has their money back, so it is finished.
  if (last?.state === "closed" && !last.rescued)
    fail(`round ${round - 1} is closed but not settled: wait for the keeper or the rescue deadline, then run again`);

  const names = [...new Set([...oldCast(), ...FILLERS])]; // fillers of an earlier retirement leave too
  for (const name of names) {
    const w = env.who(name);
    refusePersistent(w, "retire");
    const pending = await env.hasPending(round, w.address);
    const held = (await poolUnits(w.address, name)) > 0n;
    if (!pending && !held) continue;
    await env.fund(w.address, env.FUND_TO_LEAVE);
    const act = await w.act();
    if (pending) {
      await act.withdrawPending();
      say(`${name}: took back what was pending in round ${round}`);
    }
    if ((await poolUnits(w.address, name)) > 0n) {
      await act.leave("all");
      say(`${name}: left with the whole pool balance`);
    }
  }
  await flush(round);
}

/** Close the open round if anything is in it, adding 1-unit joins of ours when it has too few members. */
async function flush(round: number): Promise<void> {
  const members = () => env.poolRead<readonly Address[]>("membersOf", [BigInt(round)]);
  if ((await members()).length === 0) return;
  const min = Number(await env.poolRead<number>("minMembers"));
  for (const name of FILLERS) {
    const w = env.who(name);
    refusePersistent(w, "fill a round with");
    const now = await members();
    if (now.length >= min) break;
    if (now.some((m) => env.sameAddress(m, w.address))) continue;
    await env.fund(w.address);
    const act = await w.act();
    const publicRaw = (await env.pc.readContract({ address: env.deployment().underlying, abi: abis.erc20, functionName: "balanceOf", args: [w.address] })) as bigint;
    if ((await act.balances()).privateDollarUnits < env.DOLLAR && publicRaw < 1000n * 10n ** 18n) await act.getTestDollars();
    await act.addToPool(env.DOLLAR);
    say(`${name}: joined 1.00 so the retiring round can close`);
  }
  const deployer = await env.who("deployer").act();
  const can = await deployer.canClose();
  if (!can.ok) fail(`the open round has ${can.members} of ${can.minMembers} members and cannot be closed`);
  await deployer.close();
  await finishRound(round, deployer, log);
  say(`retiring round ${round} settled and claimed`);
}

async function sweep(names: string[]): Promise<void> {
  const to = env.who("deployer").address;
  const gasPrice = await env.pc.getGasPrice();
  for (const name of names) {
    const w = env.who(name);
    refusePersistent(w, "sweep");
    const spare = (await env.pc.getBalance({ address: w.address })) - 21_000n * gasPrice;
    if (spare <= 0n) continue;
    const hash = await w.wc.sendTransaction({ account: w.account, chain: w.wc.chain, to, value: spare, gas: 21_000n, gasPrice });
    await env.pc.waitForTransactionReceipt({ hash });
    say(`${name}: swept ${Number(spare) / 1e18} test BNB to the deployer`);
  }
}

// ---------------------------------------------------------------- fresh cast

function newCast(): { cast: number; keys: Record<CastName, string> } {
  const taken = readdirSync(keysDir()).map((f) => Number(/^cast-(\d+)$/.exec(f)?.[1] ?? 0));
  const cast = Math.max(0, ...taken) + 1;
  mkdirSync(join(keysDir(), `cast-${cast}`));
  const keys = {} as Record<CastName, string>;
  for (const name of CAST) {
    keys[name] = `cast-${cast}/${name}`;
    writeFileSync(join(keysDir(), `${keys[name]}.key`), generatePrivateKey(), { flag: "wx", mode: 0o600 });
  }
  return { cast, keys };
}

/**
 * How to look at the staged round in the app. Mock chain only: these keys were made a moment ago for this cast and are
 * worth nothing. On the testnet no key is ever printed.
 */
function showScene(stage: Stage): void {
  const names = JSON.stringify(JSON.stringify({ labels: stage.labels, disclosed: stage.disclosed }));
  say("\nTo see the scene, open http://localhost:4173/#/app, paste one of these lines into the browser console and reload:");
  for (const name of ["ana", "ben"] as const)
    say(`\nas ${stage.labels[env.who(stage.keys[name]).address]!.label}:\nsessionStorage.setItem("float.cast", ${names}); sessionStorage.setItem("float.testKey", "${rawKey(stage.keys[name])}")`);
  say("");
}

async function fresh(): Promise<void> {
  const d = env.deployment();
  const fay = env.hasKey("fay") ? env.who("fay") : null;
  const fayBefore = fay ? await env.shareHandle(fay.address) : null;

  // Checked before anything is stopped or retired: a refusal leaves the previous staging as it was.
  const ours = await keptInVenus();
  if (ours >= VENUS_LIMIT)
    fail(`our own positions that staging does not retire are ${formatDollars(ours)} U in Venus, not under 1,100: nothing changed`);

  await stopSeating();
  const retiring = oldCast();
  await retire();
  await sweep(retiring);

  const open = await env.currentRound();
  const count = (await env.poolRead<readonly Address[]>("membersOf", [BigInt(open)])).length;
  say(`before the staged round: open round ${open} has ${count} members; ours left in Venus ${formatDollars(ours)} U`);
  if (count !== 0) fail("the open round is not empty; nothing staged");

  const { cast, keys } = newCast();
  const stage: Stage = { chainId: env.CHAIN_ID, pool: d.pool, cast, keys, labels: {}, disclosed: {} };
  const fixed = env.fixedWallets();
  for (const name of CAST) {
    const w = env.who(keys[name]);
    refusePersistent(w, "stage");
    const { label, team } = fixed.find((f) => f.name === name)!;
    stage.labels[w.address] = { label, ...(team && { team }), role: name === "ben" ? "gets paid; holds gas only, never joins" : "member" };
    await env.fund(w.address);
  }
  writeStage(stage); // from here on a failed staging can be retired by the next one
  say(`cast ${cast} created and funded; Ben gets gas only`);

  for (const [name, dollars] of Object.entries(STAGED) as [CastName, bigint][]) {
    const w = env.who(keys[name]);
    const act = await w.act();
    await act.getTestDollars();
    await act.addToPool(dollars * env.DOLLAR); // makes all 1,000 private, then joins with less
    disclose(stage, open, w.address, "joins", dollars * env.DOLLAR);
    say(`${name}: made 1,000 private and joined ${dollars}`);
  }
  const deployer = await env.who("deployer").act();
  await deployer.close();
  await finishRound(open, deployer, log);
  const net = (await readRound(env.pc, d, open)).netSupply ?? 0n;
  say(`staged round ${open} settled: ${formatDollars(net)} U supplied to Venus`);

  const next = await env.currentRound();
  let file = "";
  for (const [i, [name, dollars]] of (Object.entries(NEXT) as [keyof typeof NEXT, bigint][]).entries()) {
    const w = env.who(keys[name]);
    await (await w.act()).join(dollars * env.DOLLAR);
    disclose(stage, next, w.address, "joins", dollars * env.DOLLAR);
    file = writeStage(stage);
    say(`${name}: joined ${dollars} in round ${next} (${i + 1} of 3)`);
  }
  say("the filmed round has four members: run its keeper with ROUND_MIN_MEMBERS=4, or it closes when the third is in");

  const ben = env.who(keys.ben);
  const benPrivate = (await env.pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicIn", args: [ben.address] })) as bigint;
  if (benPrivate !== 0n) fail("Ben made something private; he never may");
  if (fay && fayBefore !== (await env.shareHandle(fay.address))) fail("Fay's balance changed during staging");
  if (fay) say(`Fay's balance unchanged: ${formatDollars(await poolUnits(fay.address, "fay"))} pool shares`);
  if (env.LOCAL) showScene(stage);
  say(`written ${file}\nstaged. Run \`pnpm demo:stage --resume\` when you are done.`);
}

// ---------------------------------------------------------------- resume

/** Both house wallets are in the open round and one of them is leaving. Straight after a staging that takes a round of ours. */
async function seated(): Promise<boolean> {
  const round = await env.currentRound();
  const kinds = await Promise.all(HOUSE.map((name) => env.memberKinds(round, env.who(name).address)));
  return kinds.every((k) => k !== 0) && kinds.some((k) => (k & 2) !== 0);
}

function startLocalKeeper(): void {
  const out = openSync(join(env.stateDir(), `keeper-local-${env.CHAIN_ID}.log`), "a");
  const child = spawn(process.execPath, ["--import", "tsx", "keeper/index.ts", "--loop", "--house", "--pay-visitors", ...(env.LOCAL ? ["--local"] : [])], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out],
    windowsHide: true,
  });
  child.unref();
  env.writeJson(pidFile(), { pid: child.pid });
  say(`started a local house keeper (process ${child.pid}); it keeps running after this command`);
}

async function resume(): Promise<void> {
  const started = Date.now();
  if (!env.LOCAL && hostedApproved()) {
    startHosted();
    say("hosted keeper enabled and started");
  } else if (recentHouseKeepers(env.CHAIN_ID, 30).length) say("a local house keeper is already running");
  else {
    if (!env.LOCAL) say("the hosted keeper is not approved (repository variable KEEPER_APPROVED): using this machine");
    startLocalKeeper();
  }
  while (!(await seated())) {
    const status = readStatus();
    if (status?.state === "stopped" && Date.parse(status.at) > started) fail(`the keeper stopped: ${status.line}`);
    if (Date.now() > started + 600_000) fail("the house was not seated within 10 minutes");
    await env.sleep(2000);
  }
  say("house seated: one house wallet joins and the other leaves");
}

// ---------------------------------------------------------------- run (last, so every declaration above exists)

await env.assertChain();
env.deployment();
if (setting("KEEPER_PAUSED")) fail("KEEPER_PAUSED is set (emergency stop): nothing sent");
if (args[0] === "--fresh") await fresh();
else await resume();
env.closeZama();
process.exit(0);
