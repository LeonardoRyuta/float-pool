// Private dollars become public ones: what that shows is said before the press. What the form checks and sends is here once,
// for /cash-out (CashOutTask) and for the panel of /app (CashOut, which goes with that page).
import { formatDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { paths } from "../../app/paths";
import { usePublicFacts } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Reading } from "../../components/Reading";
import { Button, Handle, Money, More, Row, Rows, Sealed } from "../../ui";
import { ShowBalance } from "../balance/lead";
import { Asks, AsksToShow } from "./asks";
import { askForFigures, useFigures, useHandles } from "./figures";
import { useForms } from "./forms";
import { useRecord } from "./member";
import { cashOut, fit, parseDollars } from "./money";
import { Back, LeftInPublic, Line, MovedNothing, movedNothing, PublicRow, Running, Said, Unread, usePutAway, type Me } from "./out";
import { AmountField, Move, Progress } from "./parts";
import { usePress } from "./press";
import { RevealWarning, useRevealRisk, type Warning } from "./reveal";
import { useResult, useRun, useTask, useTaskError, useTrail } from "./session";
import { finished, tracked, Unfinished, useUnread } from "./unfinished";

/** What the last press asked for and which balance it started from, by wallet. In memory, like the results. */
const asked = new Map<Address, { units: bigint; before?: Hash }>();

function useCashOut({ d, me }: Me, balance?: bigint, held = false) {
  const run = useRun();
  const busy = !!useTask();
  const handle = useHandles(d, me)?.dollar;
  const [text, setText] = useState("");
  const [armed, setArmed] = useState<string | null>(null);
  const typed = parseDollars(text);
  const units = typed && fit(typed, balance);
  const risks = useRevealRisk(units, "private");
  const tooMuch = units && balance !== undefined && units > balance && `You have ${formatDollars(balance)} private dollars. Nothing was sent.`;
  const flagged = !!risks?.length && !tooMuch;
  const off = !units || !!tooMuch || !risks || busy || held;
  const shows = off ? null : `${units}|${risks.map((r) => r.kind)}`; // this exact amount, with these warnings
  const confirmed = !!shows && armed === shows;
  const press = usePress(shows && `${shows}|${confirmed}`, () => void send());
  async function send() {
    if (off) return;
    if (flagged && !confirmed) return setArmed(shows);
    setArmed(null); // one send for one confirmation
    asked.set(me, { units, before: handle });
    let sent = false;
    const arrived = await run("cash-out", "Checking your private dollars", async (s) => {
      let hash: Hash | undefined;
      try {
        const moved = await cashOut(tracked(s, (h) => (hash = h)), units);
        s.result({ units: moved === null ? undefined : String(moved), hash });
      } finally {
        sent = s.sending();
      }
    });
    // Whatever became of it: once something is sent, the same amount must not be one press away.
    if (arrived || sent) setText("");
  }
  return {
    text, units, risks, tooMuch, flagged, armed: confirmed, off, press,
    change(value: string) {
      setText(value);
      setArmed(null);
    },
  };
}

const confirmSays = (f: ReturnType<typeof useCashOut>, reading: boolean) => (reading && f.units && !f.risks ? "Reading your balance…" : f.armed ? "Yes, show it and cash out" : f.flagged ? "Cash out anyway" : "Cash out");
const ARMED = "Press once more to go ahead. This cannot be undone.";
const ADDS_UP = "Everything you take out is public, and it adds up.";
const CHECKED = "What a cash-out gives away can only be checked against your own balance.";

/** The one sentence on the page, by the first thing that would be given away. The longer ones are behind a click. */
const SHORT: Record<Warning["kind"], string> = {
  everythingYouWerePaid: "Cash out all of it and anyone can read what you were paid.",
  equalsIncomingPayment: "Cash out this amount and anyone can read what you were last paid.",
  equalsLastExit: "Cash out this amount and anyone can read what you last asked to leave the pool with.",
  equalsYourJoin: "Cash out this amount and anyone can read what you last joined with.",
  unreadPayment: "This page could not read your last payment, so it cannot tell what this cash-out would show.",
};

/**
 * False when this wallet's public figures add up to exactly this balance: then others can work it out, and it is not
 * called sealed. Unknown is not called sealed either.
 */
function useSealedToOthers(d: Deployment, me: Address, units?: bigint) {
  const facts = usePublicFacts(d, me).data;
  return !!facts && units !== undefined && facts.madePrivate - facts.madePublic !== units;
}

/** The amount as the field takes it: no comma. */
const asTyped = (units: bigint) => formatDollars(units).replaceAll(",", "");

