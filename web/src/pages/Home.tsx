// Two cards of one shape: the same payment on Venus in public, and in Float.
import { addressUrl, explainTx, formatDollars, type Address, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useOpenCard } from "../app/card";
import { bundledRuns } from "../app/cast";
import { LOCAL, shownDeployment, pc, TEST_U, VENUS_VU } from "../app/env";
import { useLiveRate, usePool } from "../app/queries";
import { HEADLINE, SUBHEAD, TRUST_LINE } from "../app/copy";
import { Demand } from "../components/Demand";
import { NetLine } from "../components/NetLine";
import { hasReplay, ReplayButton } from "../components/ReplayLink";
import { Reading } from "../components/Reading";
import { SealedAmount } from "../components/SealedAmount";

/** A recorded payment of one kind from the bundled run files, if there is one. */
function recorded(kind: "plainPay" | "pay") {
  for (const run of bundledRuns) {
    const step = run.steps.find((s) => s.kind === kind && s.tx && s.expectStatus === "success");
    if (step) return { tx: step.tx as Hash, deployment: run.deployment };
  }
  return null;
}

/** The public payment's amount, read from its receipt. */
function usePublicAmount() {
  const found = recorded("plainPay");
  const amount = useQuery({
    queryKey: ["plain-payment", found?.tx],
    enabled: !!found,
    queryFn: async () => {
      const card = await explainTx(pc, found!.deployment, found!.tx);
      const row = card?.rows.find((r) => r.amount.kind === "clear" && r.amount.text.endsWith(" U"));
      return row?.amount.kind === "clear" ? row.amount.text : null;
    },
  }).data;
  return { found, amount };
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
  const plain = usePublicAmount();
  const sealedPay = recorded("pay");
  const apr = LOCAL ? "not modelled on the local mock" : rate.data === undefined ? <Reading text="reading…" /> : `${rate.data.toFixed(2)}% a year`;
  const addresses: [string, Address][] = d
    ? [["Float pool", d.pool], ["Private dollars", d.dollars], ["Pool balance", d.shares], ["Venus vU market", d.vToken]]
    : [["Venus vU market", VENUS_VU], ["Test dollar contract", TEST_U]];

  return (
    <main className="home">
      <div className="lead">
        <h1 data-testid="headline">{HEADLINE}</h1>
        <p className="subhead" data-testid="subhead">{SUBHEAD}</p>
      </div>

      <p className="cta">
        {hasReplay && <ReplayButton />}
        <Link className={hasReplay ? "button secondary" : "button"} data-testid="try-it" to="/app">Try it</Link>
        {!hasReplay && <ReplayButton />}
      </p>

      <div className="pay-cards">
        <PayCard
          id="plain-card"
          kind="in-public"
          title="Paying from Venus, in public"
          figure={<span className="clear-amount">{plain.amount ?? "80.00 U"}</span>}
          claim={plain.found ? "Plain Co. paid a colleague. Anyone can read this." : "Anyone can read this."}
          foot={
            plain.found ? (
              <button className="quiet" onClick={() => openCard(plain.found!.tx)}>What the explorer shows</button>
            ) : (
              <span className="example">An example, not a recorded payment.</span>
            )
          }
        />
        <PayCard
          id="float-card"
          kind="in-float"
          title="The same payment in Float"
          figure={<SealedAmount size="large" />}
          claim={sealedPay ? "Ana paid Ben: sealed. Still earning." : `Ana pays Ben: sealed. ${LOCAL ? "Still on Venus." : "Still earning."}`}
          foot={
            sealedPay ? (
              <button className="quiet" onClick={() => openCard(sealedPay.tx)}>What the explorer shows</button>
            ) : (
              <span className="example">An illustration, not a recorded payment.</span>
            )
          }
        />
      </div>

      <NetLine />
      <p className="trust" data-testid="trust-line">{TRUST_LINE}</p>
      <Demand />
      <p className="live-numbers" data-testid="live-numbers">
        Read from the chain just now. Venus's supply rate: <b>{apr}</b>. In the Float pool:{" "}
        <b>{!d ? (LOCAL ? "no pool on this chain yet" : "no pool on testnet yet") : pool.data ? `${formatDollars(pool.data.poolValueDollarUnits)} U` : <Reading text="reading…" />}</b>.{" "}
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
    </main>
  );
}
