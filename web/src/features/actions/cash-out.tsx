// Private dollars become public ones: what that shows is said before the press.
import { formatDollars, type Address, type Deployment } from "@float/core";
import { useState } from "react";
import { Asks, AsksToShow } from "./asks";
import { askForFigures, useFigures } from "./figures";
import { useRecord } from "./member";
import { cashOut, fit, parseDollars } from "./money";
import { AmountField, Move, Progress } from "./parts";
import { RevealWarning, useRevealRisk } from "./reveal";
import { useResult, useRun, useTask } from "./session";

export function CashOut({ d, me, balance }: { d: Deployment; me: Address; balance?: bigint }) {
  const run = useRun();
  const busy = !!useTask();
  const [text, setText] = useState("");
  const [armed, setArmed] = useState<bigint | null>(null);
  const result = useResult("cash-out");
  const [read, setRead] = useState<number | null>(null); // a new amount puts the last result away
  const done = result?.units && result.at !== read ? formatDollars(BigInt(result.units)) : null;
  const typed = parseDollars(text);
  const units = typed && fit(typed, balance);
  const risks = useRevealRisk(units, "private");
  const { wanted } = useFigures();
  const tooMuch = units && balance !== undefined && units > balance && `You have ${formatDollars(balance)} private dollars. Nothing was sent.`;
  const flagged = !!risks?.length && !tooMuch;
  const earlier = !!useRecord(d.pool, me).unfinished && !busy; // its button is above the forms
  const change = (value: string) => {
    setText(value);
    setArmed(null);
    if (value) setRead(result?.at ?? null);
  };

  return (
    <Move
      title="Cash out"
      onSubmit={async () => {
        if (!units || tooMuch || !risks) return;
        if (flagged && armed !== units) return setArmed(units);
        const arrived = await run("cash-out", "Checking your private dollars", async (s) => {
          const moved = await cashOut(s, units);
          s.result({ units: moved === null ? undefined : String(moved) });
        });
        if (arrived) change("");
      }}
    >
      <AmountField id="cash-out-amount" label="Amount" value={text} onChange={change} describedBy="cash-out-says" />
      {!wanted && (
        <>
          <p className="hint">What a cash-out gives away can only be checked against your own balance.</p>
          <AsksToShow />
          <button type="button" className="button" onClick={() => askForFigures(me)}>Show my balance</button>
        </>
      )}
      {tooMuch && <p className="warn" role="alert" data-testid="cash-out-refused">{tooMuch}</p>}
      {units && !tooMuch && (
        <p id="cash-out-says" className="warn" data-testid="cash-out-warning">Anyone will see {formatDollars(units)} U arrive at your address.</p>
      )}
      {flagged && <RevealWarning risks={risks} onUse={(part) => change(formatDollars(part))} />}
      {wanted && <Asks tx={2} opens={["dollars"]} />}
      <p className="buttons">
        <button className="button secondary" data-testid="cash-out-confirm" disabled={!units || !!tooMuch || !risks || busy || earlier}>
          {units && !risks ? "Reading your balance…" : armed ? "Yes, show it and cash out" : flagged ? "Cash out anyway" : "Cash out"}
        </button>
      </p>
      {earlier && <p className="hint" data-testid="finish-first">Finish the earlier one first: its button is at the top of this box.</p>}
      {armed && <p className="warn">Press once more to go ahead. This cannot be undone.</p>}
      <Progress of="cash-out" />
      {done && <p className="done" data-testid="cashed-out">{done} U arrived at your address, in public.</p>}
      <p className="hint">Private dollars become public dollars in your wallet. Everything you take out is public, and it adds up.</p>
    </Move>
  );
}
