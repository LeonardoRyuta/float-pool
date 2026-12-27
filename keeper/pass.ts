// One keeper pass (C7). Every pool call is permissionless: the keeper has no right that any other address lacks.
import { join } from "node:path";
import { abis, dollarsToShares, exchangeRate, HOUSE_RANGES, readPool, readRound, sharesToDollars, type Address, type Hex } from "@float/core";
import { setting } from "@float/core/node";
import { formatEther, maxUint256, parseEther, type Abi } from "viem";
import * as env from "./env.js";
import { finishRound } from "./finish.js";
import { guestWallets } from "./guestfile.js";
import { empty, levels, PER_ROUND, planTopUps, roundsLeft, TOPUP_DAILY_CAP, type Tank } from "./fuel.js";
import { logger } from "./log.js";
import {
  draw, GUEST_BNB_TARGET, GUEST_POOL_DAILY, GUEST_POOL_LOW, GUEST_POOL_TARGET, GUEST_PRIVATE_DAILY, GUEST_PRIVATE_LOW, GUEST_PRIVATE_TARGET, guestBnb, guestCap, guestPayer, houseMoves, owesVisitor,
  random, readyToClose, ROUND_MIN_SECONDS, spentToday, VISITOR_PAY, VISITOR_PAY_DAILY, withoutAmounts,
  type HouseWallet, type Spend,
} from "./rules.js";
import { readStage } from "./stage.js";
import { writeStatus, type KeeperStatus } from "./status.js";

export type PassOptions = { house: boolean; guests: boolean; payVisitors?: boolean };
/** `failed`: a step that rounds depend on did not work. `errors`: any step. `stopped`: why the keeper cannot go on. */
export type PassResult = { failed: boolean; errors: number; stopped?: string };

const log = logger(env.CHAIN_ID);
const HOUSE = ["house1", "house2"] as const;
/** Coins of the mock chain are free and its gas price is higher. */
const TOPUP_CAP = env.LOCAL ? parseEther("5") : TOPUP_DAILY_CAP;
/** `name` in test BNB from the environment or .env, if it is lower than `most`: a setting never raises a limit. */
function atMost(name: string, most: bigint): bigint {
  const set = setting(name) ? parseEther(setting(name)) : most;
  return set < most ? set : most;
}
/** All test BNB that may be handed to the keeper, the house and the guests in one day. */
const dailyCap = () => atMost("KEEPER_TOPUP_DAILY_CAP", TOPUP_CAP);
const LOOKBACK = 3; // unfinished rounds looked at first: the previous one, and two before it in case a pass was missed
/** How far back older unfinished rounds are looked for. A refused one waits an hour for its rescue while others pass it. */
const FAR_BACK = 80;

type State = {
  guestSpend?: Spend;
  topUpSpend?: Spend;
  visitorsPaid?: { day: string; count: number };
  guestsPaid?: { day: string; count: number };
  guestsWrapped?: { day: string; count: number };
  firstSeen?: Record<string, number>;
  rateLoggedAt?: number;
};
const stateFile = () => join(env.stateDir(), `keeper-state-${env.CHAIN_ID}.json`);
const readState = () => env.readJson<State>(stateFile(), {});
const writeState = (patch: State) => env.writeJson(stateFile(), { ...readState(), ...patch });

const paused = () => setting("KEEPER_PAUSED") !== "";
/** By key where this machine has it (the mock chain uses stand-ins), else as published: `--no-house` needs no house key. */
const houseAddresses = () => HOUSE.map((name) => (env.hasKey(name) ? env.who(name).address : env.fixedWallets().find((w) => w.name === name)!.address));
const has = (list: readonly string[], a: string) => list.some((x) => env.sameAddress(x, a));

let errors = 0;
let failed = false;
/** Run one step; a failure is logged and the pass goes on. `side`: rounds do not depend on it. */
async function step(name: string, work: () => Promise<void>, side = false): Promise<void> {
  try {
    await work();
  } catch (error) {
    errors++;
    failed ||= !side;
    log("error", { step: name, message: withoutAmounts(env.short(error)) });
  }
}

