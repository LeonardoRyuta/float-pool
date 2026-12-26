// Moves shared by more than one panel. Each records what it did as it goes, so a refresh can pick it up again.
import {
  abis, dollarsToShares, exchangeRate, formatDollars, sharesToDollars, type Address, type Deployment, type Hash,
} from "@float/core";
import { parseEventLogs, zeroAddress } from "viem";
import { pc } from "../../app/env";
import { ownPending, setOwnPending, type OwnPending } from "../../app/stores";
import { readRecord, updateRecord } from "./member";
import type { Session } from "./session";

/** "100" or "100.50" as dollar units; null when it is not an amount. */
export function parseDollars(text: string): bigint | null {
  const m = /^\s*(\d{1,9})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!m) return null;
  const units = BigInt(m[1]!) * 1_000_000n + BigInt((m[2] ?? "").padEnd(6, "0"));
  return units > 0n ? units : null;
}

/** Which round a join or leave landed in: the keeper may have closed the one on screen a moment before. */
async function roundOf(d: Deployment, hash: Hash): Promise<number> {
  const { logs } = await pc.getTransactionReceipt({ hash });
  const event = parseEventLogs({ abi: abis.pool, logs }).find((e) => e.eventName === "Joined" || e.eventName === "Left");
  if (!event) throw new Error(`${hash} is not a join or leave`);
  return Number((event.args as { round: bigint }).round);
}

/**
 * What the pool really holds for this member in a round. It is what arrived, not what was typed. The key network may
 * need a moment before it can open a value this new; the money has moved, so after fifteen seconds this gives up and the row
 * keeps its "Show mine" button.
 */
async function openOwnPending(s: Session, round: number, tx: Hash, side: keyof OwnPending) {
  s.patience(15_000);
  try {
    let amounts = await s.a.pendingAmounts(round);
    if (amounts.joinDollarUnits + amounts.exitShareUnits === 0n) {
      // A fast keeper has already paid it out; the transaction still holds the amount it moved.
      const before = ownPending(s.d.pool, round, s.me) ?? { joinDollarUnits: 0n, exitShareUnits: 0n };
      amounts = { ...before, [side]: before[side] + (await s.a.transferAmount(tx)) };
    }
    setOwnPending(s.d.pool, round, s.me, amounts);
  } catch {
    // "Show mine" stays
  }
}

/** Returns the round it joined. */
export async function addToPool(s: Session, dollarUnits: bigint): Promise<number> {
  const sent = await s.a.addToPool(dollarUnits);
  ["Allowed the private dollars contract", "Made 1,000 private", "Joined"].slice(-sent.length).forEach((title, i) => {
    const last = i === sent.length - 1;
    s.record(sent[i]!.hash, title, last ? formatDollars(dollarUnits) : undefined);
  });
  const tx = sent.at(-1)!.hash;
  const round = await roundOf(s.d, tx);
  updateRecord(s.d.pool, s.me, (r) => {
    const before = BigInt(r.joins[round]?.dollarUnits ?? 0);
    const at = r.joins[round]?.at ?? new Date().toISOString();
    return { lastJoin: String(dollarUnits), joins: { ...r.joins, [round]: { dollarUnits: String(before + dollarUnits), at, tx } } };
  });
  await openOwnPending(s, round, tx, "joinDollarUnits");
  return round;
}

export async function pay(s: Session, to: Address, dollarUnits: bigint): Promise<Hash> {
  const { hash } = await s.a.pay(to, dollarUnits);
  s.record(hash, "Paid", formatDollars(dollarUnits));
  updateRecord(s.d.pool, s.me, (r) => ({
    payments: [{ hash, to, dollarUnits: String(dollarUnits), at: new Date().toISOString() }, ...r.payments],
  }));
  return hash;
}

/** `null` is everything. Refuses more than the balance before anything is sent. */
async function shareUnitsFor(s: Session, dollarUnits: bigint | null): Promise<{ units: bigint | "all"; dollars: bigint }> {
  const [handle, rate] = await Promise.all([
    pc.readContract({ address: s.d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [s.me] }),
    exchangeRate(pc, s.d.vToken),
  ]);
  const balance = await s.zama.userDecrypt(handle, s.d.shares);
  const worth = sharesToDollars(balance, rate);
  if (balance === 0n) throw new Error("there is nothing in your pool balance");
  if (dollarUnits === null) return { units: "all", dollars: worth };
  if (dollarUnits > worth + 5_000n) throw new Error(`cannot leave with ${formatDollars(dollarUnits)}: your pool balance is ${formatDollars(worth)}`);
  const units = dollarsToShares(dollarUnits, rate) + 1n;
  return units >= balance ? { units: "all", dollars: worth } : { units, dollars: dollarUnits };
}

