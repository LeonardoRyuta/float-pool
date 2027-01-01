// One thing at a time: a member's action, the step it is at, and how it failed. Held outside React, so it survives the
// round panel moving from "open" to "closed" while a round is being finished.
import { actions, publicExit, type Address, type Deployment, type Hash, type ZamaClient } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { BaseError, ContractFunctionRevertedError, HttpRequestError, InsufficientFundsError, RpcError, TimeoutError, TransactionExecutionError, UserRejectedRequestError, WaitForTransactionReceiptTimeoutError } from "viem";
import { getTransaction } from "viem/actions";
import { CHAIN_ID, CHAIN_NAME, LOCAL, shownDeployment, pc } from "../../app/env";
import { holdRegularReads, PRIVATE } from "../../app/route";
import { useSigner, type Signer } from "../../app/signer";
import { recordActivity } from "../../app/stores";
import { zamaFor } from "../../app/zama";
import type { Own } from "../round/status";
import { replacementOf } from "./replaced";

/** `round`: the round it works on, what it does there and since when (this computer's clock). */
export type Task = { key: string; phase?: string; step: string; usual?: string; round?: { id: number; step: Own["step"]; at: number } };

let task: Task | null = null;
const errors = new Map<string, string>();
/** What the last run of an action did, so that its page can say it again after a visit to another one. In memory, like the errors: after a reload the form is empty, and nothing is shown that this page did not see happen. */
export type Result = { key: string; at: number; hash?: Hash; units?: string; to?: Address; round?: number };
const results = new Map<string, Result>();
/**
 * What a run did, step by step, with the hash its wallet returned and the block of the receipt. Kept like the results, also
 * after a failure. `now` on a run that is over: it was sent and no receipt came, so nobody here knows more. A step that
 * ended in any other way without a word from the wallet or the chain is left out.
 */
export type TrailStep = { text: string; state: "now" | "done" | "declined" | "failed"; hash?: Hash; block?: number };
/** `sentAt`: when the wallet returned the newest hash (this computer's clock). */
export type Trail = { steps: TrailStep[]; sentAt?: number };
const trails = new Map<string, Trail>();
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const changed = () => listeners.forEach((f) => f());

/** The wait for the input proof on chain 97, as measured in the browser (evidence/timings.md). The local mock is instant, so it promises nothing. */
const ENCRYPT_USUAL = LOCAL ? undefined : PRIVATE ? "half a minute to a minute through the mixnet" : "about 15 s";

/**
 * That something was handed over whose receipt this page has not read, for every tab of this browser: set before the wallet or
 * the node is asked, so that a page loaded again in between still knows. Which action, no amount. "2": one before it is as unknown.
 */
const askedKey = (me: Address, key: string) => `float.asked.${CHAIN_ID}.${me}:${key}`.toLowerCase();
/** True when an earlier run of this action may have gone through and nothing said so yet. */
export function useSentBefore(key: string): boolean {
  const { signer } = useSigner();
  return useSyncExternalStore(subscribe, () => task?.key !== key && !!signer && !!localStorage.getItem(askedKey(signer.address, key)));
}
addEventListener("storage", changed); // another tab wrote it
/** The transactions whose receipts have been counted below, or by the run that sent them, for this tab. */
const READ = "float.read";
function firstRead(hash: Hash): boolean {
  const all = (sessionStorage.getItem(READ) ?? "").split(",");
  if (all.includes(hash)) return false;
  sessionStorage.setItem(READ, [...all.slice(-20), hash].join());
  return true;
}
/** How one that was asked for has ended is known after all, whichever way. It says nothing about one before it. `hash`: each counts once. */
export function settle(me: Address, key: string, hash?: Hash) {
  if (hash && !firstRead(hash)) return;
  const at = askedKey(me, key);
  if (localStorage.getItem(at) === "2") localStorage.setItem(at, "1");
  else localStorage.removeItem(at);
  changed();
}
/** Its reader has given up waiting to know, and does not want to hear of looking for it either. */
export function doubt(me: Address, key: string) {
  const at = askedKey(me, key);
  errors.delete(`${me}:unfinished`);
  if (!localStorage.getItem(at)) localStorage.setItem(at, "1");
  changed();
}