/** Step 1: refill what runs low from the funding wallet, within the day's cap, and say how far the gas goes. */
async function refuel(house: boolean): Promise<Pick<KeeperStatus, "state" | "line" | "roundsLeft" | "wallets" | "toppedUpTodayWei" | "dailyCapWei"> & { out: string[] }> {
  const names = house ? (["keeper", ...HOUSE] as const) : (["keeper"] as const);
  const gasPrice = await env.pc.getGasPrice();
  const read = () =>
    Promise.all(names.map(async (name): Promise<Tank> => ({
      name, have: await env.pc.getBalance({ address: env.who(name).address }), gasPerRound: name === "keeper" ? PER_ROUND.keeper : PER_ROUND.house,
    })));
  let tanks = await read();
  // The hosted keeper has no key of the funding wallet. There the keeper's own balance is what the house is filled from.
  const funder = env.hasKey("deployer") ? "deployer" : "keeper";
  const own = levels(PER_ROUND.keeper, gasPrice).low;
  const have = await env.pc.getBalance({ address: env.who(funder).address });
  const toGuests = funder === "keeper" ? spentToday(readState().guestSpend, new Date()) : 0n; // out of the same wallet
  const cap = dailyCap() > toGuests ? dailyCap() - toGuests : 0n;
  const plan = planTopUps({
    tanks: tanks.filter((t) => t.name !== funder),
    gasPrice, cap, now: new Date(),
    available: funder === "deployer" ? have : have > own ? have - own : 0n,
    spend: readState().topUpSpend ?? { day: "", wei: "0" },
  });
  if (plan.sends.length) {
    writeState({ topUpSpend: plan.spend }); // counted before sending: a failed send never lets the cap be passed
    for (const { name, wei } of plan.sends)
      await step(`top up ${name}`, async () => {
        await env.sendBnb(env.who(funder), env.who(name).address, wei);
        log("top-up", { wallet: name, from: funder, wei });
      });
    tanks = await read();
  }
  const left = Math.min(...tanks.map((t) => roundsLeft(t, gasPrice)));
  const out = empty(tanks, gasPrice).map((t) => t.name);
  const low = tanks.filter((t) => t.have < levels(t.gasPerRound, gasPrice).low).map((t) => t.name);
  const keeperOut = out.includes("keeper"); // the house alone being empty does not stop it: rounds are still finished
  const why = plan.capped ? `the daily top-up cap of ${formatEther(dailyCap())} test BNB is used up` : `the funding wallet (${funder}) has ${formatEther(have)} test BNB`;
  return {
    out,
    state: keeperOut ? "stopped" : low.length ? "low" : "ok",
    line: out.length
      ? `Out of gas: ${out.join(", ")} cannot pay for one more round, and ${why}.${keeperOut ? "" : " Rounds are still closed, settled and paid out, but the house takes no seats."}`
      : `Gas for about ${left} more rounds${low.length ? `; ${low.join(", ")} low and not refilled: ${why}` : ""}.`,
    roundsLeft: left,
    wallets: tanks.map((t) => ({ name: t.name, address: env.who(t.name).address, wei: String(t.have), roundsLeft: roundsLeft(t, gasPrice) })),
    toppedUpTodayWei: plan.spend.wei,
    dailyCapWei: String(dailyCap()),
  };
}

const finished = new Set<number>(); // rounds with nothing left to do, so a quiet pass does not read them again

/** Settle or rescue closed rounds and claim settled ones, from `from` up to and without `to`. */
async function finishRounds(from: number, to: number, side = false): Promise<void> {
  for (let id = Math.max(1, from); id < to; id++)
    if (!finished.has(id))
      await step(`finish ${id}`, async () => {
        if (await finishRound(id, await env.who("keeper").act(), log)) finished.add(id);
      }, side);
}

/** Step 2: the rounds that have just closed. */
async function finishClosed(): Promise<void> {
  const current = await env.currentRound();
  await finishRounds(current - LOOKBACK, current);
}

/** Older ones, after everything that a visitor waits for. New rounds do not depend on them. */
async function finishOlder(): Promise<void> {
  const current = await env.currentRound();
  await finishRounds(current - FAR_BACK, current - LOOKBACK, true);
}