export async function leave(s: Session, dollarUnits: bigint | null) {
  const { units, dollars } = await shareUnitsFor(s, dollarUnits);
  const { hash } = await s.a.leave(units);
  s.record(hash, "Left the pool", formatDollars(dollars));
  const round = await roundOf(s.d, hash);
  updateRecord(s.d.pool, s.me, ({ joins, lastExit }) => ({
    beforeLeave: { round, joins, lastExit },
    lastExit: String(dollars),
    // Leaving with everything ends the position; the next join starts a new one.
    ...(units === "all" && { joins: {} }),
  }));
  await openOwnPending(s, round, hash, "exitShareUnits");
}

export async function takeBack(s: Session, round: number) {
  const { hash } = await s.a.withdrawPending();
  s.record(hash, "Took it back");
  setOwnPending(s.d.pool, round, s.me, null);
  updateRecord(s.d.pool, s.me, (r) => {
    const undo = r.beforeLeave?.round === round ? r.beforeLeave : undefined;
    const { [round]: _gone, ...joins } = undo?.joins ?? r.joins;
    return { joins, lastJoin: Object.values(joins).at(-1)?.dollarUnits, ...(undo && { lastExit: undo.lastExit }), beforeLeave: undefined };
  });
}

export async function cashOut(s: Session, dollarUnits: bigint) {
  s.phase("Step 1 of 2");
  const { sent, requestId } = await s.a.cashOutRequest(dollarUnits);
  updateRecord(s.d.pool, s.me, () => ({ unfinished: { kind: "cashOut", requestId, dollarUnits: String(dollarUnits) } }));
  s.record(sent.hash, "Asked to cash out");
  await finishUnfinished(s, true);
}

/**
 * Leaves without a round. `fromRound`: the amount waits in the open round, so it is taken back first.
 * `null` is everything.
 */
export async function leaveInPublic(s: Session, dollarUnits: bigint | null, fromRound?: number) {
  const wanted = await (async () => {
    if (fromRound === undefined) return shareUnitsFor(s, dollarUnits);
    const pending = await s.a.pendingAmounts(fromRound);
    return { units: pending.exitShareUnits, dollars: sharesToDollars(pending.exitShareUnits, await exchangeRate(pc, s.d.vToken)) };
  })();
  if (fromRound !== undefined) {
    s.phase("First");
    s.step("Taking it back from the round");
    await takeBack(s, fromRound);
  }
  s.phase("Step 1 of 3");
  s.step("Sending");
  const { sent, requestId } = await s.exit.request(wanted.units);
  updateRecord(s.d.pool, s.me, () => ({
    unfinished: { kind: "publicExit", requestId, dollarUnits: String(wanted.dollars) },
    ...(wanted.units === "all" && { joins: {} }),
  }));
  s.record(sent.hash, "Asked to leave in public");
  await finishUnfinished(s, true);
}

/**
 * The rest of a cash-out or public exit, from wherever it stopped. `fresh`: asked for a moment ago, so it is waiting for
 * certain. A late node may not know the request yet, and taking its word would call the cash-out done.
 */
export async function finishUnfinished(s: Session, fresh = false) {
  const u = readRecord(s.d.pool, s.me).unfinished;
  if (!u) return;
  const token = u.kind === "cashOut" ? s.d.dollars : s.d.shares;
  const of = u.kind === "cashOut" ? 2 : 3;
  const waiting = fresh || (await pc.readContract({ address: token, abi: abis.wrapper, functionName: "unwrapRequester", args: [u.requestId] })) !== zeroAddress;
  if (waiting) {
    s.phase(`Step 2 of ${of}`);
    s.step("Waiting for Zama's network to open the amount");
    const { hash } = await (u.kind === "cashOut" ? s.a.cashOutFinalize(u.requestId) : s.exit.finalize(u.requestId));
    s.record(hash, u.kind === "cashOut" ? "Cashed out" : "Opened the amount in public", formatDollars(BigInt(u.dollarUnits)));
  }
  if (u.kind === "publicExit") {
    s.phase("Step 3 of 3");
    s.step("Taking it out of Venus");
    const held = await pc.readContract({ address: s.d.vToken, abi: abis.vToken, functionName: "balanceOf", args: [s.me] });
    if ((held as bigint) > 0n) s.record((await s.exit.redeem()).hash, "Left in public", formatDollars(BigInt(u.dollarUnits)));
  }
  updateRecord(s.d.pool, s.me, () => ({ unfinished: undefined }));
}

/** "50.00" on screen may be 49.9984 underneath. Asking for what the screen shows means everything, not too much. */
export const fit = (asked: bigint, balance: bigint | undefined) =>
  balance !== undefined && asked > balance && asked - balance <= 5_000n ? balance : asked;