/** Disconnect (app/signer.tsx): what these runs did and the amounts in it. `forgets` tells a run that is still on. */
let forgets = 0;
addEventListener("float:forgot", () => {
  forgets++;
  for (const kept of [errors, results, trails]) kept.clear();
  changed();
});

const ENCRYPTING = "Encrypting on your device";
const WAITING = "Waiting for a block";
/** Only a browser wallet asks its owner; the others sign at once. */
const sendingStep = (signer: Signer) => (signer.kind === "injected" ? "Confirm it in your wallet" : "Sending");
const isSending = (text: string) => /^Sending(: confirm|$)/.test(text);

/** The step before is over. Sending and waiting are not done because something else begins: the hash and the receipt say that. */
const settled = (steps: TrailStep[], sending: string) =>
  steps.flatMap((s): TrailStep[] => (s.state !== "now" ? [s] : s.text === sending || s.text === WAITING ? [] : [{ ...s, state: "done", text: s.text === ENCRYPTING ? "Encrypted on your device" : s.text }]));

/** This transaction got into a block and was undone there. */
export const failedInBlock = (block: number) => `This transaction is in block ${block.toLocaleString("en-US")}, marked as failed. Nothing moved in it; its fee was paid.`;
class FailedOnChain extends Error {
  constructor(block: number) {
    super(failedInBlock(block));
  }
}

export const chainRefused = (error: unknown) => error instanceof FailedOnChain;

/** The owner cancelled it in the wallet, or sent something else in its place. */
class Replaced extends Error {
  constructor() {
    super("Your wallet sent another transaction in place of this one, so this step did not go through.");
  }
}

/** The key network needs a moment after a transaction before it can open a new value. */
const PATIENCE_MS = 180_000;

export type Session = {
  d: Deployment;
  me: Address;
  a: ReturnType<typeof actions>;
  exit: ReturnType<typeof publicExit>;
  zama: ZamaClient;
  /** How long to keep asking for a value the key network cannot open yet, from now on. */
  patience(ms: number): void;
  /** "Step 1 of 2" in front of whatever the action is doing. */
  phase(text: string | undefined): void;
  step(text: string, usual?: string): void;
  /** What the action is doing with a round, for the sentences about that round. */
  at(id: number, step: Own["step"]): void;
  record(hash: Hash, title: string, detail?: string): void;
  /** What there is to say about this run. Shown when it has ended, also if a later step failed. */
  result(r: Omit<Result, "key" | "at">): void;
  /** Called with the hash of every transaction from now on, before its receipt is there; with the new one when it was sped up in the wallet, and with `null` when another took its place. */
  onSent(f: ((hash: Hash | null) => void) | undefined): void;
  /** Called before every transaction is handed over, and when its receipt is read, or it is known that it was not sent or moved nothing. Without a second call nobody knows. */
  onAsk(f: (how: "asked" | "through" | "not") => void): void;
  /** True from the moment the wallet was first asked to send something. */
  sending(): boolean;
  /** Of what was handed over: whether nobody here knows how the last one ended, and whether one is in a block. */
  known(): { open: boolean; through: boolean };
};

