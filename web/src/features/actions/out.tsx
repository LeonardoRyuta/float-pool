// What /cash-out and /take-out show besides their forms: one thing at a time.
import { type Address, type Deployment, type Hash } from "@float/core";
import { useEffect, useState, type ReactNode } from "react";
import { useTxBlock } from "../../app/queries";
import { Money, Quiet, Row, Rows, Sentence, TxHash, TxLine } from "../../ui";
import type { Unfinished } from "./member";
import { NotSeen, Progress } from "./parts";
import { failedInBlock, useTaskError, useTrail, type Result, type Trail } from "./session";
import { backFrom, useUnread } from "./unfinished";

export const Said = ({ children }: { children: ReactNode }) => <div className="task-said"><Sentence>{children}</Sentence></div>;

/** A result or a failed run that its reader has put away, for as long as the page is loaded. */
const putAway = new WeakSet<Result | Trail>();
export function usePutAway() {
  const [, redraw] = useState(0);
  return { away: (it: Result | Trail) => putAway.has(it), back: (it: Result | Trail) => (putAway.add(it), redraw((n) => n + 1)) };
}

export const Back = ({ back }: { back(): void }) => <p className="buttons"><Quiet data-testid="back-to-form" onClick={back}>Back to the form</Quiet></p>;

/** The steps of the run that is on, and how long ago its newest transaction was sent. */
export function Running({ of }: { of: string }) {
  const sentAt = useTrail(of)?.sentAt;
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const tick = setInterval(() => setClock(Date.now()), 1_000);
    return () => clearInterval(tick);
  }, []);
  return (
    <>
      <div className="ui-wide"><Progress of={of} /></div>
      {sentAt && <p data-testid="since-sent">{Math.max(0, Math.floor((clock - sentAt) / 1_000))} s since it was sent</p>}
    </>
  );
}

const WORDS = {
  cashOut: { waiting: "A cash-out was not seen in a block so far.", failed: "The cash-out failed.", done: "Your cash-out is in a block", of: "cash-out" },
  publicExit: { waiting: "A step of your exit was not seen in a block so far.", failed: "A step of your exit failed.", done: "A step of your exit is in a block", of: "leave-public" },
  leave: { waiting: "A request to leave was not seen in a block so far.", failed: "The request to leave failed.", done: "Your request to leave is in a block", of: "leave" },
};

/** Sent, and no receipt while the run waited for one: before a reload or after it. A success that came late has its own words. */
export function Unread({ me, unread }: { me: Address; unread: NonNullable<ReturnType<typeof useUnread>> }) {
  const { block, failed, what, hash } = unread;
  const words = WORDS[what];
  // The steps, where the run that sent it is still here to tell them.
  const own = useTrail(words.of);
  const picked = useTrail("unfinished");
  const of = own?.steps.some((s) => s.hash === hash) ? words.of : picked?.steps.some((s) => s.hash === hash) ? "unfinished" : undefined;
  return (
    <>
      <Said>{block === undefined ? words.waiting : failed ? words.failed : words.done}</Said>
      {block !== undefined && !failed && <p className="ui-warn">It is in block {block.toLocaleString("en-US")}. Its amount was not read.</p>}
      {of ? <div className="ui-wide"><Progress of={of} /></div> : (
        <>
          {failed && block !== undefined && <p className="ui-warn">{failedInBlock(block)}</p>}
          <TxLine hash={hash} block={block} />
        </>
      )}
      {block === undefined && <NotSeen />}
      <Back back={() => backFrom(me, unread)} />
    </>
  );
}

const NOTHING = "Nothing moved.";
export const movedNothing = (error?: string) => !!error?.startsWith(NOTHING);
/** It went through and moved zero. */
export function MovedNothing({ of, back }: { of: string; back(): void }) {
  const why = useTaskError(of);
  const hash = useTrail(of)?.steps.filter((s) => s.hash).at(-1)?.hash;
  return (
    <>
      <Said>{NOTHING}</Said>
      <p role="alert" data-testid="action-error">{why?.replace(NOTHING, "").trim()}</p>
      <Line hash={hash} />
      <Back back={back} />
    </>
  );
}

/** A transaction with its block, once the receipt is read. */
export const Line = ({ hash }: { hash?: Hash }) => <TxLine hash={hash} block={useTxBlock(hash)?.block} />;

/** An amount anyone can read. The unit stands beside it, so that the figure alone is what is read and searched. */
export const Open = ({ units }: { units: bigint }) => <span className="out-figure"><Money units={units} size="figure" public /> <small className="ui-unit">U</small></span>;
export const PublicRow = ({ units, hash }: { units: bigint; hash?: Hash }) => (
  <Row label="public" note={hash ? <>Anyone can read it in <TxHash hash={hash} /></> : "Anyone can read it."} value={<Open units={units} />} />
);

/** "Finish it" found the last step already taken, by a send whose answer never came. */
export const AlreadyDone = ({ what, back }: { what?: Unfinished["kind"]; back(): void }) => (
  <>
    <Said>That {what === "publicExit" ? "exit" : "cash-out"} had already gone through.</Said>
    <p className="task-lead" data-testid="already-done">Nothing was sent now.</p>
    <Back back={back} />
  </>
);

/** A public exit that is through: what anyone can read now. */
export function LeftInPublic({ result, back }: { result: Result; back(): void }) {
  return (
    <>
      <Said>You left in public.</Said>
      <div className="ui-wide split" data-testid="left-in-public"><Rows><PublicRow units={BigInt(result.units!)} hash={result.hash} /></Rows></div>
      <Line hash={result.hash} />
      <Back back={back} />
    </>
  );
}

export type Me = { d: Deployment; me: Address };
