// One recorded step: what was public, what stayed hidden, whether the chain agrees, and the explorer card.
import { addressUrl, explainTx, verifyRun, type EvidenceStep, type StepResult } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LOCAL, pc } from "../../app/env";
import { Pending } from "../../components/Pending";
import { NoAnswer } from "../../components/Reading";
import { SealedAmount } from "../../components/SealedAmount";
import { entry, FIXTURE_LABEL, labelsOf, plainWords, STEP_TITLES, walletOf, type Replay } from "./data";

/** The same check as `pnpm verify:run`, one step at a time so ticks appear as receipts arrive. */
export const stepQuery = ({ run, fixture }: Replay, step: EvidenceStep) => ({
  queryKey: ["replay-step", fixture, run.name, run.startedAt, step.n],
  queryFn: async (): Promise<StepResult> => (await verifyRun(pc, { ...run, steps: [step] })).steps[0]!,
  staleTime: Infinity,
});

function Mark({ step, result, failed, fixture }: { step: EvidenceStep; result?: StepResult; failed: boolean; fixture: boolean }) {
  const source = fixture ? "test stub (fixture)" : "chain";
  if (!step.tx) return <p className="mark mark-off">Off chain: there is no transaction to check.</p>;
  if (failed) return <p className="mark mark-skip" data-testid="replay-not-rechecked">Not re-checked: the chain could not be read.</p>;
  if (!result) return <Pending step="Fetching the receipt" />;
  if (result.result === "pass")
    return <p className="mark mark-pass" data-testid="replay-tick"><b aria-hidden="true">✓</b> The {source} agrees: {result.detail}.</p>;
  if (result.result === "fail")
    return <p className="mark mark-fail" data-testid="replay-failed"><b aria-hidden="true">✗</b> The {source} contradicts this file: {result.detail}.</p>;
  return <p className="mark mark-skip" data-testid="replay-not-rechecked">Not re-checked: {result.detail}.</p>;
}

function Card({ replay, step }: { replay: Replay; step: EvidenceStep }) {
  const { run, fixture } = replay;
  const card = useQuery({
    queryKey: ["replay-card", fixture, run.name, step.tx],
    queryFn: () => explainTx(pc, run.deployment, step.tx!, labelsOf(run)),
  });
  if (card.isError) return <p><NoAnswer who="The RPC" /> Close the card and open it again.</p>;
  if (card.data === undefined) return <Pending step="Reading the receipt from the chain" />;
  if (card.data === null) return <p>This node no longer serves a receipt for that transaction.</p>;
  const rows = card.data.rows.filter((r) => r.role !== "internal").sort((a, b) => Number(b.role === "venus") - Number(a.role === "venus"));
  const internal = card.data.rows.filter((r) => r.role === "internal");
  return (
    <div className="replay-card" data-testid="explorer-card">
      <h4>{card.data.title}</h4>
      <ul className="rows">
        {rows.map((row, i) => {
          const clear = row.amount.kind === "clear" ? row.amount.text : null;
          const venus = row.role === "venus" && clear;
          return (
            <li key={i} className={venus ? "row row-venus" : "row"} data-testid={venus ? "explorer-venus-row" : undefined}>
              {venus && <p className="venus-line">Venus: {clear} {row.to === "Venus" ? "supplied" : "withdrawn"}</p>}
              <span>{row.from} <span aria-label="to">→</span> {row.to}</span>
              {!venus && (clear ? <SealedAmount state="open" text={clear} /> : <SealedAmount />)}
            </li>
          );
        })}
      </ul>
      {internal.length > 0 && (
        <details data-testid="explorer-internal">
          <summary>{internal.length} internal {internal.length === 1 ? "move" : "moves"}</summary>
          <ul className="rows rows-internal">
            {internal.map((row, i) => (
              <li key={i} className="row">
                <span>{row.from} → {row.to}</span>
                {row.amount.kind === "clear" ? <SealedAmount state="open" text={row.amount.text} /> : <SealedAmount />}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="card-foot">
        {fixture ? `${FIXTURE_LABEL}: this receipt was supplied by the test harness.` : "Built from the real transaction's receipt."}{" "}
        Block {card.data.block}.
      </p>
      {!fixture && !LOCAL && (
        <a data-testid="explorer-open-bscscan" href={card.data.url} target="_blank" rel="noreferrer">Open on BscScan</a>
      )}
    </div>
  );
}

export function Step({ replay, step, disclosed }: { replay: Replay; step: EvidenceStep; disclosed: boolean }) {
  const { run, fixture } = replay;
  const check = useQuery({ ...stepQuery(replay, step), enabled: !!step.tx });
  const [open, setOpen] = useState(step.kind === "settle");
  const wallet = walletOf(run, step.actor);
  const published = Object.entries(step.public);
  const ours = Object.entries(step.disclosedByUs ?? {});
  return (
    <li className="replay-step" data-testid="replay-step" data-kind={step.kind}>
      <div className="step-head">
        <span className="num">{step.n}</span>
        <h3>{STEP_TITLES[step.kind] ?? step.kind}</h3>
        <span className="who">
          <strong>{step.actor}</strong>
          {wallet && (fixture || LOCAL
            ? <code>{wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}</code>
            : <a href={addressUrl(wallet.address)} target="_blank" rel="noreferrer"><code>{wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}</code></a>)}
          {wallet?.team && <span className="tag">{wallet.team}</span>}
        </span>
        {step.round !== undefined && <span className="tag">round {step.round}</span>}
      </div>
      <div className="step-columns">
        <div>
          <h4>Public</h4>
          {published.length === 0 && <p className="empty">{step.tx ? "The address and that it happened." : "Nothing on chain."}</p>}
          {published.map(([k, v]) => <p key={k}>{entry(k, v)}</p>)}
        </div>
        <div>
          <h4>Hidden</h4>
          {step.hidden.length === 0 && <p className="empty">Nothing.</p>}
          {step.hidden.map((h) => <p key={h} className="hidden-item"><span>{h}</span> <SealedAmount /></p>)}
          {disclosed && ours.map(([k, v]) => (
            <p key={k} className="ours-amount">
              {entry(k, v)} <span className="disclosed" data-testid="disclosed-label">amounts we chose (not readable on chain)</span>
            </p>
          ))}
        </div>
      </div>
      {step.note && <p className="step-note">{plainWords(step.note)}</p>}
      {step.expectStatus === "reverted" && <p className="step-note">Recorded as a reverted transaction: nothing changed.</p>}
      <Mark step={step} result={check.data} failed={check.isError} fixture={fixture} />
      {step.tx && (
        <>
          <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide the explorer card" : "What the explorer shows"}
          </button>
          {open && <Card replay={replay} step={step} />}
        </>
      )}
    </li>
  );
}
