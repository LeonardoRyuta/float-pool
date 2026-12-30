// Put money into the pool: test dollars first, then a sealed join of the open round.
import { formatDollars, HOUSE_RANGES, type Address, type Deployment } from "@float/core";
import { useState } from "react";
import { useCast } from "../../app/cast";
import { usePool, usePublicFacts, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Fold } from "../../components/Fold";
import { useCompany } from "../round/company";
import { useRoundStatus } from "../round/facts";
import { joinNote } from "../round/status";
import { Asks, AsksToAdd } from "./asks";
import { houseOf, useFigures } from "./figures";
import { WRAP, type Forms } from "./forms";
import { addToPool, parseDollars } from "./money";
import { AmountField, Move, Progress } from "./parts";
import { useResult, useRun, useTask } from "./session";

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

  return (
    <Move
      title="Add to the pool"
      onSubmit={async () => {
        if (!units || tooMuch) return;
        const doing = first ? "Making 1,000 dollars private" : "Checking your private dollars";
        const joined = await run("add", doing, async (s) => {
          const { arrived, round } = await addToPool(s, units);
          s.result({ units: arrived === null ? undefined : String(arrived), round });
        });
        if (joined) setText("");
      }}
    >
      {start && !done && note && (
        <p data-testid="first-step">
          {alone
            ? <><b>A join would only wait right now:</b> the open round has too few members to finish. {canPay && 'Paying needs no round: press "Pay someone".'}</>
            : <><b>{note.lead}</b> {note.text}</>}
        </p>
      )}
      <AmountField id="add-to-pool-amount" label="Amount" value={text} onChange={setText} />
      {first && <p className="hint">Your wallet makes 1,000 private first (that figure is public), then joins with this amount, sealed.</p>}
      {tooMuch && <p className="warn" role="alert" data-testid="add-refused">{tooMuch}</p>}
      {!first && (
        <p className="hint">You made {formatDollars(facts.madePrivate)} private, and that figure is public. Do not join with all of it.</p>
      )}
      {all && (
        <p className="warn" data-testid="whole-amount-warning">
          This is all the private money you have left. Someone who knows what you joined with before can subtract it from the public figure.
        </p>
      )}
      {large && (
        <p className="warn" data-testid="large-amount-warning">
          This is large next to the house wallets ({formatDollars(HOUSE_RANGES.joinMin)} to {formatDollars(HOUSE_RANGES.joinMax)} each).
          From the round's net an outsider can tell roughly how much it is.
        </p>
      )}
      <p className="hint" data-testid="venus-risk">The pool lends your money out on Venus. A loss there is a loss for every member.</p>
      <AsksToAdd d={d} me={me} wraps={first || (figures ? !!units && units > figures.privateDollarUnits : undefined)} />
      <button className={`button ${primary ? "" : "secondary"}`} data-testid="add-to-pool" disabled={!units || !!tooMuch || busy}>Add to the pool</button>
      <Progress of="add" />
      {done && waits && (
        <p className="done" data-testid="added">
          {guest
            ? `${amount ? `Your ${amount}` : "What you joined with"} is sealed on the explorer, but this guest wallet is ours and we hand its key to visitors, so anyone with it can open the amount.`
            : `${amount ? `Your ${amount}` : "What you joined with"} is hidden from outsiders.`}
          {houseThere > 0 && ` We run the house wallets in this round${houseThere === joined.members.length - 1 ? ", so we can work it out" : ""}.`}
        </p>
      )}
    </Move>
  );
}

/** Test dollars from the faucet. `needed`: there is nothing else to do first. */
export function Faucet({ needed }: { needed: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const { signer } = useSigner();
  return (
    <Move title="Get test dollars">
      <p className="hint">1,000 public dollars from the test faucet. They are worth nothing.</p>
      <Asks tx={1} />
      <button
        type="button" className={`button ${needed ? "" : "secondary"}`} data-testid="get-test-dollars" disabled={busy}
        onClick={() =>
          run("dollars", signer?.kind === "injected" ? "Sending: confirm it in your wallet" : "Sending", async (s) =>
            s.record((await s.a.getTestDollars()).hash, "Got test dollars", "1000.00"))
        }
      >
        Get test dollars
      </button>
      <Progress of="dollars" />
    </Move>
  );
}

/** What puts money in: the faucet while there is nothing to put in, then the form. */
export function PutMoneyIn({ forms: { d, me, hasPool, start, seated, needsDollars, addFirst, moreDollars } }: { forms: Forms }) {
  return (
    <>
      {!needsDollars && <Add d={d} me={me} primary={addFirst} start={start && !seated} canPay={hasPool} />}
      {needsDollars ? <Faucet needed /> : moreDollars && <Fold title="More test dollars"><Faucet needed={false} /></Fold>}
    </>
  );
}
