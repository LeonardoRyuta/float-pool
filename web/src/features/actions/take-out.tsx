// Leave the pool: in a round, sealed, or alone and in public (/take-out).
import { formatDollars, type Address, type Hash } from "@float/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { LEAVING_NEEDS } from "../../app/copy";
import { paths } from "../../app/paths";
import { useSigner } from "../../app/signer";
import { Reading } from "../../components/Reading";
import { Button, More, Quiet } from "../../ui";
import { ShowBalance, YouHave } from "../balance/lead";
import { Asks } from "./asks";
import { useForms } from "./forms";
import { useRecord } from "./member";
import { fit, leave, parseDollars } from "./money";
import { AlreadyDone, Back, LeftInPublic, Line, MovedNothing, movedNothing, Running, Said, Unread, usePutAway, type Me } from "./out";
import { AmountField, Progress, SentBefore } from "./parts";
import { useSecondPress } from "./press";
import { LeaveInPublic } from "./reveal";
import { mayHaveGone, useResult, useRun, useSentBefore, useTask, useTaskError, useTrail } from "./session";
import { finished, tracked, Unfinished, useUnread } from "./unfinished";

/** The amount of a press that sent nothing, by wallet: the form is not on the page while it runs, and has it again after. In memory, like the results. */
const unsent = new Map<Address, string>();
addEventListener("float:forgot", () => unsent.clear()); // Disconnect (app/signer.tsx)

/** An empty field is no amount. The whole balance is asked for by its own button, each time. */
function useLeave(me: Address, worth: bigint | undefined) {
  const run = useRun();
  const busy = !!useTask();
  const failed = !!useTaskError("leave");
  const [text, setText] = useState(() => (failed && unsent.get(me)) || "");
  const [all, setAll] = useState(false);
  const typed = parseDollars(text);
  const units: bigint | "all" | null = all ? "all" : typed && fit(typed, worth);
  const tooMuch = typeof units === "bigint" && worth !== undefined && units > worth && `Your pool balance is ${formatDollars(worth)}. Nothing was sent.`;
  const empty = worth === 0n;
  const blocked = !units || !!tooMuch || empty;
  const sent = [useSentBefore("leave"), useSentBefore("leave-public")].some(Boolean);
  // With the whole balance: whether the button names a figure, and not the figure, which moves with the interest.
  const { press, armed, calm } = useSecondPress(busy || blocked ? null : all ? `all|${worth !== undefined}` : text, sent, () => void send());
  async function send() {
    if (!units || blocked || busy) return;
    unsent.delete(me);
    await run("leave", "Checking your pool balance", async (s) => {
      let hash: Hash | null = null;
      try {
        await leave(tracked(s, (h) => (hash = h)), units);
        s.result({ units: units === "all" ? undefined : String(units), hash: hash ?? undefined });
      } catch (error) {
        // Once it is sent, or may have been, the same amount must not be one press away.
        if (!hash && !(s.sending() && mayHaveGone(error))) unsent.set(me, text);
        throw error;
      }
    });
  }
  return {
    text, units, all, tooMuch, busy, blocked, empty, press, armed,
    change: (value: string) => (setText(value), setAll(false), calm()),
    everything: (on: boolean) => (setText(""), setAll(on), calm()),
  };
}

const IN_A_ROUND = "in a round";
/** The button names what goes. */
const goes = ({ units, blocked, armed }: ReturnType<typeof useLeave>, worth?: bigint) => {
  const what = blocked || !units ? "" : units !== "all" ? `${formatDollars(units)} ` : `all ${worth === undefined ? "of it" : formatDollars(worth)} `;
  return `${armed ? "Yes, take" : "Take"} out ${what}${IN_A_ROUND}`;
};

const ALONE = "No need to wait for other members or us: alone it is public.";
const JOINED = "Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in.";

function Form({ d, me, worth }: Me & { worth?: bigint }) {
  const f = useLeave(me, worth);
  const { signer } = useSigner();
  return (
    <>
      <YouHave />
      <ShowBalance />
      <form className="ui-wide out-form" onSubmit={(e) => e.preventDefault()}>
        {/* What chooses an amount stands above the field, where no button that sends ever comes. */}
        <div className="with-choice">
          <AmountField id="leave-amount" label="Amount" value={f.text} placeholder={f.all ? "everything" : undefined} onChange={f.change} />
          <Quiet data-testid="leave-everything" disabled={f.busy || f.empty} onClick={() => f.everything(!f.all)}>{f.all ? "Not all of it" : "All of it"}</Quiet>
        </div>
        {f.tooMuch && <p className="ui-wrong" role="alert" data-testid="leave-refused">{f.tooMuch}</p>}
        <p className="buttons sends">
          <Button main {...f.press} data-testid="leave-all" disabled={f.busy || f.blocked}>{goes(f, worth)}</Button>
        </p>
      </form>
      <SentBefore of={["leave", "leave-public"]} armed={f.armed} />
      <Unfinished d={d} me={me} />
      <Progress of="leave" />
      <p>{ALONE}</p>
      <LeaveInPublic quiet amount={f.units || null} disabled={f.blocked} onLost={() => f.change("")} />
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
  if (!task && !unfinished && picked && !picked.units && !away(picked)) return <AlreadyDone what={finished.get(me)} back={() => back(picked)} />;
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
  return <Form d={d} me={me} worth={forms.worth} />;
}
