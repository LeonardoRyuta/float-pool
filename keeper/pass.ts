// One keeper pass (C7). Every pool call is permissionless: the keeper has no right that any other address lacks.
import { join } from "node:path";
import { abis, dollarsToShares, exchangeRate, HOUSE_RANGES, readPool, readRound, type Address, type Hex } from "@float/core";
import { setting } from "@float/core/node";
import { maxUint256, type Abi } from "viem";
import * as env from "./env.js";
import { finishRound } from "./finish.js";
import { guestWallets } from "./guestfile.js";
import { logger } from "./log.js";
import { GUEST_PRIVATE_TARGET, guestBnb, houseMove, readyToClose, ROUND_MIN_SECONDS, type Spend } from "./rules.js";

export type PassOptions = { house: boolean; guests: boolean };

const log = logger(env.CHAIN_ID);
const HOUSE = ["house1", "house2"] as const;
const LOOKBACK = 3; // unfinished rounds looked at: the previous one, and two before it in case a pass was missed

type State = { guestSpend?: Spend; firstSeen?: Record<string, number>; rateLoggedAt?: number };
const stateFile = () => join(env.stateDir(), `keeper-state-${env.CHAIN_ID}.json`);
const readState = () => env.readJson<State>(stateFile(), {});
const writeState = (patch: State) => env.writeJson(stateFile(), { ...readState(), ...patch });

const paused = () => setting("KEEPER_PAUSED") !== "";
const houseAddresses = () =>
  env.fixedWallets().filter((w) => (HOUSE as readonly string[]).includes(w.name)).map((w) => w.address);

/** Run one step; a failure is logged and the pass goes on. */
async function step(name: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    log("error", { step: name, message: env.short(error) });
  }
}

/** Step 2: settle or rescue a closed round, claim a settled one. */
async function finishClosed(): Promise<void> {
  const current = await env.currentRound();
  for (let id = Math.max(1, current - LOOKBACK); id < current; id++)
    await step(`finish ${id}`, async () => finishRound(id, await env.who("keeper").act(), log));
}

/** Step 3: both house wallets have something pending in the open round. */
async function seatHouse(): Promise<void> {
  const d = env.deployment();
  for (const name of HOUSE) {
    await step(`seat ${name}`, async () => {
      const w = env.who(name);
      const round = await env.currentRound();
      if ((await env.memberKinds(round, w.address)) !== 0) return;
      const act = await w.act();
      const held = await act.balances();
      const move = houseMove(held.poolBalanceDollarUnits, HOUSE_RANGES, Math.random());
      if (move.kind === "leave") {
        const rate = await exchangeRate(env.pc, d.vToken);
        const sent = await act.leave(dollarsToShares(move.dollarUnits, rate));
        log("house leave", { wallet: name, round, tx: sent.hash, dollarUnits: move.dollarUnits });
        return;
      }
      // addToPool wraps another 1,000 first when the private dollars run low; it needs the public ones for that.
      const publicRaw = (await env.pc.readContract({ address: d.underlying, abi: abis.erc20, functionName: "balanceOf", args: [w.address] })) as bigint;
      if (held.privateDollarUnits < move.dollarUnits && publicRaw < 1000n * 10n ** 18n) await act.getTestDollars();
      const sent = await act.addToPool(move.dollarUnits);
      log("house join", { wallet: name, round, tx: sent.at(-1)!.hash, dollarUnits: move.dollarUnits });
    });
  }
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
async function closeWhenReady(): Promise<boolean> {
  const id = await env.currentRound();
  const round = await readRound(env.pc, env.deployment(), id);
  const minMembers = Number(await env.poolRead<number>("minMembers"));
  const minSeconds = Number(setting("ROUND_MIN_SECONDS") || ROUND_MIN_SECONDS);
  const ageSeconds = await roundAge(id); // also marks round 1 as seen
  if (!readyToClose({ members: round.members, house: houseAddresses(), minMembers, ageSeconds, minSeconds })) return false;
  const health = await healthy();
  if (!health.ok) {
    log("held: Zama unhealthy, round left open so take-back stays possible", { round: id, detail: health.detail });
    return false;
  }
  const act = await env.who("keeper").act();
  const can = await act.canClose();
  if (!can.ok) return false;
  const sent = await act.close();
  log("close", { round: id, members: round.members.length, tx: sent.hash });
  return true;
}

/** Step 5: each guest wallet up to 0.002 test BNB and 300 private dollars, within the daily BNB cap. */
async function topUpGuests(): Promise<void> {
  const guests = guestWallets();
  if (guests.length === 0) return;
  const d = env.deployment();
  const keeper = env.who("keeper");
  for (const guest of guests) {
    await step(`guest ${guest.label}`, async () => {
      const { send, spend, capped } = guestBnb(
        await env.pc.getBalance({ address: guest.address }),
        readState().guestSpend ?? { day: "", wei: "0" },
        new Date(),
      );
      if (send > 0n) {
        writeState({ guestSpend: spend }); // counted before sending: a failed send never lets the cap be passed
        await env.sendBnb(keeper, guest.address, send);
        log("guest bnb", { guest: guest.label, wei: send });
      } else if (capped) log("guest bnb cap reached for today", { guest: guest.label });

      // The guest's balance is read with the guest's own key: it is published.
      const zama = await env.whoIs(`guest ${guest.address}`, guest.privateKey).zama();
      const handle = (await env.pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [guest.address] })) as Hex;
      const held = await zama.userDecrypt(handle, d.dollars);
      if (held >= GUEST_PRIVATE_TARGET) return;
      await wrapFor(guest.address, GUEST_PRIVATE_TARGET - held);
      log("guest dollars", { guest: guest.label, dollarUnits: GUEST_PRIVATE_TARGET - held });
    });
  }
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

export async function runPass({ house, guests }: PassOptions): Promise<void> {
  if (paused()) {
    log("paused: KEEPER_PAUSED is set, nothing sent", { house: false });
    return;
  }
  const started = Date.now();
  log("pass start", { house }); // marks this keeper as alive for staging, even while a decryption is slow
  await step("finish", finishClosed);
  if (house) await step("seat", seatHouse);
  let closed = false;
  await step("close", async () => void (closed = await closeWhenReady()));
  if (closed) {
    // Finish it now rather than 15 seconds later, and seat the house in the new open round.
    await step("finish", finishClosed);
    if (house) await step("seat", seatHouse);
  }
  if (guests) await step("guests", topUpGuests);
  await step("rate", logRate);
  log("pass", { house, ms: Date.now() - started });
}