export async function openSession(signer: Signer, d: Deployment, show: (t: Partial<Task>) => void = () => {}, result: Session["result"] = () => {}, trace: (change: (t: Trail) => Trail) => void = () => {}): Promise<Session> {
  const base = await zamaFor(signer.walletClient);
  const me = signer.address;
  let now: Partial<Task> = {};
  const say = (text: string, usual?: string) => show((now = { step: text, usual }));
  const send = sendingStep(signer);
  const begin = (text: string) =>
    trace((t) => (t.steps.some((s) => s.state === "now" && s.text === text) ? t : { ...t, steps: [...settled(t.steps, send), { text, state: "now" }] }));
  const step = (text: string, usual?: string) => {
    say(text, usual);
    begin(isSending(text) ? send : text);
  };
  let patience = PATIENCE_MS;
  const zama: ZamaClient = {
    ...base,
    async encrypt64(value, contract, user) {
      step(ENCRYPTING, ENCRYPT_USUAL);
      const sealed = await base.encrypt64(value, contract, user);
      step(signer.kind === "injected" ? "Sending: confirm it in your wallet" : "Sending");
      return sealed;
    },
    async userDecrypt(handle, contract) {
      const before = now;
      const started = Date.now();
      say("Reading your own amount"); // part of the step it interrupts, so it is not one of its own
      try {
        for (;;)
          try {
            return await base.userDecrypt(handle, contract);
          } catch (error) {
            // A balance written seconds ago may not be ready there yet. The signature is kept, so asking again needs no other.
            if (final(error) || Date.now() - started > patience) throw error;
            say("Reading your own amount: Zama's network is not ready with it yet, asking again");
            await new Promise((done) => setTimeout(done, 4_000));
          }
      } finally {
        if (before.step) say(before.step, before.usual);
      }
    },
    async publicDecrypt(handles) {
      const started = Date.now();
      for (;;)
        try {
          return await base.publicDecrypt(handles);
        } catch (error) {
          if (Date.now() - started > PATIENCE_MS) throw new Error("Zama's network did not answer. Your money is not lost, but it waits for the network; try again in a while", { cause: error });
          await new Promise((done) => setTimeout(done, 4_000));
        }
    },
  };
  let sending = false;
  const known = { open: false, through: false };
  let onSent: ((hash: Hash | null) => void) | undefined;
  let asker: Parameters<Session["onAsk"]>[0] = () => {};
  const onAsk: typeof asker = (how) => {
    known.open = how === "asked";
    known.through ||= how === "through";
    asker(how);
  };
  /** Sped up in the wallet: the same transaction under another hash. The core goes on with the one it was given. */
  const renamed = new Map<Hash, Hash>();
  const nameOf = (hash: Hash) => renamed.get(hash) ?? hash;
  const writeContract = (async (call: Parameters<Signer["walletClient"]["writeContract"]>[0]) => {
    sending = true;
    begin(send);
    onAsk("asked");
    const hash = await signer.walletClient.writeContract(call).catch((error: unknown) => {
      if (!mayHaveGone(error)) onAsk("not");
      throw error;
    });
    onSent?.(hash);
    trace((t) => ({ sentAt: Date.now(), steps: [...settled(t.steps, send), { text: "Sent", state: "done", hash }, { text: WAITING, state: "now", hash }] }));
    return hash;
  }) as Signer["walletClient"]["writeContract"];
  // The action waits for this receipt anyway. Beside it the page looks whether another transaction took the place of this one.
  const waitForTransactionReceipt = (async (args: Parameters<typeof pc.waitForTransactionReceipt>[0]) => {
    const before = now;
    if (before.step && isSending(before.step)) say(WAITING);
    let hash = args.hash;
    let over = false;
    // The node of a browser wallet has what it sent before ours has. In private mode nothing more is asked of it.
    const wallet = signer.kind === "injected" && !PRIVATE ? { getTransaction: (of: { hash: Hash }) => getTransaction(signer.walletClient, of) } : undefined;
    const own = new AbortController();
    const waiting = pc.waitForTransactionReceipt({ ...args, checkReplacement: false, signal: own.signal });
    const found = await Promise.race([
      waiting.then((receipt) => ({ receipt, same: true })),
      replacementOf(pc, hash, me, () => over, wallet).then((by) => by ?? waiting.then((receipt) => ({ receipt, same: true }))),
    ]).finally(() => {
      over = true;
      waiting.catch(() => {}); // stopped by us
      own.abort();
    });
    const { receipt } = found;
    if (receipt.transactionHash !== hash) {
      if (!found.same) {
        onSent?.(null);
        onAsk("not");
        trace((t) => ({ ...t, steps: t.steps.filter((s) => s.hash !== hash) }));
        throw new Replaced();
      }
      const [was, now] = [hash, receipt.transactionHash];
      renamed.set(was, (hash = now));
      onSent?.(now);
      trace((t) => ({ ...t, steps: t.steps.map((s) => (s.hash === was ? { ...s, hash: now } : s)) }));
    }
    const block = Number(receipt.blockNumber);
    const failed = receipt.status !== "success";
    firstRead(hash);
    onAsk(failed ? "not" : "through");
    trace((t) => ({ ...t, steps: t.steps.map((s) => (s.state === "now" && s.hash === hash ? { text: "In a block", state: failed ? "failed" : "done", block, ...(failed && { hash }) } : s)) }));
    if (failed) throw new FailedOnChain(block);
    if (now.step === WAITING) say(before.step!, before.usual);
    return receipt;
  }) as typeof pc.waitForTransactionReceipt;
  const getTransactionReceipt = ((args) => pc.getTransactionReceipt({ hash: nameOf(args.hash) })) as typeof pc.getTransactionReceipt;
  /** What the core hands back, with the hash that is on the chain. */
  const named = <T,>(x: T): T => {
    if (Array.isArray(x)) return x.map(named) as T;
    if (!renamed.size || !x || typeof x !== "object") return x;
    const { hash, sent } = x as { hash?: Hash; sent?: unknown };
    return { ...x, ...(hash && { hash: nameOf(hash) }), ...(sent !== undefined && { sent: named(sent) }) };
  };
  const withNames = <T extends object>(api: T): T =>
    Object.fromEntries(Object.entries(api).map(([name, f]) => [name, async (...args: unknown[]) => named(await f(...args))])) as T;
  const context = { pc: { ...pc, waitForTransactionReceipt, getTransactionReceipt }, wc: { ...signer.walletClient, writeContract }, zama, d };
  return {
    d, me, zama, step, result,
    patience: (ms) => (patience = ms),
    onSent: (f) => (onSent = f),
    onAsk: (f) => (asker = f),
    sending: () => sending,
    known: () => known,
    a: withNames(actions(context)),
    exit: withNames(publicExit(context)),
    phase: (phase) => show({ phase }),
    at: (id, step) => show({ round: { id, step, at: Date.now() } }),
    record: (hash, title, detail) => recordActivity(me, { hash, title, detail }),
  };
}

