// Put money into the pool: test dollars first, then a sealed join of the open round.
import { abis, formatDollars, HOUSE_RANGES, type Address, type Deployment, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useReducer, useState } from "react";
import { Link } from "react-router-dom";
import { parseEventLogs } from "viem";
import { useCast } from "../../app/cast";
import { CHAIN_ID, pc } from "../../app/env";
import { paths, roundPath } from "../../app/paths";
import { useTxBlock } from "../../app/queries";
import { usePool, usePublicFacts, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Fold } from "../../components/Fold";
import { Button, More, Sentence, TxLine } from "../../ui";
import { useCompany } from "../round/company";
import { useRoundStatus } from "../round/facts";
import { joinNote } from "../round/status";
import { Asks, AsksToAdd } from "./asks";
import { houseOf, useFigures } from "./figures";
import { WRAP, type Forms } from "./forms";
import { addToPool, parseDollars } from "./money";
import { AmountField, Move, NotSeen, Progress, SentBefore } from "./parts";
import { usePress, useSecondPress } from "./press";
import { explain, failedInBlock, mayHaveGone, settle, useResult, useRun, useSentBefore, useTask, useTrail } from "./session";
import "./add.css";

/** A transaction that was sent from this form and whose receipt this page has not read, for this tab: a reload must not look as if nothing had been sent. The hash, no amount. */
const waitingKey = (me: Address) => `float.adding.${CHAIN_ID}.${me}`.toLowerCase();
/** The same, kept while its end is on the page. */
const sentBy = new Map<string, Hash>();
addEventListener("float:forgot", () => sentBy.clear()); // Disconnect (app/signer.tsx)
const sentFrom = (me: Address) => sentBy.get(waitingKey(me)) ?? (sessionStorage.getItem(waitingKey(me)) as Hash | null) ?? undefined;
function forget(me: Address) {
  sentBy.delete(waitingKey(me));
  sessionStorage.removeItem(waitingKey(me));
}

