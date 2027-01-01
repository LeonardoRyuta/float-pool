// Moves shared by more than one panel. Each records what it did as it goes, so a refresh can pick it up again.
import {
  abis, dollarsToShares, exchangeRate, formatDollars, sharesToDollars, type Address, type Deployment, type Hash,
} from "@float/core";
import { isAddressEqual, parseEventLogs, TransactionNotFoundError, zeroAddress } from "viem";
import { pc } from "../../app/env";
import { handlesOf } from "../../app/queries";
import { ownPending, setOwnPending, type OwnPending } from "../../app/stores";
import { readRecord, updateRecord, type Unfinished } from "./member";
import { chainRefused, type Session } from "./session";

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

/** Shown as the reason an action failed. The transaction itself succeeded, so it is in the list of transactions. */
const nothingMoved = (more = "") =>
  new Error(`Nothing moved. The transaction went through, but it moved zero. This happens when the wallet holds less than the amount${more}`);

/**
 * What the pool really holds for this member in a round, and what this one transaction moved. A private transfer above the
 * balance succeeds and moves zero, so the figure is always read back and never the one that was typed. The key network may
 * need a moment before it can open a value this new; after fifteen seconds this gives up (`null`) and the row keeps its
 * "Show mine" button.
 */
async function openOwnPending(s: Session, round: number, tx: Hash, side: keyof OwnPending): Promise<bigint | null> {
  s.patience(15_000);
  const before = ownPending(s.d.pool, round, s.me) ?? { joinDollarUnits: 0n, exitShareUnits: 0n };
  // A connected wallet that has never opened its private dollars would be asked for one more signature. It made them just
  // now, so there the round's own figure says it as well.
  const silent = side === "exitShareUnits" || (await s.zama.hasPermit(s.d.dollars).catch(() => false));
  let moved = silent ? await s.a.transferAmount(tx).catch(() => null) : null;
  try {
    const of = await handlesOf(s.d, round, s.me);
    let amounts = await s.a.pendingAmounts(round);
    if (amounts.joinDollarUnits + amounts.exitShareUnits === 0n && moved !== 0n) {
      // A fast keeper has already paid it out; the transaction still holds the amount it moved.
      moved ??= await s.a.transferAmount(tx);
      amounts = { ...before, [side]: before[side] + moved };
    }
    setOwnPending(s.d.pool, round, s.me, amounts, of);
    return moved ?? amounts[side] - before[side];
  } catch {
    return moved;
  }
}

/** Returns the round it joined and what arrived there; `null` when that could not be opened. */
export async function addToPool(s: Session, dollarUnits: bigint): Promise<{ round: number; arrived: bigint | null }> {
  const sent = await s.a.addToPool(dollarUnits);
  ["Allowed the private dollars contract", "Made 1,000 private", "Joined, amount not checked"].slice(-sent.length).forEach((title, i) => s.record(sent[i]!.hash, title));
  const tx = sent.at(-1)!.hash;
  const round = await roundOf(s.d, tx);
  const arrived = await openOwnPending(s, round, tx, "joinDollarUnits");
  if (arrived !== null) s.record(tx, arrived ? "Joined" : "Joined with nothing", formatDollars(arrived));
  if (arrived === 0n) throw nothingMoved(`. Your seat in round ${round} is empty`);
  const put = arrived ?? dollarUnits;
  updateRecord(s.d.pool, s.me, (r) => {
    const before = BigInt(r.joins[round]?.dollarUnits ?? 0);
    const at = r.joins[round]?.at ?? new Date().toISOString();
    return { lastJoin: String(put), joins: { ...r.joins, [round]: { dollarUnits: String(before + put), at, tx } } };
  });
  return { round, arrived };
}

export async function pay(s: Session, to: Address, dollarUnits: bigint, sent: (hash: Hash) => void) {
  const rate = await exchangeRate(pc, s.d.vToken);
  const { hash } = await s.a.pay(to, dollarUnits);
  s.record(hash, NOT_CHECKED);
  updateRecord(s.d.pool, s.me, (r) => ({
    payments: [{ hash, to, dollarUnits: String(dollarUnits), at: new Date().toISOString(), rate: String(rate) }, ...r.payments],
  }));
  sent(hash);
  s.phase("Sent");
  s.step("Reading back what it moved");
  s.patience(30_000);
  await checkPayment(s, hash).catch((error) => console.warn("the payment's amount could not be read", error));
  if (readRecord(s.d.pool, s.me).payments.find((p) => p.hash === hash)?.moved === "0") throw nothingMoved();
}

