import { useEffect, type ReactNode } from "react";
import { Pending } from "../../components/Pending";
import { useTxBlock } from "../../app/queries";
import { Block, Steps, TxHash, TxLine } from "../../ui/parts";
import { parseDollars } from "./money";
import { failedInBlock, saysMaybe, shows, useSentBefore, useTask, useTaskError, useTrail, type Trail, type TrailStep } from "./session";
import "./actions.css";

const LEFT = (s: TrailStep) => (s.hash || s.block !== undefined) && <>{s.hash && <TxHash hash={s.hash} />} {s.block !== undefined && <Block n={s.block} />}</>;
/** For the list of a page: what a run has done so far, with the block of each step that has one, and each hash once: at the last step about it. */
export const stepsOf = (trail?: Trail) =>
  (trail?.steps ?? []).flatMap((s, i, all) => {
    if (s.state === "now") return [];
    const again = s.hash && all.slice(i + 1).some((later) => later.state !== "now" && later.hash === s.hash);
    return [{ text: s.text, state: s.state, value: LEFT(again ? { ...s, hash: undefined } : s) || undefined }];
  });

/** The steps of a running action, or how far the last one came and why it stopped. Sits next to the button that started it. */
export function Progress({ of }: { of: string }) {
  useEffect(() => shows(of), [of]);
  const task = useTask();
  const error = useTaskError(of);
  const trail = useTrail(of);
  // Finishing a round takes a step for each member, and its button may be in the strip that stays at the top: there only the current one.
  const listed = !of.startsWith("round-");
  const steps = listed ? stepsOf(trail) : [];
  if (task?.key === of) {
    const now = task.phase ? `${task.phase}. ${task.step}` : task.step;
    if (!steps.length) return <p className="progress"><Pending step={now} usual={task.usual} /></p>;
    return <div className="progress"><Steps reported={steps} now={<>{now}{task.usual && <small> (usually {task.usual})</small>}</>} /></div>;
  }
  return error ? <Stopped listed={listed} trail={trail} error={error} /> : null;
}

/** Beside a form: an earlier press on it was handed over, and the page was loaded again, or left, before it heard what became of it. */
export function SentBefore({ of, armed }: { of: [string, string?]; armed?: boolean }) {
  const sent = [useSentBefore(of[0]), useSentBefore(of[1] ?? of[0])];
  const said = [useTaskError(of[0]), useTaskError(of[1] ?? of[0])]; // the steps below have the same to say
  if (!armed && !sent.some((it, i) => it && !saysMaybe(said[i]))) return null;
  return (
    <p className="warn" role="alert" data-testid="sent-before">
      A transaction sent from this form earlier may have gone through: this page has not seen it in a block. If it did, this is a second one. {armed ? "Press once more to go ahead." : "Look at your balance first."}
    </p>
  );
}

/** While a hash has no receipt. */
export const NotSeen = () => <p data-testid="not-seen">If you changed it in your wallet, it may be in a block under another hash. Look at your balance before you send it again.</p>;

function Stopped({ listed, trail, error }: { listed: boolean; trail?: Trail; error: string }) {
  const last = trail?.steps.at(-1);
  const waits = last?.state === "now" ? last : undefined; // sent, and no receipt came in time
  const late = useTxBlock(waits?.hash);
  // The receipt that came after all says how it ended, in the words of one that came in time.
  const all: TrailStep[] = (trail?.steps ?? []).flatMap((s) =>
    s !== waits || !late ? [s] : [{ text: "In a block", state: late.failed ? "failed" : "done", block: late.block, ...(late.failed && { hash: s.hash }) }]);
  const steps = listed ? stepsOf({ steps: all }) : [];
  const sent = all.filter((s) => s.hash).at(-1);
  const block = all.filter((s) => s.block !== undefined).at(-1)?.block;
  // What was declined has no transaction to look at; the steps before it keep theirs in the list.
  const line = last?.state !== "declined" && (steps.length > 0 || waits || last?.state === "failed") && sent;
  return (
    <div className="progress">
      {steps.length > 0 && (sent || last?.state === "declined") && <Steps reported={steps} now={late ? undefined : waits?.text} />}
      {/* Once the receipt is read, "may have gone through" is not the state of things any more: the steps say in which block it is. */}
      {late && !late.failed
        ? <p className="warn" role="alert" data-testid="stopped-waiting">This page had stopped waiting for it, and sent nothing after it.</p>
        : <p className="warn" role="alert" data-testid="action-error">{late ? failedInBlock(late.block) : error}</p>}
      {line && <TxLine hash={sent.hash} block={waits && !late ? undefined : block} />}
    </div>
  );
}

export function AmountField(p: { id: string; label: string; value: string; onChange(v: string): void; placeholder?: string; describedBy?: string }) {
  return (
    <label className="field">
      <span>{p.label}</span>
      <span className="amount-input">
        <input
          data-testid={p.id} inputMode="decimal" autoComplete="off" value={p.value} placeholder={p.placeholder ?? "0.00"}
          onChange={(e) => p.onChange(e.target.value)} aria-describedby={p.describedBy}
        />
        <span aria-hidden="true">U</span>
      </span>
      {p.value.trim() !== "" && !parseDollars(p.value) && (
        <small className="amount-hint" role="alert" data-testid="amount-hint">
          {/^\s*\d{10,}(\.\d{1,2})?\s*$/.test(p.value) ? "This field takes at most nine digits before the point." : "Type an amount above zero, such as 25 or 25.50: digits only, at most two decimals, no commas."}
        </small>
      )}
    </label>
  );
}

export function Move({ title, children, onSubmit }: { title: string; children: ReactNode; onSubmit?(): void }) {
  return (
    <form className="move" onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
      <h3>{title}</h3>
      {children}
    </form>
  );
}