/** Joins with private dollars, making another 1,000 private first when they run low. */
async function joinWith(name: string, dollarUnits: bigint) {
  const w = env.who(name);
  const act = await w.act();
  const publicRaw = (await env.pc.readContract({ address: env.deployment().underlying, abi: abis.erc20, functionName: "balanceOf", args: [w.address] })) as bigint;
  if ((await act.balances()).privateDollarUnits < dollarUnits && publicRaw < 1000n * 10n ** 18n) await act.getTestDollars();
  return (await act.addToPool(dollarUnits)).at(-1)!;
}

/**
 * Step 3: one house wallet joins the open round and the other leaves with part of its position (`houseMoves`). The
 * amounts are not logged: the hosted log is public, and with them anybody could work out a lone visitor's amount.
 */
async function seatHouse(): Promise<void> {
  const round = await env.currentRound();
  const members = await membersOf(round);
  const wallets: HouseWallet[] = [];
  for (const name of HOUSE) {
    const w = env.who(name);
    const kind = await env.memberKinds(round, w.address);
    wallets.push({ seated: kind === 0 ? null : (kind & 2) !== 0 ? "leave" : "join", held: 0n });
  }
  if (wallets.every((w) => w.seated)) return;
  for (const [i, name] of HOUSE.entries()) wallets[i]!.held = (await (await env.who(name).act()).balances()).poolBalanceDollarUnits;
  const moves = houseMoves(wallets, HOUSE_RANGES, random);
  const netted = moves.some((m) => m?.kind === "leave") || wallets.some((w) => w.seated === "leave");
  if (!netted) {
    log("house cannot leave yet: both wallets join this round", { round });
    // Nobody waits in it, so the keeper takes the third seat and the round is over before a visitor comes.
    if (members.every((m) => has(houseAddresses(), m))) await joinWith("keeper", env.DOLLAR);
  }
  for (const [i, name] of HOUSE.entries()) {
    const move = moves[i];
    if (!move) continue;
    await step(`seat ${name}`, async () => {
      if (move.kind === "leave") {
        const rate = await exchangeRate(env.pc, env.deployment().vToken);
        const sent = await (await env.who(name).act()).leave(dollarsToShares(move.dollarUnits, rate));
        log("house leave", { wallet: name, round, tx: sent.hash });
      } else log("house join", { wallet: name, round, tx: (await joinWith(name, move.dollarUnits)).hash });
    });
  }
}

const membersOf = (round: number) => env.poolRead<readonly Address[]>("membersOf", [BigInt(round)]);

/** A round with the two house wallets and the keeper in it and nobody else: it only gives the house something to leave with. */
async function isPriming(members: readonly string[]): Promise<boolean> {
  const ours = [...houseAddresses(), env.who("keeper").address];
  return members.length === ours.length && members.every((m) => has(ours, m));
}

// ---------------------------------------------------------------- the demo payment to a visitor

const looked = new Set<number>(); // rounds whose visitors have been dealt with, so a quiet pass reads nothing

/** Our own wallets never get the demo payment: Fay, Gus and Hal, the cast, the keeper, the house. */
function ourWallets(): string[] {
  const staged = Object.values(readStage()?.keys ?? {});
  const names = ["deployer", "keeper", ...HOUSE, ...staged].filter((n) => env.hasKey(n));
  return [...env.fixedWallets().map((w) => w.address), ...names.map((n) => env.who(n).address)];
}

/** When a house wallet last paid this address, from the share wrapper's own list of incoming payments. */
async function lastHousePayment(to: Address): Promise<number | null> {
  const shares = { address: env.deployment().shares, abi: abis.wrapper } as const;
  const count = Number(await env.pc.readContract({ ...shares, functionName: "receivedCount", args: [to] }));
  for (let i = count - 1; i >= Math.max(0, count - 25); i--) {
    const [block, from] = (await env.pc.readContract({ ...shares, functionName: "receivedAt", args: [to, BigInt(i)] })) as readonly [bigint, Address, Hex];
    if (has(houseAddresses(), from)) return Number((await env.pc.getBlock({ blockNumber: BigInt(block) })).timestamp);
  }
  return null;
}

/**
 * Whoever joined a settled round beside the house gets a small sealed payment from a house wallet, so that a judge alone
 * sees the payee's side. It is a demo payment of ours and the site says so.
 */