const NOT_CHECKED = "Payment sent, amount not checked";

/** Reads back what a payment moved. Only then does the page name an amount for it. */
export async function checkPayment(s: Session, hash: Hash) {
  const shares = await s.a.transferAmount(hash);
  const payment = readRecord(s.d.pool, s.me).payments.find((p) => p.hash === hash);
  if (!payment) return;
  const moved = sharesToDollars(shares, payment.rate ? BigInt(payment.rate) : await exchangeRate(pc, s.d.vToken));
  s.record(hash, moved ? "Paid" : "Payment that moved nothing", moved ? formatDollars(moved) : undefined);
  updateRecord(s.d.pool, s.me, (r) => ({ payments: r.payments.map((p) => (p.hash === hash ? { ...p, moved: String(moved) } : p)) }));
}

/** Refuses more than the balance before anything is sent. */
async function shareUnitsFor(s: Session, dollarUnits: bigint | "all"): Promise<{ units: bigint | "all"; dollars: bigint; balance: bigint }> {
  const [handle, rate] = await Promise.all([
    pc.readContract({ address: s.d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [s.me] }),
    exchangeRate(pc, s.d.vToken),
  ]);
  const balance = await s.zama.userDecrypt(handle, s.d.shares);
  const worth = sharesToDollars(balance, rate);
  if (balance === 0n) throw new Error("there is nothing in your pool balance");
  if (dollarUnits === "all") return { units: "all", dollars: worth, balance };
  if (dollarUnits > worth + 5_000n) throw new Error(`cannot leave with ${formatDollars(dollarUnits)}: your pool balance is ${formatDollars(worth)}`);
  const units = dollarsToShares(dollarUnits, rate) + 1n;
  return units >= balance ? { units: "all", dollars: worth, balance } : { units, dollars: dollarUnits, balance };
}