const REVERTS: Record<string, string> = {
  RoundHeld: "The round needs more members before it can close",
  NothingPending: "Nothing of yours is waiting in the open round. It may have closed a moment ago",
  RateMoved: "Venus's rate moved too far while the round was closed. After the deadline anyone can rescue it and you get your exact amount back",
  TooLate: "The deadline of this round has passed. It can only be rescued now",
  TooEarly: "This round cannot be rescued before its deadline",
  VenusError: "Venus refused the transfer. Nothing moved",
  VenusShortfall: "Venus would have paid too little, so the pool refused. Nothing moved",
};

/** Any error in the chain of causes: the Zama SDK wraps what viem threw. */
function caused(error: unknown, is: (e: Error) => boolean): boolean {
  for (let e = error; e instanceof Error; e = e.cause) if (is(e)) return true;
  return false;
}
const isOffline = (error: unknown) => caused(error, (e) => e instanceof HttpRequestError || e instanceof TimeoutError);
const isDeclined = (error: unknown) => caused(error, (e) => e.name === "SigningRejectedError" || e instanceof UserRejectedRequestError);
/** The relayer refuses a signature dated later than its own clock (core tries for some seconds first). */
const isClockFast = (error: unknown) => caused(error, (e) => e.message.includes("requestValidity"));
/** Asking again at once would end the same way, or would open the wallet once more. */
const final = (error: unknown) => isOffline(error) || isDeclined(error) || isClockFast(error);