/** `start`: a visitor who has just taken a guest wallet, so the form comes filled in. */
export function Add({ d, me, primary, start, canPay }: { d: Deployment; me: Address; primary: boolean; start: boolean; canPay: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const cast = useCast();
  const guest = useSigner().signer?.kind === "guest";
  const facts = usePublicFacts(d, me).data!;
  const { figures } = useFigures();
  const company = useCompany(d);
  const alone = !!company && company.state !== "enough" && !company.justIn;
  const open = useRound(d, usePool(d).data?.currentRound).data;
  const status = useRoundStatus(d, open);
  const note = status && joinNote(status, !canPay);
  const [text, setText] = useState(start ? "100" : "");
  const done = useResult("add");
  const amount = done?.units && formatDollars(BigInt(done.units));
  // True only while the money waits in the round it joined: not after a take-back, a rescue or the settlement.
  const joined = useRound(d, done?.round).data;
  const waits = joined && joined.state !== "settled" && !joined.rescued && joined.members.includes(me);
  const houseThere = houseOf(cast).filter((h) => joined?.members.includes(h)).length;
  const units = parseDollars(text);
  const first = facts.madePrivate === 0n;
  const tooMuch =
    units &&
    (units === facts.madePrivate || units >= (first ? WRAP : facts.madePrivate + (facts.publicDollars >= WRAP ? WRAP : 0n))
      ? `What you make private (${formatDollars(first ? WRAP : facts.madePrivate)}) is public. Joining with all of it would show anyone your amount. Choose less.`
      : figures && units > figures.privateDollarUnits && facts.publicDollars < WRAP &&
        `You have ${formatDollars(figures.privateDollarUnits)} private dollars. Choose that or less.`);
  // The core library refuses the whole wrapped total. The rest of it, after an earlier join, is a weaker giveaway.
  const all = units && !tooMuch && figures && units >= figures.privateDollarUnits && figures.privateDollarUnits > 0n;
  const large = units && houseOf(cast).length > 0 && units > 2n * HOUSE_RANGES.joinMax;

  const { press, armed, calm } = useSecondPress(units && !tooMuch && !busy ? `${units}|${first}|${!!all}|${!!large}` : null, useSentBefore("add"), () => void send());
  async function send() {
    if (!units || tooMuch || busy) return;
    const doing = first ? "Making 1,000 dollars private" : "Checking your private dollars";
    let sent = false;
    let lost = false; // no answer: it may have gone through all the same
    let declined = false;
    const joined = await run("add", doing, async (s) => {
      s.onSent((hash) => {
        sent = !!hash;
        if (!hash) return forget(me);
        sentBy.set(waitingKey(me), hash);
        sessionStorage.setItem(waitingKey(me), hash);
      });
      const { arrived, round } = await addToPool(s, units).catch((error: unknown) => {
        const why = explain(error, s.sending());
        [lost, declined] = [s.sending() && mayHaveGone(error), why.startsWith("You declined")];
        throw error;
      });
      forget(me); // every receipt is read
      s.result({ units: arrived === null ? undefined : String(arrived), round });
    });
    // Once something is sent or may have been, the same amount must not be one press away. After a decline the join
    // was not sent, so the amount stays and "Add" does the rest.
    if (joined || lost || (sent && !declined)) setText("");
  }

  return (
    <>
      {/* Enter in the field sends nothing. */}
      <form className="ui-form ui-wide add-form" onSubmit={(e) => e.preventDefault()}>
        {start && !done && note && (
          <p className="ui-wide" data-testid="first-step">
            {alone
              ? <><b>A join would only wait right now:</b> the open round has too few members to finish. {canPay && 'Paying needs no round: press "Pay".'}</>
              : <><b>{note.lead}</b> {note.text}</>}
          </p>
        )}
        <AmountField id="add-to-pool-amount" label="Amount" value={text} onChange={(value) => (setText(value), calm())} />
        <Button main={primary} {...press} data-testid="add-to-pool" disabled={!units || !!tooMuch || busy}>{armed ? "Yes, add" : "Add"}</Button>
        {first ? (
          <p className="ui-wide">1,000 is made private first, and that figure is public.</p>
        ) : (
          <p className="ui-wide">You made {formatDollars(facts.madePrivate)} private, and that figure is public. Do not join with all of it.</p>
        )}
        <p className="ui-wide" data-testid="venus-risk">A loss on Venus is a loss for every member.</p>
        {tooMuch && <p className="ui-wrong ui-wide" role="alert" data-testid="add-refused">{tooMuch}</p>}
        {all && (
          <p className="ui-warn ui-wide" data-testid="whole-amount-warning">
            This is all the private money you have left. Someone who knows what you joined with before can subtract it from the public figure.
          </p>
        )}
        {large && (
          <p className="ui-warn ui-wide" data-testid="large-amount-warning">
            This is large next to the house wallets ({formatDollars(HOUSE_RANGES.joinMin)} to {formatDollars(HOUSE_RANGES.joinMax)} each).
            From the round's net an outsider can tell roughly how much it is.
          </p>
        )}
        <div className="ui-wide"><AsksToAdd d={d} me={me} wraps={first || (figures ? !!units && units > figures.privateDollarUnits : undefined)} /></div>
        <div className="ui-wide"><SentBefore of={["add"]} armed={armed} /><Progress of="add" /></div>
      </form>
      {done && waits && (
        <p className="done" data-testid="added">
          {guest
            ? `${amount ? `Your ${amount}` : "What you joined with"} is sealed on the explorer, but this guest wallet is ours and we hand its key to visitors, so anyone with it can open the amount.`
            : `${amount ? `Your ${amount}` : "What you joined with"} is hidden from outsiders.`}
          {houseThere > 0 && ` We run the house wallets in this round${houseThere === joined.members.length - 1 ? ", so we can work it out" : ""}.`}{" "}
          <Link to={roundPath(done.round!)}>See the round</Link>
        </p>
      )}
      <More title="What is hidden, and from whom">
        <p>Your amount is sealed on the explorer. Addresses, each round's net, and what you make private or public are public.</p>
        {houseOf(cast).length > 0 && <p>Our house wallets join with {formatDollars(HOUSE_RANGES.joinMin)} to {formatDollars(HOUSE_RANGES.joinMax)} each.</p>}
        <p><Link to={paths.limits}>All limits, and what happens when something fails</Link></p>
      </More>
    </>
  );
}

/** In place of the form while a transaction that was sent has no receipt yet, and then what the receipt says. */
function Sent({ d, hash, live, back }: { d: Deployment; hash: Hash; live: boolean; back(seen: boolean): void }) {
  const late = useTxBlock(hash);
  // Whether it is the join itself: only its receipt says so, also after a reload.
  const round = useQuery({
    queryKey: ["joined-by", d.pool, hash],
    enabled: !!late && !late.failed,
    staleTime: Infinity,
    queryFn: async () => {
      const { logs } = await pc.getTransactionReceipt({ hash });
      const event = parseEventLogs({ abi: abis.pool, logs }).find((e) => e.eventName === "Joined");
      return event ? Number((event.args as { round: bigint }).round) : null;
    },
  }).data;
  const failed = !!late?.failed;
  const me = useSigner().signer!.address;
  useEffect(() => {
    if (!late) return;
    sessionStorage.removeItem(waitingKey(me)); // its receipt is read
    settle(me, "add", late.failed);
  }, [late, me]);
  const say = !late ? "A transaction was not seen in a block so far." : failed ? "The transaction failed." : round ? `Your join is in round ${round}.` : "Your transaction is in a block.";
  const block = late?.block.toLocaleString("en-US");
  return (
    <>
      <Sentence>{say}</Sentence>
      {!live && !late && <p>It was sent before this page was loaded again.</p>}
      {late && failed && <p className="ui-wrong">{failedInBlock(late.block)}</p>}
      {late && !failed && round !== undefined && (
        <p className="ui-warn">It is in block {block}. {round ? "Its amount was not read." : "It put nothing into a round: check your balance before you add again."}</p>
      )}
      <TxLine hash={hash} block={late?.block} />
      {/* The steps of the run that sent it, and why it stopped. A later receipt is said above. */}
      {live && !late && <Progress of="add" />}
      {!late && <NotSeen />}
      <p className="buttons">
        {round ? <Link to={roundPath(round)}>See the round</Link> : null}
        <Button data-testid="back-to-form" onClick={() => back(!!late)}>Back to the form</Button>
      </p>
    </>
  );
}

/** Test dollars from the faucet. `needed`: there is nothing else to do first. */
export function Faucet({ needed }: { needed: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const { signer } = useSigner();
  const press = usePress(busy ? null : "dollars", () =>
    void run("dollars", signer?.kind === "injected" ? "Sending: confirm it in your wallet" : "Sending", async (s) =>
      s.record((await s.a.getTestDollars()).hash, "Got test dollars", "1000.00")));
  return (
    <Move title="Get test dollars">
      <p className="hint">1,000 public dollars from the test faucet. They are worth nothing.</p>
      <Asks tx={1} />
      <button {...press} className={`button ${needed ? "" : "secondary"}`} data-testid="get-test-dollars" disabled={busy}>Get test dollars</button>
      <Progress of="dollars" />
    </Move>
  );
}

/** Wallets whose join was sent from the filled-in form: the amount is not put there a second time. */
const sentOnce = new Set<Address>();
/** Put away without a receipt: the form is back, and says what may have gone through until the receipt is read after all. */
const unseen = new Set<Hash>();

/** What puts money in: the faucet while there is nothing to put in, then the form. */
export function PutMoneyIn({ forms: { d, me, hasPool, start, seated, needsDollars, addFirst, moreDollars } }: { forms: Forms }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const running = useTask()?.key === "add";
  const trail = useTrail("add");
  const last = trail?.steps.filter((s) => s.hash).at(-1);
  const hash = running ? undefined : sentFrom(me);
  // A run of this page that read the receipt of what it sent says itself how it ended.
  const answered = !!hash && !!last && last.state !== "now";
  const put = !!hash && unseen.has(hash);
  const late = useTxBlock(put && !answered ? hash : undefined);
  useEffect(() => {
    if (answered || late) forget(me);
    if (late) settle(me, "add", late.failed);
  }, [answered, late?.block, me]);
  const back = (seen: boolean) => {
    if (seen) forget(me);
    else unseen.add(hash!);
    sentOnce.add(me);
    redraw();
  };
  if (hash && !answered && !put) {
    sentBy.set(waitingKey(me), hash);
    return <Sent key={hash} d={d} hash={hash} live={last?.hash === hash} back={back} />;
  }
  return (
    <>
      {!needsDollars && <Add d={d} me={me} primary={addFirst} start={start && !seated && !sentOnce.has(me)} canPay={hasPool} />}
      {needsDollars ? <Faucet needed /> : moreDollars && <Fold title="More test dollars"><Faucet needed={false} /></Fold>}
    </>
  );
}
