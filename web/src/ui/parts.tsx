// Everything a page is drawn with, apart from its frame (Page.tsx). Shape here, colours and sizes in skin/.
import { formatDollars } from "@float/core";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { SealShape } from "../skin/marks";
import "./ui.css";

/** The one line a page is about. */
export const Sentence = ({ children }: { children: ReactNode }) => <h1 className="ui-sentence">{children}</h1>;

/** An amount that can be read. `mine`: only its owner reads it here. `public`: anyone can. */
export function Money({ units, size, mine, public: open }: { units: bigint; size: "figure" | "total" | "row"; mine?: boolean; public?: boolean }) {
  return <b className={`ui-money ui-${size} ${mine ? "ui-mine" : ""} ${open ? "ui-public" : ""}`} data-money={open ? "public" : mine ? "mine" : "shown"}>{formatDollars(units)}</b>;
}

/** An amount that cannot. The word is text, so that it is read out and can be searched. */
export function Sealed({ size, state = "sealed" }: { size: "figure" | "row"; state?: "sealed" | "decrypting" }) {
  return (
    <span className={`seal seal-${state} ${size === "figure" ? "seal-large" : "seal-row"}`} data-testid="sealed-amount" data-state={state}>
      <span className="seal-face"><SealShape /> {state}</span>
    </span>
  );
}

export const Rows = ({ children }: { children: ReactNode }) => <ul className="ui-rows">{children}</ul>;
export function Row({ label, note, value, onOpen }: { label: ReactNode; note?: ReactNode; value: ReactNode; onOpen?(): void }) {
  return (
    <li>
      <span className="ui-label">
        {onOpen ? <button type="button" className="quiet" onClick={onOpen}>{label}</button> : <span>{label}</span>}
        {note && <span className="ui-note">{note}</span>}
      </span>
      {value}
    </li>
  );
}

/** `id` is its test id as well. */
export function Field(p: { id: string; label: ReactNode; value: string; onChange(value: string): void; hint?: ReactNode; error?: ReactNode; big?: boolean }) {
  const says = p.error || p.hint ? `${p.id}-says` : undefined;
  return (
    <label className={`field ui-field ${p.big ? "ui-field-big" : ""}`}>
      <span>{p.label}</span>
      <input id={p.id} data-testid={p.id} value={p.value} autoComplete="off" spellCheck={false} aria-invalid={!!p.error} aria-describedby={says} onChange={(e) => p.onChange(e.target.value)} />
      {says && <small id={says} className={p.error ? "ui-error" : ""} role={p.error ? "alert" : undefined}>{p.error || p.hint}</small>}
    </label>
  );
}

type Press = ButtonHTMLAttributes<HTMLButtonElement>;
/** `main`: the one thing to do on the page. At most one. */
export const Button = ({ main, className = "", ...rest }: Press & { main?: boolean }) => <button type="button" {...rest} className={`button ${main ? "" : "secondary"} ${className}`} />;
export const Quiet = ({ className = "", ...rest }: Press) => <button type="button" {...rest} className={`quiet ${className}`} />;

/** Only steps that the action has reported: none is listed because it usually comes. */
export function Steps({ reported, now, seconds }: { reported: string[]; now?: string; seconds?: number }) {
  return (
    <ol className="ui-steps">
      {reported.map((step, i) => <li key={i} className="ui-reported">{step}</li>)}
      {now && <li data-testid="pending-state" role="status" aria-current="step">{now}{seconds !== undefined && `, ${seconds} s`}</li>}
    </ol>
  );
}

/** What the chain said to a question. A read without an answer is never "no". */
export function Answer({ said, large }: { said: "yes" | "no" | "on the list" | "no answer" | "not read yet" | "…"; large?: boolean }) {
  return <b className={`${large ? "ui-answer-large" : ""} ${said === "yes" || said === "no" ? "" : "ui-answer-soft"}`} data-testid="who-answer">{said}</b>;
}

export const Note = ({ tone, children }: { tone: "plain" | "warn" | "wrong"; children: ReactNode }) => <p className={`ui-${tone}`} role={tone === "wrong" ? "alert" : undefined}>{children}</p>;

/** More of it: on another page with `to`, folded away without. */
export function More({ title, to, children }: { title: ReactNode; to?: string; children?: ReactNode }) {
  if (to) return <p><Link to={to}>{title}</Link></p>;
  return <details className="fold"><summary>{title}</summary><div className="fold-body">{children}</div></details>;
}