function Form({ d, me, balance, opening }: Me & { balance?: bigint; opening: boolean }) {
  const f = useCashOut({ d, me }, balance);
  const { wanted, failed } = useFigures();
  const { signer } = useSigner();
  const sealed = useSealedToOthers(d, me, balance);
  const part = f.flagged ? f.risks![0]!.suggestDollarUnits : undefined;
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
      <form className="ui-wide out-form" onSubmit={(e) => e.preventDefault()}>
        <AmountField id="cash-out-amount" label="Amount" value={f.text} onChange={f.change} describedBy="cash-out-says" />
        {f.tooMuch && <p className="ui-wrong" role="alert" data-testid="cash-out-refused">{f.tooMuch}</p>}
        {f.flagged ? (
          <div id="cash-out-says" role="alert" data-testid="reveal-warning">
            {f.risks!.filter((r, i) => i === 0 || r.kind === "unreadPayment").map((r) => <p key={r.kind} className="task-lead ui-warn">{SHORT[r.kind]}</p>)}
          </div>
        ) : (
          f.units && !f.tooMuch && <p id="cash-out-says" className="task-lead" data-testid="cash-out-warning">Anyone will see this amount arrive at your address.</p>
        )}
        <p className="buttons">
          {part !== undefined && <Button main data-testid="use-part" onClick={() => f.change(asTyped(part))}>Use {formatDollars(part)}</Button>}
          {f.flagged ? (
            <button {...f.press} className="quiet" data-testid="cash-out-confirm" disabled={f.off}>{confirmSays(f, wanted && !failed)}</button>
          ) : (
            <Button main={balance !== undefined} {...f.press} data-testid="cash-out-confirm" disabled={f.off}>{confirmSays(f, wanted && !failed)}</Button>
          )}
        </p>
        {f.armed && <p className="ui-warn" role="status">{ARMED}</p>}
      </form>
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
  // "Finish it" found the last step already taken, by a send whose answer never came.
  if (done && done === picked && !done.units && !away(done) && !task && !unfinished) {
    const what = finished.get(me) === "publicExit" ? "exit" : "cash-out";
    return (
      <>
        <Said>That {what} had already gone through.</Said>
        <p className="task-lead" data-testid="already-done">Nothing was sent now.</p>
        <Back back={() => back(done)} />
      </>
    );
  }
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

/** The form in the panel of /app, with its result below it. */
export function CashOut({ d, me, balance }: { d: Deployment; me: Address; balance?: bigint }) {
  const busy = !!useTask();
  const earlier = !!useRecord(d.pool, me).unfinished && !busy; // its button is above the forms
  const f = useCashOut({ d, me }, balance, earlier);
  const result = useResult("cash-out");
  const read = useRef<number | null>(null); // a new amount puts the last result away
  const done = result?.units && result.at !== read.current ? formatDollars(BigInt(result.units)) : null;
  const { wanted, failed } = useFigures();
  const change = (value: string) => {
    f.change(value);
    if (value) read.current = result?.at ?? null;
  };

  return (
    <Move title="Cash out" onSubmit={() => {}}>
      <AmountField id="cash-out-amount" label="Amount" value={f.text} onChange={change} describedBy="cash-out-says" />
      {!wanted && (
        <>
          <p className="hint">{CHECKED}</p>
          <AsksToShow />
          <button type="button" className="button" onClick={() => askForFigures(me)}>Show my balance</button>
        </>
      )}
      {f.tooMuch && <p className="warn" role="alert" data-testid="cash-out-refused">{f.tooMuch}</p>}
      {f.units && !f.tooMuch && (
        <p id="cash-out-says" className="warn" data-testid="cash-out-warning">Anyone will see {formatDollars(f.units)} U arrive at your address.</p>
      )}
      {f.flagged && <RevealWarning risks={f.risks!} onUse={(part) => change(asTyped(part))} />}
      {wanted && <Asks tx={2} opens={["dollars"]} />}
      <p className="buttons">
        <button {...f.press} className="button secondary" data-testid="cash-out-confirm" disabled={f.off}>
          {confirmSays(f, wanted && !failed)}
        </button>
      </p>
      {earlier && <p className="hint" data-testid="finish-first">Finish the earlier one first: its button is at the top of this box.</p>}
      {f.armed && <p className="warn">{ARMED}</p>}
      <Progress of="cash-out" />
      {done && <p className="done" data-testid="cashed-out">{done} U arrived at your address, in public.</p>}
      <p className="hint">Private dollars become public dollars in your wallet. {ADDS_UP}</p>
    </Move>
  );
}
