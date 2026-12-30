// What a member can do on /app: add to the pool, pay, leave, cash out, one form at a time. Paying, leaving and cashing out
// appear once there is a balance to do it with. Each form has a page of its own as well (pages/).
import type { Address } from "@float/core";
import { useState, type ReactNode } from "react";
import "./actions.css";
import { PutMoneyIn } from "./add";
import { CashOut } from "./cash-out";
import { askForFigures } from "./figures";
import { useForms } from "./forms";
import { Pay } from "./pay";
import { Leave } from "./take-out";
import { Unfinished } from "./unfinished";

export function ActionsPanel() {
  const [picked, setPicked] = useState<{ me: Address; tab: string } | null>(null);
  const all = useForms();
  if (!all) return null;
  const { d, me, signer, hasPool, start, worth, balance, waiting } = all;
  const forms: { id: string; label: string; form: ReactNode; onPick?(): void }[] = [
    { id: "tab-add", label: all.needsDollars ? "Get test dollars" : "Add to the pool", form: <PutMoneyIn forms={all} /> },
    ...(hasPool ? [
      { id: "tab-pay", label: "Pay someone", form: <Pay d={d} me={me} worth={worth} start={start} /> },
      { id: "tab-leave", label: "Leave the pool", form: <Leave worth={worth} waiting={waiting} /> },
    ] : []),
    ...(all.hasDollars ? [
      // The warnings need your own figures.
      { id: "cash-out", label: "Cash out", form: <CashOut d={d} me={me} balance={balance} />,
        // A connected wallet would be asked at once; there the form has a button for it.
        onPick: () => signer.kind !== "injected" && askForFigures(me) },
    ] : []),
  ];
  // Paying is what the pool is for, and it needs no round, so it comes first once there is something to pay with.
  const usual = hasPool ? "tab-pay" : "tab-add";
  const shown = picked?.me === me && forms.some((f) => f.id === picked.tab) ? picked.tab : usual;
  if (hasPool) forms.unshift(...forms.splice(1, 1));
  // A new wallet gets fresh state in every form.
  return (
    <section className="panel actions" id="move-money" aria-label="Move money" key={me}>
      <Unfinished d={d} me={me} />
      <div className="tabs" role="tablist">
        {forms.map((f) => (
          <button
            key={f.id} type="button" role="tab" id={`${f.id}-tab`} data-testid={f.id} aria-selected={f.id === shown} aria-controls={`${f.id}-form`}
            onClick={() => {
              f.onPick?.();
              setPicked({ me, tab: f.id });
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {/* All stay mounted, so a half-typed amount or a result is still there after a look at another tab. */}
      {forms.map((f) => <div key={f.id} role="tabpanel" id={`${f.id}-form`} aria-labelledby={`${f.id}-tab`} hidden={f.id !== shown}>{f.form}</div>)}
    </section>
  );
}