async function payVisitors(): Promise<void> {
  const current = await env.currentRound();
  for (let id = Math.max(1, current - LOOKBACK); id < current; id++) {
    if (looked.has(id)) continue;
    const round = await readRound(env.pc, env.deployment(), id);
    if (round.state === "closed" && !round.rescued) continue;
    const beside = round.state === "settled" && houseAddresses().every((h) => has(round.members, h));
    const visitors = beside ? round.members.filter((m) => !has(ourWallets(), m)) : [];
    let waiting = false;
    for (const to of visitors) {
      if (((await env.memberKinds(id, to)) & 1) === 0) continue; // only left
      if (await env.hasPending(id, to)) waiting = true;
      else await payVisitor(id, to, round.closedAt!);
    }
    if (!waiting) looked.add(id);
  }
}

async function payVisitor(round: number, to: Address, closedAt: number): Promise<void> {
  const now = Number((await env.pc.getBlock()).timestamp);
  if (!owesVisitor({ lastPaidAt: await lastHousePayment(to), closedAt, now })) return;
  const day = new Date().toISOString().slice(0, 10);
  const paid = readState().visitorsPaid;
  const count = paid?.day === day ? paid.count : 0;
  if (count >= VISITOR_PAY_DAILY) return log("demo payments: the daily limit is reached", { round, to });
  const held = await Promise.all(HOUSE.map(async (n) => (await (await env.who(n).act()).balances()).poolBalanceDollarUnits));
  const from = HOUSE[held[0]! >= held[1]! ? 0 : 1]!;
  const amount = draw(VISITOR_PAY.min, VISITOR_PAY.max, random());
  if (held[HOUSE.indexOf(from)]! <= amount) return log("demo payment skipped: the house has too little in the pool", { round, to });
  writeState({ visitorsPaid: { day, count: count + 1 } }); // before sending, like every other limit here
  const sent = await (await env.who(from).act()).pay(to, amount);
  log("demo payment", { round, from, to, tx: sent.hash });
}

/** When the open round opened: when the one before it closed. Round 1 has no such mark, so the first sighting counts. */
async function roundAge(id: number): Promise<number> {
  const now = Number((await env.pc.getBlock()).timestamp);
  if (id > 1) return now - (await readRound(env.pc, env.deployment(), id - 1)).closedAt!;
  const key = `${env.deployment().pool}:${id}`;
  const firstSeen = readState().firstSeen ?? {};
  if (!firstSeen[key]) writeState({ firstSeen: { ...firstSeen, [key]: now } });
  return now - (firstSeen[key] ?? now);
}

/** Zama health through a wallet that has something of its own to decrypt (a house wallet, once it has been seated). */
async function healthy(): Promise<{ ok: boolean; detail: string }> {
  const zama = await env.who(env.hasKey(HOUSE[0]) ? HOUSE[0] : "keeper").zama();
  const health = await zama.health();
  // A young local chain can have nothing to decrypt; that is not a sick mock. On testnet it stays unhealthy.
  const nothingToCheck = health.publicMs === undefined && health.userMs === undefined && !health.detail.includes("failed:");
  return { ok: health.ok || (env.LOCAL && nothingToCheck), detail: health.detail };
}

/** Step 4. Returns true when a round was closed. */
async function closeWhenReady(house: boolean): Promise<boolean> {
  const id = await env.currentRound();
  const round = await readRound(env.pc, env.deployment(), id);
  // Never below the pool's own minimum. While we film a round of four, three must not be enough for the keeper.
  const minMembers = Math.max(Number(await env.poolRead<number>("minMembers")), Number(setting("ROUND_MIN_MEMBERS") || 0));
  const minSeconds = Number(setting("ROUND_MIN_SECONDS") || ROUND_MIN_SECONDS);
  const ageSeconds = await roundAge(id); // also marks round 1 as seen
  const ready = readyToClose({ members: round.members, house: houseAddresses(), minMembers, ageSeconds, minSeconds });
  if (!(house && (await isPriming(round.members))) && !ready) return false;
  const health = await healthy();
  if (!health.ok) {
    log("held: Zama unhealthy, round left open so take-back stays possible", { round: id, detail: health.detail });
    return false;
  }
  const act = await env.who("keeper").act();
  const can = await act.canClose();
  if (!can.ok) return false;
  const sent = await act.close().catch(async (error) => {
    if ((await env.currentRound()) === id) throw error;
    return null; // a member pressed "Finish this round" at the same moment and was faster
  });
  if (!sent) return true;
  log("close", { round: id, members: round.members.length, tx: sent.hash });
  return true;
}

