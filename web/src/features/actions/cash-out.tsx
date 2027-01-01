// Private dollars become public ones: what that shows is said before the press. (/cash-out).
import { formatDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { paths } from "../../app/paths";
import { usePublicFacts } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Reading } from "../../components/Reading";
import { Button, Handle, Money, More, Row, Rows, Sealed } from "../../ui";
import { ShowBalance } from "../balance/lead";
import { Asks, AsksToShow } from "./asks";
import { useFigures, useHandles } from "./figures";
import { useForms } from "./forms";
import { useRecord } from "./member";
import { cashOut, fit, parseDollars } from "./money";
import { AlreadyDone, Back, LeftInPublic, Line, MovedNothing, movedNothing, PublicRow, Running, Said, Unread, usePutAway, type Me } from "./out";
import { AmountField, Progress, SentBefore } from "./parts";
import { useSecondPress } from "./press";
import { useRevealRisk, type Warning } from "./reveal";
import { useResult, useRun, useSentBefore, useTask, useTaskError, useTrail } from "./session";
import { finished, tracked, Unfinished, useUnread } from "./unfinished";

/** What the last press asked for and which balance it started from, by wallet. In memory, like the results. */
const asked = new Map<Address, { units: bigint; before?: Hash }>();
addEventListener("float:forgot", () => asked.clear()); // Disconnect (app/signer.tsx)

function useCashOut({ d, me }: Me, balance?: bigint, held = false) {
  const run = useRun();
  const busy = !!useTask();
  const handle = useHandles(d, me)?.dollar;
  const [text, setText] = useState("");
  const typed = parseDollars(text);
  const units = typed && fit(typed, balance);
  const risks = useRevealRisk(units, "private");
  const tooMuch = units && balance !== undefined && units > balance && `You have ${formatDollars(balance)} private dollars. Nothing was sent.`;
  const flagged = !!risks?.length && !tooMuch;
  const off = !units || !!tooMuch || !risks || busy || held;
  const shows = off ? null : `${units}|${risks.map((r) => r.kind)}`; // this exact amount, with these warnings
  const before = useSentBefore("cash-out");
  const { press, armed, calm } = useSecondPress(shows, flagged || before, () => void send());
  async function send() {
    if (off) return;
    asked.set(me, { units, before: handle });
    let sent = false;
    const arrived = await run("cash-out", "Checking your private dollars", async (s) => {
      let hash: Hash | undefined;
      try {
        const moved = await cashOut(tracked(s, (h) => (hash = h ?? undefined)), units);
        s.result({ units: moved === null ? undefined : String(moved), hash });
      } finally {
        sent = s.sending();
      }
    });
    // Whatever became of it: once something is sent, the same amount must not be one press away.
    if (arrived || sent) setText("");
  }
  return {
    text, units, risks, tooMuch, flagged, armed, before, off, press,
    change(value: string) {
      setText(value);
      calm();
    },
  };
}

const confirmSays = (f: ReturnType<typeof useCashOut>, reading: boolean) => (reading && f.units && !f.risks ? "Reading your balance…" : f.armed ? (f.flagged ? "Yes, show it and cash out" : "Yes, cash out") : f.flagged ? "Cash out anyway" : "Cash out");
const ARMED = "Press once more to go ahead. This cannot be undone.";
const ADDS_UP = "Everything you take out is public, and it adds up.";
const CHECKED = "What a cash-out gives away can only be checked against your own balance.";

/** What the amount matches, as this page sees it. Others see the amount, and not what it matches. */
const MATCHES: Partial<Record<Warning["kind"], string>> = {
  equalsIncomingPayment: "It matches what you were last paid.",
  equalsLastExit: "It matches what you last asked to leave the pool with.",
  equalsYourJoin: "It matches what you last joined with.",
};
/** What stands on the page: what becomes public, and the first thing it matches. The longer sentences are behind a click. */
function short(risks: Warning[]): string {
  const all = risks.some((r) => r.kind === "everythingYouWerePaid");
  const match = risks.map((r) => MATCHES[r.kind]).find(Boolean);
  if (all) return `Cash out all of it and anyone can see this amount${match ? `. ${match}` : ", and that you never made dollars private yourself."}`;
  return match ? `Cash out this amount and anyone can see it. ${match}` : "";
}

