// Leave the pool: in a round, sealed, or alone and in public. What the form checks and sends is here once, for /take-out
// (TakeOutTask) and for the panel of /app (Leave, which goes with that page).
import { formatDollars, type Hash } from "@float/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { LEAVING_NEEDS } from "../../app/copy";
import { paths } from "../../app/paths";
import { useSigner } from "../../app/signer";
import { Reading } from "../../components/Reading";
import { Button, More } from "../../ui";
import { ShowBalance, YouHave } from "../balance/lead";
import { Asks } from "./asks";
import { useForms } from "./forms";
import { useRecord } from "./member";
import { fit, leave, parseDollars } from "./money";
import { Back, LeftInPublic, Line, MovedNothing, movedNothing, Running, Said, Unread, usePutAway, type Me } from "./out";
import { AmountField, Move, Progress } from "./parts";
import { usePress } from "./press";
import { LeaveInPublic } from "./reveal";
import { useResult, useRun, useTask, useTaskError, useTrail } from "./session";
import { finished, tracked, Unfinished, useUnread } from "./unfinished";

function useLeave(worth: bigint | undefined) {
  const run = useRun();
  const busy = !!useTask();
  const [text, setText] = useState("");
  const typed = parseDollars(text);
  const units = typed && fit(typed, worth);
  const unclear = text.trim() !== "" && !units;
  const tooMuch = units && worth !== undefined && units > worth && `Your pool balance is ${formatDollars(worth)}. Nothing was sent.`;
  const empty = worth === 0n;
  const blocked = unclear || !!tooMuch || empty;
  const press = usePress(busy || blocked ? null : text, () => void send());
  async function send() {
    if (unclear || tooMuch || empty || busy) return;
    let sent = false;
    const left = await run("leave", "Checking your pool balance", async (s) => {
      let hash: Hash | undefined;
      try {
        await leave(tracked(s, (h) => (hash = h)), units);
        s.result({ units: units ? String(units) : undefined, hash });
      } finally {
        sent = s.sending();
      }
    });
    // Whatever became of it: once something is sent, the same amount must not be one press away.
    if (left || sent) setText("");
  }
  return { text, setText, units, tooMuch, busy, blocked, press };
}

const ALONE = "No need to wait for other members or us: alone it is public.";
const JOINED = "Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in.";

function Form({ worth }: { worth?: bigint }) {
  const f = useLeave(worth);
  const { signer } = useSigner();
  return (
    <>
      <YouHave />
      <ShowBalance />
      <form className="ui-wide out-form" onSubmit={(e) => e.preventDefault()}>
        <AmountField id="leave-amount" label="Amount, or leave empty for everything" value={f.text} placeholder="everything" onChange={f.setText} />
        {f.tooMuch && <p className="ui-wrong" role="alert" data-testid="leave-refused">{f.tooMuch}</p>}
        <p className="buttons"><Button main {...f.press} data-testid="leave-all" disabled={f.busy || f.blocked}>Take out in a round</Button></p>
      </form>
      <Progress of="leave" />
      <p>{ALONE}</p>
      <LeaveInPublic quiet amount={f.units} disabled={f.blocked} />
      <More title="What leaving needs">
        <p>{LEAVING_NEEDS}</p>
        {signer?.kind === "injected" && <Asks tx={1} opens={["shares", "pool"]} />}
      </More>
    </>
  );
}

/** The page of /take-out for a wallet: the form, the steps while it runs, what was asked, or what is left to finish. */
export function TakeOutTask({ d, me }: Me) {
  const forms = useForms();
  const task = useTask();
  const unread = useUnread(d, me);
  const { unfinished } = useRecord(d.pool, me);
  const own = useResult("leave");
  const open = useResult("leave-public");
  const picked = useResult("unfinished");
  const trail = useTrail("leave");
  const error = useTaskError("leave");
  const { away, back } = usePutAway();

  if (task?.key === "leave") return <><Said>Leaving the pool</Said><Running of="leave" /></>;
  if (unread && unread.what !== "cashOut") return <Unread me={me} unread={unread} />;
  if (movedNothing(error) && trail && !away(trail)) return <MovedNothing of="leave" back={() => back(trail)} />;
  if (!task && own && !away(own)) {
    const waiting = !!forms?.waiting;
    return (
      <>
        <Said>{waiting ? "You are in the round, sealed." : "Your request to leave is in a block"}</Said>
        {waiting && <p className="task-lead" data-testid="leaving">{JOINED}</p>}
        <Line hash={own.hash} />
        <p className="buttons"><Link to={paths.round}>Round</Link></p>
        <Back back={() => back(own)} />
      </>
    );
  }
  const exit = [open, finished.get(me) === "publicExit" ? picked : undefined].filter((r) => r?.units).sort((a, b) => b!.at - a!.at)[0];
  if (!task && exit && !away(exit)) return <LeftInPublic result={exit} back={() => back(exit)} />;
  // While the exit in public runs, it is told by the form that started it.
  if ((unfinished && task?.key !== "leave-public") || task?.key === "unfinished") {
    return (
      <>
        <Said>Leave the pool</Said>
        <Unfinished d={d} me={me} />
        <Progress of="leave-public" />
      </>
    );
  }
  if (!forms) return <><Said>Leave the pool</Said><p><Reading /></p></>;
  if (!forms.hasPool) return <><Said>Leave the pool</Said><p className="buttons"><Link className="button" to={paths.add}>Add to the pool</Link></p></>;
  return <Form worth={forms.worth} />;
}

/** The form in the panel of /app. */
export function Leave({ worth, waiting }: { worth?: bigint; waiting: boolean }) {
  const f = useLeave(worth);
  const done = useResult("leave");
  return (
    <Move title="Leave the pool" onSubmit={() => {}}>
      <AmountField id="leave-amount" label="Amount, or leave empty for everything" value={f.text} placeholder="everything" onChange={f.setText} />
      {f.tooMuch && <p className="warn" role="alert" data-testid="leave-refused">{f.tooMuch}</p>}
      <Asks tx={1} opens={["shares", "pool"]} />
      <button {...f.press} className="button secondary" data-testid="leave-all" disabled={f.busy || f.blocked}>Leave the pool</button>
      <Progress of="leave" />
      {done && waiting && <p className="done" data-testid="leaving">You are in the round, sealed. {JOINED}</p>}
      <p className="hint">{ALONE} {LEAVING_NEEDS}</p>
      <LeaveInPublic quiet amount={f.units} disabled={f.blocked} />
    </Move>
  );
}