const opened = new Map<Hex, bigint>();
/** A handle never changes its value, so Zama's network is asked once for each and not at every pass. */
async function openOnce(zama: { userDecrypt(handle: Hex, contract: Address): Promise<bigint> }, handle: Hex, contract: Address): Promise<bigint> {
  const known = opened.get(handle) ?? (await zama.userDecrypt(handle, contract));
  opened.set(handle, known);
  return known;
}

/**
 * Step 5: each guest wallet up to 0.002 test BNB (GUEST_BNB_TARGET can lower it) and 300 private dollars, within the daily BNB cap. With the house, also a
 * pool balance to pay from, so that a visitor's first act can be a payment: a sealed demo payment of ours, like the others.
 */
async function topUpGuests(house: boolean): Promise<void> {
  const guests = guestWallets();
  if (guests.length === 0) return;
  const d = env.deployment();
  const keeper = env.who("keeper");
  const target = env.LOCAL ? GUEST_BNB_TARGET : atMost("GUEST_BNB_TARGET", GUEST_BNB_TARGET);
  // Two rounds stay in the keeper, besides the gas for what it does here.
  const reserve = levels(PER_ROUND.keeper, await env.pc.getGasPrice()).round * 5n / 2n;
  for (const guest of guests) {
    const now = new Date();
    const { send, spend, capped } = guestBnb(
      await env.pc.getBalance({ address: guest.address }),
      readState().guestSpend ?? { day: "", wei: "0" },
      now, target, guestCap(dailyCap(), spentToday(readState().topUpSpend, now)),
    );
    if ((await env.pc.getBalance({ address: keeper.address })) < reserve + send)
      return log("guests not topped up: the keeper keeps its gas for closing rounds");
    await step(`guest ${guest.label}`, async () => {
      if (send > 0n) {
        writeState({ guestSpend: spend }); // counted before sending: a failed send never lets the cap be passed
        await env.sendBnb(keeper, guest.address, send);
        log("guest bnb", { guest: guest.label, wei: send });
      } else if (capped) log("guest bnb cap reached for today", { guest: guest.label });

      // The guest's balance is read with the guest's own key: it is published.
      const zama = await env.whoIs(`guest ${guest.address}`, guest.privateKey).zama();
      const handle = (await env.pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [guest.address] })) as Hex;
      const held = await openOnce(zama, handle, d.dollars);
      if (held < GUEST_PRIVATE_LOW) {
        const day = now.toISOString().slice(0, 10);
        const wrapped = readState().guestsWrapped;
        const count = wrapped?.day === day ? wrapped.count : 0;
        if (count >= GUEST_PRIVATE_DAILY) log("guest dollars: the daily limit is reached", { guest: guest.label });
        else {
          writeState({ guestsWrapped: { day, count: count + 1 } }); // before sending, like every other limit here
          await wrapFor(guest.address, GUEST_PRIVATE_TARGET - held);
          log("guest dollars", { guest: guest.label, dollarUnits: GUEST_PRIVATE_TARGET - held });
        }
      }
      if (house) await poolBalanceFor(guest.address, guest.label, await openOnce(zama, await env.shareHandle(guest.address), d.shares));
    }, true);
  }
}

/** Up to GUEST_POOL_TARGET again once a guest has less than GUEST_POOL_LOW in the pool, from the house wallet with more, at most GUEST_POOL_DAILY times a day. */
async function poolBalanceFor(to: Address, label: string, shareUnits: bigint): Promise<void> {
  const has = sharesToDollars(shareUnits, await exchangeRate(env.pc, env.deployment().vToken));
  if (has >= GUEST_POOL_LOW) return;
  const day = new Date().toISOString().slice(0, 10);
  const paid = readState().guestsPaid;
  const count = paid?.day === day ? paid.count : 0;
  if (count >= GUEST_POOL_DAILY) return log("guest pool balances: the daily limit is reached", { guest: label });
  const held = await Promise.all(HOUSE.map(async (n) => (await (await env.who(n).act()).balances()).poolBalanceDollarUnits));
  const amount = GUEST_POOL_TARGET - has;
  const i = guestPayer([held[0]!, held[1]!], amount, HOUSE_RANGES.leaveMin);
  if (i < 0) return log("guest pool balance skipped: the house has too little in the pool", { guest: label });
  writeState({ guestsPaid: { day, count: count + 1 } }); // before sending, like every other limit here
  const sent = await (await env.who(HOUSE[i]!).act()).pay(to, amount);
  log("guest pool balance", { guest: label, from: HOUSE[i], tx: sent.hash });
}

