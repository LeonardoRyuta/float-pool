import { useEffect, type ReactNode } from "react";
import { Pending } from "../../components/Pending";
import { parseDollars } from "./money";
import { shows, useTask, useTaskError } from "./session";
import "./actions.css";

/** The step a running action is at, or why the last one stopped. Sits next to the button that started it. */
export function Progress({ of }: { of: string }) {
  useEffect(() => shows(of), [of]);
  const task = useTask();
  const error = useTaskError(of);
  if (task?.key === of)
    return <p className="progress"><Pending step={task.phase ? `${task.phase}. ${task.step}` : task.step} usual={task.usual} /></p>;
  return error ? <p className="warn" role="alert" data-testid="action-error">{error}</p> : null;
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