const CLOCK = "Your computer's clock is fast, so Zama's network refuses to open your amounts. Set the clock to automatic time, then try again.";
/** Why a sealed value of your own could not be opened. */
export const whyNotOpened = (error: unknown, what: string) =>
  isClockFast(error) ? CLOCK : isDeclined(error) ? "You declined the signature that opens your own amounts." : `Zama's network did not open ${what}.`;

const MAYBE = "The last step may have gone through";
/** A failure after which nobody here knows whether the last step was sent. */
export const saysMaybe = (error?: string) => !!error?.includes(MAYBE);
export const mayHaveGone = (error: unknown) => explain(error, true).includes(MAYBE);

const BEFORE = "What was sent before it is in a block.";
const DECLINED = "You declined it in your wallet. This step was not sent.";

/**
 * `sending`: a transaction had been handed over before the failure. Then nobody here knows whether it arrived, and
 * repeating a payment that did would pay twice. `through`: what was handed over before is in a block.
 */
export function explain(error: unknown, sending = false, through = false): string {
  const after = sending
    ? `${MAYBE} all the same. Check your balance and the list of transactions before you try again.`
    : through ? `${BEFORE} Check your balance and the list of transactions before you try again.`
    : "Nothing was sent and your money has not moved. Try again in a moment.";
  if (error instanceof FailedOnChain || error instanceof Replaced) return error.message;
  if (isClockFast(error)) return `${CLOCK} ${through ? BEFORE : "Nothing was sent."}`;
  if (isOffline(error)) return `This page lost its connection to ${CHAIN_NAME}. ${after}`;
  if (caused(error, (e) => e instanceof WaitForTransactionReceiptTimeoutError)) return `No confirmation of the last step came from ${CHAIN_NAME}. ${after}`;
  if (caused(error, (e) => e.name === "SigningRejectedError")) return DECLINED;
  if (caused(error, (e) => ["RelayerRequestFailedError", "EncryptionFailedError"].includes(e.name))) return `Zama's network did not answer. ${after}`;
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return DECLINED;
    // Nodes word it differently, and viem knows only some of the wordings.
    const poor = (e: unknown) => e instanceof InsufficientFundsError || /(insufficient|enough) funds/i.test(`${(e as Error)?.message} ${(e as BaseError)?.details}`);
    if (error.walk(poor)) return "This wallet does not have enough test BNB for the fee. This step was not sent. Send it a little test BNB and try again.";
    // The node answered the sending itself with an error of no known kind. It may have taken the transaction all the same.
    if (sending && error.walk((e) => e instanceof TransactionExecutionError && e.cause instanceof RpcError)) return `No confirmation of the last step came from ${CHAIN_NAME}. ${after}`;
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const known = revert && REVERTS[revert.data?.errorName ?? ""];
    // A bare revert of the token below (two tabs spending the same dollars, say) has no name; its bytes help nobody.
    if (revert && !known && !revert.reason)
      return `The contract refused this step, so it moved nothing. ${through ? `${BEFORE} ` : ""}This wallet may have acted in another tab or window: look at your balance, then try again.`;
    const said = `${known || error.shortMessage.split("\n")[0]}`.replace(/\.?$/, ".");
    // Such as "nonce too low": the node may have the transaction already, or this wallet sent another one just before.
    return (sending || through) && !revert ? `${said} ${after}` : said;
  }
  const text = (error instanceof Error ? error.message : String(error)).split("\n")[0]!;
  // The core library checks amounts against the decrypted balance before it sends.
  const refused = /^(cannot|join less|there is|there are|fewer)/.test(text);
  return `${text[0]?.toUpperCase()}${text.slice(1)}`.replace(/\.?$/, ".") + (refused && !through ? " Nothing was sent." : "");
}