/** The keeper makes dollars private straight into another wallet: faucet, approve, wrap(to). */
async function wrapFor(to: Address, dollarUnits: bigint): Promise<void> {
  const d = env.deployment();
  const keeper = env.who("keeper");
  const raw = dollarUnits * 10n ** 12n;
  const erc20 = <T>(functionName: string, args: readonly unknown[]) =>
    env.pc.readContract({ address: d.underlying, abi: abis.erc20 as Abi, functionName, args }) as Promise<T>;
  const send = async (address: Address, abi: Abi, functionName: string, args: readonly unknown[]) => {
    const { request } = await env.pc.simulateContract({ address, abi, functionName, args, account: keeper.account });
    const hash = await keeper.wc.writeContract(request as never);
    const receipt = await env.pc.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${functionName} ${hash} reverted`);
  };
  if ((await erc20<bigint>("balanceOf", [keeper.address])) < raw) await (await keeper.act()).getTestDollars();
  if ((await erc20<bigint>("allowance", [keeper.address, d.dollars])) < raw)
    await send(d.underlying, abis.erc20 as Abi, "approve", [d.dollars, maxUint256]);
  await send(d.dollars, abis.wrapper as Abi, "wrap", [to, raw]);
}

/** Step 6: once an hour, the Venus rate and our total in Venus. */
async function logRate(): Promise<void> {
  const last = readState().rateLoggedAt ?? 0;
  if (Date.now() - last < 3600_000) return;
  const pool = await readPool(env.pc, env.deployment());
  log("venus", { aprPct: Number(pool.supplyAprPct.toFixed(4)), oursInVenusDollarUnits: pool.oursInVenusDollarUnits, cashDollarUnits: pool.venusCash });
  writeState({ rateLoggedAt: Date.now() });
}

export async function runPass({ house, guests, payVisitors: pay = false }: PassOptions): Promise<PassResult> {
  errors = 0;
  failed = false;
  if (paused()) {
    log("paused: KEEPER_PAUSED is set, nothing sent", { house: false });
    writeStatus({ state: "paused", line: "KEEPER_PAUSED is set, so nothing is sent.", house, payVisitors: pay });
    return { failed, errors };
  }
  const started = Date.now();
  log("pass start", { house }); // marks this keeper as alive for staging, even while a decryption is slow
  let stopped: string | undefined;
  let canSeat = house;
  let keeperOut = false;
  await step("gas", async () => {
    const { out, ...gas } = await refuel(house);
    writeStatus({ ...gas, house, payVisitors: pay });
    if (gas.state !== "ok") log(out.length ? "OUT OF GAS" : "gas low", { line: gas.line });
    if (out.length) canSeat = false;
    keeperOut = out.includes("keeper");
    if (keeperOut) stopped = gas.line;
  });
  // Without gas in the keeper nothing below can be sent. With only the house empty, rounds are still closed and finished.
  if (keeperOut) return { failed, errors, stopped };
  await step("finish", finishClosed);
  if (canSeat && pay) await step("pay visitors", payVisitors, true);
  if (canSeat) await step("seat", seatHouse);
  let closed = false;
  await step("close", async () => void (closed = await closeWhenReady(canSeat)));
  if (closed) {
    // Finish it now rather than 15 seconds later, and seat the house in the new open round.
    await step("finish", finishClosed);
    if (canSeat && pay) await step("pay visitors", payVisitors, true);
    if (canSeat) await step("seat", seatHouse);
  }
  await step("finish older", finishOlder, true);
  if (guests) await step("guests", () => topUpGuests(canSeat), true);
  await step("rate", logRate, true);
  log("pass", { house, ms: Date.now() - started });
  return { failed, errors };
}
