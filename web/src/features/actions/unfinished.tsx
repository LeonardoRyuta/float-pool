// Money on its way out that this page has not seen arrive: a cash-out or public exit that stopped half way (the box with its
// button, and the line that leads there from other pages), and a transaction that was sent whose receipt was not read, which a
// reload must not make look as if nothing had been sent. Of that one only the hash is kept, never an amount.
import { formatDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { CHAIN_ID, shownDeployment } from "../../app/env";
import { paths } from "../../app/paths";
import { useTxBlock } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Asks } from "./asks";
import { readRecord, updateRecord, useRecord, type Unfinished as Kept } from "./member";
import { finishUnfinished } from "./money";
import { Progress } from "./parts";
import { usePress } from "./press";
import { Field, Quiet } from "../../ui";
import { doubt, settle, useRun, useTask, useTaskError, type Session } from "./session";

/** `last`: with this transaction in a block, nothing is left to send. */
export type Sent = { hash: Hash; what: "cashOut" | "publicExit" | "leave"; last: boolean };

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const keyOf = (me: Address) => `float.sent.${CHAIN_ID}.${me}`.toLowerCase();
export function keepSent(me: Address, sent: Sent | null) {
  if (sent) sessionStorage.setItem(keyOf(me), JSON.stringify(sent));
  else sessionStorage.removeItem(keyOf(me));
  listeners.forEach((f) => f());
}

/** The form whose transaction it is. */
const FORM = { cashOut: "cash-out", publicExit: "leave-public", leave: "leave" } as const;
/** Put away by its reader without a receipt: the form is back and says what may have gone through, until the receipt is read after all. */
const unseen = new Set<Hash>();
export function backFrom(me: Address, { hash, block }: { hash: Hash; block?: number }) {
  if (block !== undefined) return keepSent(me, null);
  unseen.add(hash);
  listeners.forEach((f) => f());
}

/** The session, with the hash of each transaction that takes money out kept from the moment it is sent until its receipt is read. */
export function tracked(s: Session, seen?: (hash: Hash | null) => void): Session {
  const watch = async <T,>(what: Sent["what"], last: boolean, send: () => Promise<T>) => {
    s.onSent((hash) => {
      keepSent(s.me, hash && { hash, what, last });
      seen?.(hash);
    });
    try {
      const done = await send();
      keepSent(s.me, null);
      return done;
    } finally {
      s.onSent(undefined);
    }
  };
  return {
    ...s,
    a: { ...s.a, leave: (units) => watch("leave", true, () => s.a.leave(units)), cashOutFinalize: (id) => watch("cashOut", true, () => s.a.cashOutFinalize(id)) },
    exit: { ...s.exit, finalize: (id) => watch("publicExit", false, () => s.exit.finalize(id)), redeem: () => watch("publicExit", true, () => s.exit.redeem()) },
  };
}

/** A transaction that was sent, once nothing runs any more, with what its receipt says when there is one by now. */
export function useUnread(d: Deployment | null, me: Address | undefined): (Sent & { block?: number; failed?: boolean }) | undefined {
  const raw = useSyncExternalStore(subscribe, () => (me ? sessionStorage.getItem(keyOf(me)) : null));
  const sent = useMemo(() => (raw ? (JSON.parse(raw) as Sent) : undefined), [raw]);
  const task = useTask();
  const receipt = useTxBlock(task ? undefined : sent?.hash);
  // A receipt that came late says what the run could not record: the cash-out is over, or its next step is there to be taken.
  useEffect(() => {
    if (!d || !me || !sent || !receipt) return;
    settle(me, FORM[sent.what], sent.hash);
    if (unseen.has(sent.hash)) keepSent(me, null);
    if (sent.what === "leave" || receipt.failed) return;
    if (sent.last) updateRecord(d.pool, me, () => ({ unfinished: undefined }));
    else keepSent(me, null);
  }, [d, me, sent, receipt]);
  return task || !sent || unseen.has(sent.hash) ? undefined : { ...sent, ...receipt };
}

/** Which exit the box below finished, by wallet: its result is filed under one name for both kinds. */
export const finished = new Map<Address, Kept["kind"]>();

/** What was asked for, and that it is not lost. Whether the last step was taken is on the chain: a send can go through and its answer be lost. */
const Says = ({ of }: { of: Kept }) => (
  <>
    Your {of.kind === "cashOut" ? "cash-out" : "exit in public"} may not be finished: you asked for{" "}
    {formatDollars(BigInt(of.dollarUnits))} U. The money is yours; this page has not seen the last step.
  </>
);

const asHash = (text: string) => (/^0x[0-9a-f]{64}$/i.test(text.trim()) ? (text.trim().toLowerCase() as Hash) : undefined);

/** A cash-out or public exit that stopped half way: closed tab, slow network, refused signature. */
export function Unfinished({ d, me }: { d: Deployment; me: Address }) {
  const run = useRun();
  const task = useTask();
  const { unfinished } = useRecord(d.pool, me);
  const ended = useTaskError("unfinished");
  const [other, setOther] = useState("");
  const press = usePress(unfinished && !task ? unfinished.kind : null, () => {
    finished.set(me, unfinished!.kind);
    void run("unfinished", "Picking it up", async (s) => {
      let hash: Hash | undefined;
      const moved = await finishUnfinished(tracked(s, (sent) => (hash = sent ?? undefined)), false, asHash(other)).finally(() => {
        // Nothing is left of it, finished or refused by the chain: how it ended is known.
        if (!readRecord(d.pool, me).unfinished) settle(me, FORM[unfinished!.kind]);
      });
      s.result({ units: moved === null ? undefined : String(moved), hash });
    });
  });
  const putAside = () => {
    doubt(me, FORM[unfinished!.kind]); // the form asks twice
    updateRecord(d.pool, me, () => ({ unfinished: undefined }));
  };
  if (!unfinished && !task && ended) return <Progress of="unfinished" />; // the chain refused it, or it moved nothing
  if (!unfinished || (task && task.key !== "unfinished")) return null;
  return (
    <div className="unfinished" data-testid="unfinished">
      <p><Says of={unfinished} /></p>
      <Asks tx={unfinished.kind === "cashOut" ? 1 : 2} upTo={unfinished.kind !== "cashOut"} />
      {unfinished.notFound && !task && <Field id="other-hash" label="Its hash in your wallet, if you changed it there" value={other} onChange={setOther} />}
      <button {...press} className="button" data-testid="finish-exit" disabled={!!task || (other.trim() !== "" && !asHash(other))}>
        Finish it
      </button>
      <Progress of="unfinished" />
      {unfinished.notFound && !task && <p>Once you stop looking, this page cannot finish it. <Quiet data-testid="put-aside" onClick={putAside}>Stop looking for it, and show the form</Quiet></p>}
    </div>
  );
}

/** For the frame of a page that has not the box. */
export function UnfinishedReminder() {
  const { signer } = useSigner();
  const task = useTask();
  useUnread(shownDeployment(), signer?.address); // a cash-out whose receipt came late is not unfinished
  const { unfinished } = useRecord(shownDeployment()?.pool, signer?.address);
  if (!unfinished || task) return null; // while something runs, its own step is said
  return <p className="frame-line" data-testid="unfinished-reminder"><Says of={unfinished} /> <Link to={paths.cashOut}>Finish it</Link></p>;
}