export async function leave(s: Session, dollarUnits: bigint | "all") {
  const { units, dollars } = await shareUnitsFor(s, dollarUnits);
  const { hash } = await s.a.leave(units);
  s.record(hash, "Left the pool, amount not checked");
  const round = await roundOf(s.d, hash);
  updateRecord(s.d.pool, s.me, ({ joins, lastExit }) => ({
    beforeLeave: { round, joins, lastExit },
    lastExit: String(dollars),
    // Leaving with everything ends the position; the next join starts a new one.
    ...(units === "all" && { joins: {} }),
  }));
  const shares = await openOwnPending(s, round, hash, "exitShareUnits");
  if (shares === 0n) {
    s.record(hash, "Left with nothing");
    updateRecord(s.d.pool, s.me, ({ beforeLeave }) => ({ joins: beforeLeave?.joins ?? {}, lastExit: beforeLeave?.lastExit, beforeLeave: undefined }));
    throw nothingMoved(`. Your seat in round ${round} is empty`);
  }
  if (shares === null) return;
  const left = sharesToDollars(shares, await exchangeRate(pc, s.d.vToken));
  s.record(hash, "Left the pool", formatDollars(left));
  updateRecord(s.d.pool, s.me, () => ({ lastExit: String(left) }));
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

/** The first of two steps, remembered from the moment it is sent, so that a reload at any point can pick it up. */
async function firstStep(s: Session, u: Pick<Unfinished, "kind" | "dollarUnits">, title: string, request: () => Promise<{ sent: { hash: Hash }; requestId: Hash }>) {
  // The page remembers one, and a second would push the first out of sight.
  if (readRecord(s.d.pool, s.me).unfinished) throw new Error("there is an earlier cash-out or exit that is not finished: finish it first");
  let nonce: number | undefined;
  /** The number the wallet sent it under. While the node does not know the transaction, it is the next one the node expects: asked for before, so that it cannot count this one. */
  const noteNonce = async (tx: Hash) => {
    const next = await pc.getTransactionCount({ address: s.me, blockTag: "pending" });
    nonce = await pc.getTransaction({ hash: tx }).then((sent) => sent.nonce, (error: unknown) => (error instanceof TransactionNotFoundError ? next : undefined));
    updateRecord(s.d.pool, s.me, ({ unfinished }) => (unfinished?.tx === tx ? { unfinished: { ...unfinished, nonce } } : {}));
  };
  s.onSent((tx) => {
    updateRecord(s.d.pool, s.me, () => ({ unfinished: tx ? { ...u, tx } : undefined }));
    if (tx) void noteNonce(tx).catch(() => {});
  });
  const { sent, requestId } = await request().catch((error: unknown) => {
    if (chainRefused(error)) updateRecord(s.d.pool, s.me, () => ({ unfinished: undefined })); // there is nothing to finish
    throw error;
  });
  s.onSent(undefined);
  updateRecord(s.d.pool, s.me, () => ({ unfinished: { ...u, tx: sent.hash, nonce, requestId } }));
  s.record(sent.hash, title);
}

/** Returns what arrived in public, or null when somebody else had finished it. */
export async function cashOut(s: Session, dollarUnits: bigint): Promise<bigint | null> {
  s.phase("Step 1 of 2");
  await firstStep(s, { kind: "cashOut", dollarUnits: String(dollarUnits) }, "Asked to cash out", () => s.a.cashOutRequest(dollarUnits));
  return finishUnfinished(s, true);
}

/**
 * Leaves without a round. `shareUnits`: the whole balance as the page has named it. What arrives after that was not named, and
 * stays. `fromRound`: these units wait in the open round, so they are taken back first; when others wait there, nothing is sent.
 */
export async function leaveInPublic(s: Session, from: { dollarUnits: bigint } | { shareUnits: bigint; fromRound?: number }) {
  const fromRound = "shareUnits" in from ? from.fromRound : undefined;
  const wanted = await (async () => {
    if ("dollarUnits" in from) return shareUnitsFor(s, from.dollarUnits);
    if (fromRound === undefined) {
      const now = await shareUnitsFor(s, "all");
      if (now.balance < from.shareUnits) throw new Error("there is less in your pool balance than this page has shown: look at it again");
      if (now.balance > from.shareUnits) return { ...now, units: from.shareUnits, dollars: sharesToDollars(from.shareUnits, await exchangeRate(pc, s.d.vToken)) };
      return now;
    }
    const of = await handlesOf(s.d, fromRound, s.me);
    const pending = await s.a.pendingAmounts(fromRound);
    setOwnPending(s.d.pool, fromRound, s.me, pending, of);
    if (pending.exitShareUnits !== from.shareUnits) throw new Error("there is another amount waiting in the round than this page has shown: look at it again");
    return { balance: undefined, units: pending.exitShareUnits, dollars: sharesToDollars(pending.exitShareUnits, await exchangeRate(pc, s.d.vToken)) };
  })();
  if (fromRound !== undefined) {
    s.phase("First");
    s.step("Taking it back from the round");
    await takeBack(s, fromRound);
  }
  s.phase("Step 1 of 3");
  s.step("Sending");
  await firstStep(s, { kind: "publicExit", dollarUnits: String(wanted.dollars) }, "Asked to leave in public", () => s.exit.request(wanted.units === "all" ? wanted.balance! : wanted.units));
  if (wanted.units === "all") updateRecord(s.d.pool, s.me, () => ({ joins: {} }));
  await finishUnfinished(s, true);
}

/** The request that a first step made. A reload can come before its receipt, and then only the hash is known. `other`: the one it has after its owner changed it in the wallet. */
async function requestOf(s: Session, u: Unfinished, other?: Hash): Promise<Hash> {
  if (u.requestId) return u.requestId;
  const forget = (why: string) => {
    updateRecord(s.d.pool, s.me, () => ({ unfinished: undefined }));
    return new Error(why);
  };
  s.step("Looking for the first step on the chain");
  const what = u.kind === "cashOut" ? "cash-out" : "exit in public";
  if (other && other !== u.tx) {
    // Another one of this wallet, an older one that is finished say, would make the page forget the one it waits for.
    const sent = await pc.getTransaction({ hash: other }).catch((error: unknown) => {
      if (error instanceof TransactionNotFoundError) throw new Error("This page does not find that transaction on the chain. Nothing was sent");
      throw error;
    });
    if (u.nonce === undefined) throw new Error(`This page did not note the number of the first step, so it cannot tell whether that transaction took its place. Nothing was sent`);
    if (!isAddressEqual(sent.from, s.me) || sent.nonce !== u.nonce) throw new Error(`That transaction did not take the place of the first step of this ${what}. Nothing was sent`);
  }
  const receipt = await pc.waitForTransactionReceipt({ hash: other ?? u.tx!, timeout: 60_000 }).catch(async (error) => {
    const lost = await pc.getTransaction({ hash: other ?? u.tx! }).then(() => false, (e) => e instanceof TransactionNotFoundError);
    if (!lost) throw error;
    // Not forgotten: sped up in the wallet, it is there under another hash, and the contract holds the amount.
    updateRecord(s.d.pool, s.me, () => ({ unfinished: { ...u, notFound: true } }));
    throw new Error("This page does not find the first step on the chain. If you changed it in your wallet, it may be there under another hash: with that one this page can go on");
  });
  const token = u.kind === "cashOut" ? s.d.dollars : s.d.shares;
  const event = parseEventLogs({ abi: abis.wrapper, eventName: "UnwrapRequested", logs: receipt.logs }).find((e) => isAddressEqual(e.address, token));
  // A mistyped hash must not make the page forget the right one.
  if (other && (receipt.status !== "success" || !event || !isAddressEqual(event.args.receiver, s.me))) throw new Error(`That transaction is not the first step of a ${what} by this wallet. Nothing was sent`);
  if (receipt.status !== "success" || !event) throw forget(`The chain refused the first step of your ${what}, so nothing moved. You can start again`);
  const requestId = event.args.unwrapRequestId;
  updateRecord(s.d.pool, s.me, () => ({ unfinished: { ...u, tx: other ?? u.tx, requestId, notFound: undefined } }));
  return requestId;
}

/**
 * The rest of a cash-out or public exit, from wherever it stopped. `fresh`: asked for a moment ago, so it is waiting for
 * certain. A late node may not know the request yet, and taking its word would call the cash-out done. Returns what
 * arrived in public, or null when somebody else had finished it.
 */
export async function finishUnfinished(s: Session, fresh = false, other?: Hash): Promise<bigint | null> {
  const u = readRecord(s.d.pool, s.me).unfinished;
  if (!u) return null;
  const done = () => updateRecord(s.d.pool, s.me, () => ({ unfinished: undefined }));
  const requestId = await requestOf(s, u, other);
  const token = u.kind === "cashOut" ? s.d.dollars : s.d.shares;
  const waiting = fresh || (await pc.readContract({ address: token, abi: abis.wrapper, functionName: "unwrapRequester", args: [requestId] })) !== zeroAddress;
  s.phase(`Step 2 of ${u.kind === "cashOut" ? 2 : 3}`);
  s.step("Waiting for Zama's network to open the amount");
  if (u.kind === "cashOut") {
    const out = waiting ? await s.a.cashOutFinalize(requestId) : null;
    if (out) s.record(out.hash, "Cashed out", formatDollars(out.dollarUnits));
    done();
    if (out?.dollarUnits === 0n) throw nothingMoved();
    return out && out.dollarUnits;
  }
  if (waiting) {
    const { hash, shareUnits } = await s.exit.finalize(requestId);
    s.record(hash, "Opened the amount in public", formatDollars(sharesToDollars(shareUnits, await exchangeRate(pc, s.d.vToken))));
    if (shareUnits === 0n) {
      done();
      throw nothingMoved();
    }
  }
  s.phase("Step 3 of 3");
  s.step("Taking it out of Venus");
  const held = await pc.readContract({ address: s.d.vToken, abi: abis.vToken, functionName: "balanceOf", args: [s.me] });
  const out = (held as bigint) > 0n ? await s.exit.redeem() : null;
  if (out) s.record(out.hash, "Left in public", formatDollars(out.dollarUnits));
  done();
  return out && out.dollarUnits;
}

/** "50.00" on screen may be 49.9984 underneath. Asking for what the screen shows means everything, not too much. */
export const fit = (asked: bigint, balance: bigint | undefined) =>
  balance !== undefined && asked > balance && asked - balance <= 5_000n ? balance : asked;
