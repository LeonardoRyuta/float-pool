// Two cards of one shape: a payment from Venus in public, and one of the same amount in Float.
import { addressUrl, explainTx, formatDollars, type Address, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useOpenCard } from "../app/card";
import { bundledRuns, useSeen } from "../app/cast";
import { LOCAL, REPO, shownDeployment, pc, TEST_U, VENUS_VU } from "../app/env";
import { useLiveRate, usePool } from "../app/queries";
import { OutsideRoundLine } from "../features/replay";
import { HEADLINE, SUBHEAD, TRUST_LINE } from "../app/copy";
import { AloneOrRound } from "../components/AloneOrRound";
import { Demand } from "../components/Demand";
import { EarnedLine } from "../components/EarnedLine";
import { NetLine } from "../components/NetLine";
import { hasReplay, ReplayButton } from "../components/ReplayLink";
import { Reading, useWaiting } from "../components/Reading";
import { SealedAmount } from "../components/SealedAmount";
import { Page } from "../ui";
import "./home.css";

/** The recorded public payment, and the recorded sealed payment of the same amount: the two cards are one comparison. */
function recordedPayments() {
  const all = bundledRuns.flatMap((run) =>
    run.steps.filter((s) => s.tx && s.expectStatus === "success").map((s) => ({ ...s, tx: s.tx as Hash, deployment: run.deployment })));
  const plain = all.find((s) => s.kind === "plainPay");
  const sealed = plain && all.find((s) => s.kind === "pay" && s.disclosedByUs?.payDollarUnits === plain.public.paidDollarUnits);
  return { plain, sealed };
}

/** The public payment's amount, read from its receipt. */
function usePublicAmount(found: ReturnType<typeof recordedPayments>["plain"]) {
  return useQuery({
    queryKey: ["plain-payment", found?.tx],
    enabled: !!found,
    queryFn: async () => {
      const card = await explainTx(pc, found!.deployment, found!.tx);
      const row = card?.rows.find((r) => r.amount.kind === "clear" && r.amount.text.endsWith(" U"));
      return row?.amount.kind === "clear" ? row.amount.text : null;
    },
  }).data;
}

function PayCard(props: { id: string; kind: string; title: string; figure: ReactNode; claim: ReactNode; foot: ReactNode }) {
  return (
    <article className={`pay-card ${props.kind}`} data-testid={props.id}>
      <h2>{props.title}</h2>
      <div className="pay-figure">{props.figure}</div>
      <p className="pay-claim">{props.claim}</p>
      <div className="pay-foot">{props.foot}</div>
    </article>
  );
}

export function Home() {
  const d = shownDeployment();
  const pool = usePool(d);
  const rate = useLiveRate(d);
  const openCard = useOpenCard();
  const { plain, sealed } = recordedPayments();
  const amount = usePublicAmount(plain);
  // With no answer from the chain the card keeps the figure of the recorded run, and says that it does.
  const wait = useWaiting();
  const recorded = wait.late && !amount && plain?.public.paidDollarUnits ? `${formatDollars(BigInt(plain.public.paidDollarUnits))} U` : "";
  useSeen(plain || sealed ? true : undefined); // the names on the two cards
  const apr = LOCAL ? "not modelled on the local mock" : rate.data === undefined ? <Reading inline /> : `${rate.data.toFixed(2)}% a year`;
  const addresses: [string, Address][] = d
    ? [["Float pool", d.pool], ["Private dollars", d.dollars], ["Pool balance", d.shares], ["Venus vU market", d.vToken]]
    : [["Venus vU market", VENUS_VU], ["Test dollar contract", TEST_U]];

  return (
    <Page cover="front">
    <div className="home">
      <div className="lead">
        <h1 data-testid="headline">{HEADLINE}</h1>
        <p className="subhead" data-testid="subhead">{SUBHEAD}</p>
      </div>

      <p className="cta">
        {hasReplay && <ReplayButton />}
        <Link className={hasReplay ? "button secondary" : "button"} data-testid="try-it" to="/app">Try it</Link>
        {!hasReplay && <ReplayButton />}
      </p>

      <OutsideRoundLine />

      <div className="pay-cards">
        <PayCard
          id="plain-card"
          kind="in-public"
          title="Paying from Venus, in public"
          figure={<span className="clear-amount">{plain ? amount ?? (recorded || "…") : "80.00 U"}</span>}
          claim={plain ? `${plain.actor} paid ${plain.public.to}. Anyone can read this.${recorded ? ` Our record of ${plain.at.slice(0, 10)}: ${wait.record}.` : ""}` : "Anyone can read this."}
          foot={
            plain ? (
              <button className="quiet" onClick={() => openCard(plain.tx)}>What the explorer shows</button>
            ) : (
              <span className="example">An example, not a recorded payment.</span>
            )
          }
        />
        <PayCard
          id="float-card"
          kind="in-float"
          title="The same amount, paid in Float"
          figure={<SealedAmount size="large" />}
          claim={sealed ? `${sealed.actor} paid ${sealed.public.to}: sealed. The money stayed in Venus.` : `Ana pays Ben: sealed. ${LOCAL ? "Still on Venus." : "Still earning."}`}
          foot={
            sealed ? (
              <button className="quiet" onClick={() => openCard(sealed.tx)}>What the explorer shows</button>
            ) : (
              <span className="example">An illustration, not a recorded payment.</span>
            )
          }
        />
      </div>

      <p className="trust" data-testid="trust-line">{TRUST_LINE}</p>
      <NetLine />
      <AloneOrRound id="why-rounds" heading="h2" more={<a href={`${REPO}/blob/main/contracts/src/FloatPool.sol`} target="_blank" rel="noreferrer">Read the contract</a>} />
      <EarnedLine />
      <Demand />
      <p className="live-numbers" data-testid="live-numbers">
        {(LOCAL || rate.data !== undefined) && pool.data ? "Read from the chain just now. " : ""}Venus's supply rate: <b>{apr}</b>. In the Float pool:{" "}
        <b>{!d ? (LOCAL ? "no pool on this chain yet" : "no pool on testnet yet") : pool.data ? `${formatDollars(pool.data.poolValueDollarUnits)} U` : <Reading inline />}</b>.{" "}
        <Link to="/limits">All limits, and what happens when something fails</Link>
      </p>

      <footer>
        {addresses.map(([name, address]) => (
          <span key={name}>
            {name}{" "}
            {LOCAL ? <code>{address}</code> : <a href={addressUrl(address)} target="_blank" rel="noreferrer"><code>{address}</code></a>}
          </span>
        ))}
      </footer>
    </div>
    </Page>
  );
}