/** `await run("pay", "Checking…", async (s) => …)`: true when it went through. Refuses while something else is running. */
export function useRun() {
  const { signer } = useSigner();
  const queries = useQueryClient();
  return useCallback(
    async (key: string, first: string, work: (s: Session) => Promise<unknown>): Promise<boolean> => {
      const d = shownDeployment();
      if (!signer || !d || task) return false;
      const errorKey = `${signer.address}:${key}`;
      errors.delete(errorKey);
      errors.delete(`${signer.address}:unfinished`); // the end of an earlier one, said until something else begins
      results.delete(errorKey);
      const trace = (change: (t: Trail) => Trail) => {
        trails.set(errorKey, change(trails.get(errorKey) ?? { steps: [] }));
        changed();
      };
      /** `now`, once the run is over. */
      const close = (end: (s: TrailStep) => TrailStep[]) => trace((t) => ({ ...t, steps: t.steps.flatMap((s) => (s.state === "now" ? end(s) : [s])) }));
      trails.set(errorKey, { steps: [{ text: isSending(first) ? sendingStep(signer) : first, state: "now" }] });
      task = { key, step: first };
      holdRegularReads(true);
      changed();
      const show = (t: Partial<Task>) => {
        task = { ...task!, ...t };
        changed();
      };
      let session: Session | undefined;
      let result: Result | undefined;
      const [asked, when] = [askedKey(signer.address, key), forgets];
      let earlier = localStorage.getItem(asked);
      try {
        session = await openSession(signer, d, show, (r) => (result = { ...r, key, at: Date.now() }), trace);
        session.onAsk((how) => {
          if (how === "through") earlier = null; // whoever sent this one had decided about that
          if (how === "asked") localStorage.setItem(asked, earlier ? "2" : "1");
          else if (earlier) localStorage.setItem(asked, earlier);
          else localStorage.removeItem(asked);
        });
        session.step(first);
        await work(session);
        close((s) => (s.hash ? [s] : settled([s], sendingStep(signer))));
        // "Sent" must not stand beside the old total without a word: with the new handles read, the balance says it is updating.
        // Nor what a round was before its last step, and /round without a number must not pick it from the list of those that wait.
        const behind = ["handles", ...(task?.round ? ["round", "pool", "older"] : [])];
        await Promise.race([queries.invalidateQueries({ predicate: (q) => behind.includes(q.queryKey[0] as string) }), new Promise((done) => setTimeout(done, 3_000))]);
        return true;
      } catch (error) {
        console.warn(`${key} failed`, error);
        errors.set(errorKey, explain(error, session?.known().open, session?.known().through));
        close((s) => (s.hash ? [s] : isDeclined(error) ? [{ ...s, state: "declined" }] : []));
        return false;
      } finally {
        if (result) results.set(errorKey, result);
        if (forgets !== when) for (const kept of [errors, results, trails]) kept.delete(errorKey); // disconnected while it ran
        task = null;
        holdRegularReads(false);
        changed();
        // Balances are decrypted again only when their handles change (see figures.ts).
        void queries.invalidateQueries({ predicate: (q) => !["figures", "received"].includes(q.queryKey[0] as string) });
      }
    },
    [signer, queries],
  );
}

export const useTask = () => useSyncExternalStore(subscribe, () => task);
export function useTaskError(key: string): string | undefined {
  const { signer } = useSigner();
  return useSyncExternalStore(subscribe, () => errors.get(`${signer?.address}:${key}`));
}
export function useResult(key: string): Result | undefined {
  const { signer } = useSigner();
  return useSyncExternalStore(subscribe, () => results.get(`${signer?.address}:${key}`));
}

export function useTrail(key: string): Trail | undefined {
  const { signer } = useSigner();
  return useSyncExternalStore(subscribe, () => trails.get(`${signer?.address}:${key}`));
}

/** The actions whose step has a place on the page now (parts.tsx, Progress), by how many places. */
const shown = new Map<string, number>();
export function shows(key: string) {
  const count = (by: number) => (shown.set(key, (shown.get(key) ?? 0) + by), changed());
  count(1);
  return () => count(-1);
}
/** The running action, while nothing on the page says what it is doing. */
export const useRunningElsewhere = () => useSyncExternalStore(subscribe, () => (task && !shown.get(task.key) ? task : null));
