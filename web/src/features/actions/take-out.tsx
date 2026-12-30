// Leave the pool: in a round, sealed, or alone and in public.
import { formatDollars } from "@float/core";
import { useState } from "react";
import { LEAVING_NEEDS } from "../../app/copy";
import { Asks } from "./asks";
import { fit, leave, parseDollars } from "./money";
import { AmountField, Move, Progress } from "./parts";
import { LeaveInPublic } from "./reveal";
import { useResult, useRun, useTask } from "./session";

export function Leave({ worth, waiting }: { worth?: bigint; waiting: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const [text, setText] = useState("");
  const done = useResult("leave");
  const typed = parseDollars(text);
  const units = typed && fit(typed, worth);
  const unclear = text.trim() !== "" && !units;
  const tooMuch = units && worth !== undefined && units > worth && `Your pool balance is ${formatDollars(worth)}. Nothing was sent.`;
  const empty = worth === 0n;
  return (
    <Move
      title="Leave the pool"
      onSubmit={async () => {
        if (unclear || tooMuch || empty) return;
        const left = await run("leave", "Checking your pool balance", async (s) => {
          await leave(s, units);
          s.result({ units: units ? String(units) : undefined });
        });
        if (left) setText("");
      }}
    >
      <AmountField id="leave-amount" label="Amount, or leave empty for everything" value={text} placeholder="everything" onChange={setText} />
      {tooMuch && <p className="warn" role="alert" data-testid="leave-refused">{tooMuch}</p>}
      <Asks tx={1} opens={["shares", "pool"]} />
      <button className="button secondary" data-testid="leave-all" disabled={busy || unclear || !!tooMuch || empty}>Leave the pool</button>
      <Progress of="leave" />
      {done && waiting && <p className="done" data-testid="leaving">You are in the round, sealed. Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in.</p>}
      <p className="hint">No need to wait for other members or us: alone it is public. {LEAVING_NEEDS}</p>
      <LeaveInPublic quiet amount={units} disabled={unclear || !!tooMuch || empty} />
    </Move>
  );
}
