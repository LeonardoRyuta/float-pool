// The first page: one recorded payment as an outsider reads it, what Float is, who it is for, and one button. No figure here
// is read from the chain but the block of that payment; everything that explains is behind "How this works".
import { type EvidenceRun, type EvidenceStep, type Hash } from "@float/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { CameFrom } from "../app/card";
import { bundledRuns, useSeen } from "../app/cast";
import { CHOSEN_BY_US, HEADLINE, WHO_FOR } from "../app/copy";
import { txPath } from "../app/paths";
import { useTxBlock } from "../app/queries";
import { fixtureRuns } from "../components/NetLine";
import { useWaiting } from "../components/Reading";
import { ReplayButton } from "../components/ReplayLink";
import { OutsideRoundLine } from "../features/replay";
import { Money, Page, Sealed, Sentence, TxLine } from "../ui";
import "./home.css";

/** The recorded public payment, and the recorded sealed payment of the same amount: the two are one comparison. */
export function recordedPayments(runs: EvidenceRun[] = bundledRuns) {
  const all = runs.flatMap((run) =>
    run.steps.filter((s) => s.tx && s.expectStatus === "success").map((s) => ({ ...s, tx: s.tx as Hash, deployment: run.deployment })));
  const plain = all.find((s) => s.kind === "plainPay");
  const sealed = plain && all.find((s) => s.kind === "pay" && s.disclosedByUs?.payDollarUnits === plain.public.paidDollarUnits);
  return { plain, sealed };
}

/** "as read by" BscScan, or by the person paid, whose amount is the one we chose and wrote into the run file. */
function Payment({ step, fixture }: { step: EvidenceStep & { tx: Hash }; fixture: boolean }) {
  const [asPayee, setAsPayee] = useState(false);
  const read = useTxBlock(step.tx);
  const wait = useWaiting();
  const payee = step.public.to!;
  const day = step.at.slice(0, 10);
  return (
    <div className="home-payment" data-testid="recorded-payment">
      <Sentence>
        <span className="home-name">{step.actor}</span> paid <span className="home-name">{payee}</span>{" "}
        {asPayee ? <Money units={BigInt(step.disclosedByUs!.payDollarUnits!)} size="figure" unit /> : <Sealed size="figure" />}
      </Sentence>
      <TxLine hash={step.tx} block={read?.block} />
      <p className="home-switch" role="group" aria-label="as read by">
        <span>as read by</span>
        {["BscScan", payee].map((who, i) => (
          <button key={who} type="button" className="quiet" aria-pressed={asPayee === !!i} onClick={() => setAsPayee(!!i)}>{who}</button>
        ))}
      </p>
      {/* Its room is there from the start: the lines under it do not move when it gets or loses its words. */}
      <p className="home-said" aria-live="polite">
        {asPayee && <span className="disclosed" data-testid="chosen-by-us">{CHOSEN_BY_US}</span>}
        {!asPayee && wait.late && !read && <span data-testid="payment-recorded">Our record of {day}: {wait.record}.</span>}
        {fixture && <small> Test fixture, not a real run.</small>}
      </p>
    </div>
  );
}

export function Home() {
  const fixture = fixtureRuns();
  const { sealed } = recordedPayments(fixture ?? bundledRuns);
  useSeen(sealed && !fixture ? true : undefined); // the names of the payment
  return (
    <Page cover="front">
      <div className="home">
        {sealed ? (
          <Payment step={sealed} fixture={!!fixture} />
        ) : (
          <div className="home-payment">
            <Sentence>
              <span className="home-name">Ana</span> pays <span className="home-name">Ben</span> <Sealed size="figure" />
            </Sentence>
            <p className="example">An illustration, not a recorded payment.</p>
          </div>
        )}
        <div className="home-claim">
          <p className="home-headline" data-testid="headline">{HEADLINE}</p>
          <p data-testid="who-for">{WHO_FOR}</p>
        </div>
        <p className="cta">
          <Link className="button" data-testid="try-it" to="/app">Try it</Link>
          <ReplayButton />
          {sealed && (
            <Link data-testid="check-payment" to={txPath(sealed.tx, true)} state={{ from: "/", back: true } satisfies CameFrom}>Check this payment yourself</Link>
          )}
        </p>
        <OutsideRoundLine />
      </div>
    </Page>
  );
}
