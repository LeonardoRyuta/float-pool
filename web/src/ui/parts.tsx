// Everything a page is drawn with, apart from its frame (Page.tsx). Shape here, colours and sizes in skin/.
import { formatDollars, txUrl, type Hash } from "@float/core";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { cameFrom } from "../app/card";
import { LOCAL } from "../app/env";
import { txPath } from "../app/paths";
import { short } from "../components/Who";
import { SealShape } from "../skin/marks";
import "./ui.css";

/** The one line a page is about. */
export const Sentence = ({ children }: { children: ReactNode }) => <h1 className="ui-sentence">{children}</h1>;

/** An amount that can be read. `mine`: only its owner reads it here. `public`: anyone can. `unit`: with its "U". */
export function Money({ units, size, mine, public: open, unit }: { units: bigint; size: "figure" | "total" | "row"; mine?: boolean; public?: boolean; unit?: boolean }) {
  return <b className={`ui-money ui-${size} ${mine ? "ui-mine" : ""} ${open ? "ui-public" : ""}`} data-money={open ? "public" : mine ? "mine" : "shown"}>{formatDollars(units)}{unit && <small className="ui-unit">U</small>}</b>;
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
/** `aside`: stands left of the value, such as the handle beside "sealed". */
export function Row({ label, note, aside, value, onOpen }: { label: ReactNode; note?: ReactNode; aside?: ReactNode; value: ReactNode; onOpen?(): void }) {
  return (
    <li>
      <span className="ui-label">
        {onOpen ? <button type="button" className="quiet" onClick={onOpen}>{label}</button> : <span>{label}</span>}
        {note && <span className="ui-note">{note}</span>}
      </span>
      {aside && <span className="ui-aside">{aside}</span>}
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

type Step = { text: string; value?: ReactNode; state?: "done" | "declined" | "failed" };
/**
 * Only steps that the action has reported, each with what it left behind (a hash, a block) or how it ended. `next`: steps
 * that the code always takes after these. They are not done, and are not called so.
 */
export function Steps({ reported, next = [], now, seconds }: { reported: (string | Step)[]; next?: string[]; now?: ReactNode; seconds?: number }) {
  return (
    <ol className="ui-steps">
      {reported.map((step, i) => {
        const { text, value, state = "done" }: Step = typeof step === "string" ? { text: step } : step;
        return (
          <li key={i} className={state === "done" ? "ui-reported" : `ui-${state}`} data-testid="step" data-state={state}>
            <span>{text}</span>
            <span className="ui-value">{state === "done" ? value ?? state : <>{state}{value && <> {value}</>}</>}</span>
          </li>
        );
      })}
      {now && <li data-testid="pending-state" role="status" aria-current="step"><span>{now}{seconds !== undefined && `, ${seconds} s`}</span></li>}
      {next.map((step) => <li key={step} className="ui-next"><span>{step}</span></li>)}
    </ol>
  );
}

export const Block = ({ n }: { n: number }) => <code>block {n.toLocaleString("en-US")}</code>;
/** Leads to our own page about the transaction. */
export const TxHash = ({ hash }: { hash: Hash }) => <Link to={txPath(hash)} state={cameFrom} title={hash}><code>{short(hash)}</code></Link>;

/** The name of a sealed amount on the chain. Nothing for one that is not there or stands for zero. `label`: says what it is. */
export function Handle({ value, label }: { value?: Hash; label?: boolean }) {
  if (!value || /^0x0*$/.test(value)) return null;
  return <code className="handle" title={value} data-testid="handle">{label && "ciphertext handle "}{value.slice(0, 14)}…</code>;
}

/** A transaction: ours to read, and BscScan's page of it. Nothing without a hash; the block only when a receipt gave it. */
export function TxLine({ hash, label = "Transaction", block, linkTestId }: { hash?: Hash; label?: string; block?: number; linkTestId?: string }) {
  if (!hash) return null;
  return (
    <p className="tx-line" data-testid="tx-line">
      <span>{label}</span> <TxHash hash={hash} /> {block !== undefined && <Block n={block} />}{" "}
      {!LOCAL && <a href={txUrl(hash)} target="_blank" rel="noreferrer" data-testid={linkTestId}>View on BscScan</a>}
    </p>
  );
}

/** What the chain said to a question. A read without an answer is never "no". */
export function Answer({ said, large }: { said: "yes" | "no" | "on the list" | "no answer" | "not read yet" | "…"; large?: boolean }) {
  return <b className={`ui-answer ${large ? "ui-answer-large" : ""} ${said === "yes" || said === "no" ? "" : "ui-answer-soft"}`} data-testid="who-answer">{said}</b>;
}

export const Note = ({ tone, children }: { tone: "plain" | "warn" | "wrong"; children: ReactNode }) => <p className={`ui-${tone}`} role={tone === "wrong" ? "alert" : undefined}>{children}</p>;

/** More of it: on another page with `to`, folded away without. */
export function More({ title, to, children }: { title: ReactNode; to?: string; children?: ReactNode }) {
  if (to) return <p><Link to={to}>{title}</Link></p>;
  return <details className="fold"><summary>{title}</summary><div className="fold-body">{children}</div></details>;
}