/**
 * False when this wallet's public figures add up to exactly this balance: then others can work it out, and it is not
 * called sealed. Unknown is not called sealed either, nor is what a guest wallet holds: visitors have its key.
 */
function useSealedToOthers(d: Deployment, me: Address, units?: bigint) {
  const facts = usePublicFacts(d, me).data;
  const guest = useSigner().signer?.kind === "guest";
  return !guest && !!facts && units !== undefined && facts.madePrivate - facts.madePublic !== units;
}

/** The amount as the field takes it: no comma. */
const asTyped = (units: bigint) => formatDollars(units).replaceAll(",", "");

function Form({ d, me, balance, opening }: Me & { balance?: bigint; opening: boolean }) {
  const f = useCashOut({ d, me }, balance);
  const { wanted, failed } = useFigures();
  const { signer } = useSigner();
  const sealed = useSealedToOthers(d, me, balance);
  const part = f.flagged ? f.risks![0]!.suggestDollarUnits : undefined;
  /** The button goes with the warning. Pressed by a key, it leaves the keyboard in the field, where Enter sends nothing. */
  const use = (units: bigint, byKey: boolean) => {
    f.change(asTyped(units));
    if (byKey) document.querySelector<HTMLElement>('[data-testid="cash-out-amount"]')?.focus();
  };
  return (
    <>
      <Said>
        {balance !== undefined
          ? <>You have {sealed ? <><span className="said-figure"><Money units={balance} size="figure" mine unit />,</span> sealed to others.</> : <><Money units={balance} size="figure" mine unit /> in private dollars.</>}</>
          : <>You have <Sealed size="figure" state={opening ? "decrypting" : "sealed"} /> in private dollars.</>}
      </Said>
      {balance === undefined && (
        <>
          {!wanted && <><p>{CHECKED}</p><AsksToShow /></>}
          <ShowBalance main />
        </>
      )}
      {/* Enter in the field sends nothing: the warning is there as soon as the amount is. */}
      <form className="ui-wide out-form beside" onSubmit={(e) => e.preventDefault()}>
        {/* What chooses an amount stands beside the field, where no button that sends ever comes. */}
        <div className="with-choice">
          <AmountField id="cash-out-amount" label="Amount" value={f.text} onChange={f.change} describedBy="cash-out-says" />
          {part !== undefined && <Button main data-testid="use-part" onClick={(e) => use(part, e.detail === 0)}>Use {formatDollars(part)}</Button>}
        </div>
        {f.tooMuch && <p className="ui-wrong" role="alert" data-testid="cash-out-refused">{f.tooMuch}</p>}
        {f.flagged ? (
          <div id="cash-out-says" role="alert" data-testid="reveal-warning">
            {[short(f.risks!), ...f.risks!.filter((r) => r.kind === "unreadPayment").map((r) => r.message)].filter(Boolean).map((says) => <p key={says} className="task-lead ui-warn">{says}</p>)}
          </div>
        ) : (
          f.units && !f.tooMuch && <p id="cash-out-says" className="task-lead" data-testid="cash-out-warning">Anyone will see this amount arrive at your address.</p>
        )}
        <p className="buttons sends">
          {f.flagged ? (
            <button {...f.press} className="quiet" data-testid="cash-out-confirm" disabled={f.off}>{confirmSays(f, wanted && !failed)}</button>
          ) : (
            <Button main={balance !== undefined} {...f.press} data-testid="cash-out-confirm" disabled={f.off}>{confirmSays(f, wanted && !failed)}</Button>
          )}
        </p>
        {f.armed && f.flagged && <p className="ui-warn" role="status">{ARMED}</p>}
      </form>
      <SentBefore of={["cash-out"]} armed={f.armed && f.before} />
      <Unfinished d={d} me={me} />
      <Progress of="cash-out" />
      <p>Two transactions. The second one writes the amount on chain.</p>
      <More title="More about cashing out">
        {f.flagged && <ul className="task-list" data-testid="all-warnings">{f.risks!.map((r) => <li key={r.kind}>{r.message}</li>)}</ul>}
        <p>Private dollars become public dollars in your wallet. {ADDS_UP}</p>
        {signer?.kind === "injected" && <Asks tx={2} opens={["dollars"]} />}
      </More>
    </>
  );
}

