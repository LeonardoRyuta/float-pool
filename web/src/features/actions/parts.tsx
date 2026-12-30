import { useEffect, type ReactNode } from "react";
import { Pending } from "../../components/Pending";
import { useTxBlock } from "../../app/queries";
import { Block, Steps, TxHash, TxLine } from "../../ui/parts";
import { parseDollars } from "./money";
import { shows, useTask, useTaskError, useTrail, type Trail, type TrailStep } from "./session";
import "./actions.css";

const LEFT = (s: TrailStep) => (s.hash || s.block !== undefined) && <>{s.hash && <TxHash hash={s.hash} />} {s.block !== undefined && <Block n={s.block} />}</>;
/** For the list of a page: what a run has done so far, with the hash and the block of each step that has one. */
export const stepsOf = (trail?: Trail) =>
  (trail?.steps ?? []).flatMap((s) => (s.state === "now" ? [] : [{ text: s.text, state: s.state, value: LEFT(s) || undefined }]));

/** The steps of a running action, or how far the last one came and why it stopped. Sits next to the button that started it. */
export function Progress({ of }: { of: string }) {
  useEffect(() => shows(of), [of]);
  const task = useTask();
  const error = useTaskError(of);
  const trail = useTrail(of);
  // Finishing a round takes a step for each member, and its button may be in the strip that stays at the top: there only the current one.
  const steps = of.startsWith("round-") ? [] : stepsOf(trail);
  if (task?.key === of) {
    const now = task.phase ? `${task.phase}. ${task.step}` : task.step;
    if (!steps.length) return <p className="progress"><Pending step={now} usual={task.usual} /></p>;
    return <div className="progress"><Steps reported={steps} now={<>{now}{task.usual && <small> (usually {task.usual})</small>}</>} /></div>;
  }
  return error ? <Stopped steps={steps} trail={trail} error={error} /> : null;
}

function Stopped({ steps, trail, error }: { steps: ReturnType<typeof stepsOf>; trail?: Trail; error: string }) {
  const last = trail?.steps.at(-1);
  const waits = last?.state === "now" ? last : undefined; // sent, and no receipt came
  const sent = trail?.steps.filter((s) => s.hash).at(-1);
  const late = useTxBlock(waits?.hash);
  if (late !== undefined && steps.length) steps = [...steps, { text: "In a block", state: "done", value: <Block n={late} /> }];
  // What was declined has no transaction to look at; the steps before it keep theirs in the list.
  const line = last?.state !== "declined" && (steps.length > 0 || waits || last?.state === "failed") && sent;
  return (
    <div className="progress">
      {steps.length > 0 && (sent || last?.state === "declined") && <Steps reported={steps} now={late === undefined ? waits?.text : undefined} />}
      <p className="warn" role="alert" data-testid="action-error">{error}</p>
      {line && <TxLine hash={sent.hash} block={waits ? late : trail!.steps.filter((s) => s.block !== undefined).at(-1)?.block} />}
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
        <small className="amount-hint" role="alert" data-testid="amount-hint">Type an amount above zero, such as 25 or 25.50: digits only, at most two decimals, no commas.</small>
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