/** What arrived in public, and what is left: the second figure only once the balance after it has been opened. */
function CashedOut({ d, me, units, hash, back }: Me & { units: bigint; hash?: Hash; back(): void }) {
  const { figures, updating, wanted, failed } = useFigures();
  const handle = useHandles(d, me)?.dollar;
  // The balance read before the press may still be the newest there is.
  const fresh = !!handle && handle !== asked.get(me)?.before;
  const left = fresh && figures && !updating ? figures.privateDollarUnits : undefined;
  const sealed = useSealedToOthers(d, me, left);
  return (
    <>
      <Said>Cashed out</Said>
      <div className="ui-wide split" data-testid="cashed-out">
        <Rows>
          <PublicRow units={units} hash={hash} />
          <Row
            label={left === undefined || sealed ? "sealed to others" : "in private dollars"}
            note={<>{left !== undefined ? "You can read it. " : ""}BscScan shows {fresh ? <Handle value={handle} /> : <Reading />}</>}
            value={
              left !== undefined ? <span className="out-figure" data-testid="left-sealed"><Money units={left} size="figure" mine /> <small className="ui-unit">U</small></span>
              : wanted && !failed ? <span className="out-wait" data-testid="being-opened">being opened</span>
              : <Sealed size="row" />
            }
          />
        </Rows>
      </div>
      <Line hash={hash} />
      <ShowBalance />
      <Back back={back} />
    </>
  );
}

/** The page of /cash-out for a wallet: the form, the steps while it runs, what was cashed out, or what is left to finish. */
export function CashOutTask({ d, me }: Me) {
  const forms = useForms();
  const task = useTask();
  const unread = useUnread(d, me);
  const { unfinished } = useRecord(d.pool, me);
  const own = useResult("cash-out");
  const picked = useResult("unfinished");
  const trail = useTrail("cash-out");
  const error = useTaskError("cash-out");
  const { away, back } = usePutAway();
  const { wanted, failed } = useFigures();

  if (task?.key === "cash-out") {
    const units = asked.get(me)?.units;
    return (
      <>
        <Said>Cashing out{units !== undefined && <> <Money units={units} size="figure" mine unit /></>}</Said>
        <p className="task-lead">Anyone will see this amount arrive at your address.</p>
        <Running of="cash-out" />
      </>
    );
  }
  if (unread && unread.what !== "leave") return <Unread me={me} unread={unread} />;
  if (movedNothing(error) && trail && !away(trail)) return <MovedNothing of="cash-out" back={() => back(trail)} />;
  const done = picked && (!own || picked.at > own.at) ? picked : own;
  if (done && done === picked && !done.units && !away(done) && !task && !unfinished) return <AlreadyDone what={finished.get(me)} back={() => back(done)} />;
  if (done?.units && !away(done) && !task) {
    if (done === picked && finished.get(me) === "publicExit") return <LeftInPublic result={done} back={() => back(done)} />;
    return <CashedOut d={d} me={me} units={BigInt(done.units)} hash={done.hash} back={() => back(done)} />;
  }
  if (unfinished || task?.key === "unfinished") {
    return (
      <>
        <Said>Cash out</Said>
        <Unfinished d={d} me={me} />
        <Progress of="cash-out" />
      </>
    );
  }
  if (!forms) return <><Said>Cash out</Said><p><Reading /></p></>;
  if (!forms.hasDollars) return <><Said>Cash out</Said><p className="buttons"><Link className="button" to={paths.takeOut}>Leave the pool</Link></p></>;
  return <Form d={d} me={me} balance={forms.balance} opening={wanted && !failed && forms.balance === undefined} />;
}
