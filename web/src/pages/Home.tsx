// Two cards of one shape: the same payment on Venus in public, and in Float.
import { addressUrl, explainTx, formatDollars, type Address, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useOpenCard } from "../app/card";
import { bundledRuns } from "../app/cast";
import { LOCAL, shownDeployment, pc, TEST_U, VENUS_VU } from "../app/env";
import { useLiveRate, usePool } from "../app/queries";
import { HEADLINE, TRUST_LINE } from "../app/copy";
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

function PayCard(props: { id: string; kind: string; title: string; figure: ReactNode; claim: ReactNode; live: ReactNode; foot: ReactNode }) {
  return (
    <article className={`pay-card ${props.kind}`} data-testid={props.id}>
      <h2>{props.title}</h2>
      <div className="pay-figure">{props.figure}</div>
      <p className="pay-claim">{props.claim}</p>
      <p className="pay-live">{props.live}</p>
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
        <NetLine />
        <p className="trust" data-testid="trust-line">{TRUST_LINE}</p>
      </div>
      <p className="subline" data-testid="subline">
        Pool dollars into Venus, earn its interest, pay each other. Joins and exits cancel out inside the pool. In a
        round, Venus only sees the difference.
      </p>

      <div className="pay-cards">
        <PayCard
          id="plain-card"
          kind="in-public"
          title="Paying from Venus, in public"
          figure={<span className="clear-amount">{plain.amount ?? "80.00 U"}</span>}
          claim={plain.found ? "Plain Co. paid a colleague. Anyone can read this." : "Anyone can read this."}
          live={<>Venus's supply rate today: <b>{apr}</b>.</>}
          foot={
            plain.found ? (
              <button className="quiet" onClick={() => openCard(plain.found!.tx)}>What the explorer shows</button>
            ) : (
              <span className="example">An example amount, not a recorded payment.</span>
            )
          }
        />
        <PayCard
          id="float-card"
          kind="in-float"
          title="The same payment in Float"
          figure={<SealedAmount size="large" />}
          claim={sealedPay ? "Ana paid Ben: sealed. Still earning." : "Ana pays Ben: sealed. Still earning."}
          live={
            <>
              In the pool right now:{" "}
              <b>{!d ? LOCAL ? "no pool on this chain yet" : "no pool on testnet yet" : pool.data ? `${formatDollars(pool.data.poolValueDollarUnits)} U` : <Reading text="reading…" />}</b>
            </>
          }
          foot={
            sealedPay ? (
              <button className="quiet" onClick={() => openCard(sealedPay.tx)}>What the explorer shows</button>
            ) : (
              <span className="example">An illustration, not a recorded payment.</span>
            )
          }
        />
      </div>

      <p className="one-pool">One pool for any team. Teammates and strangers share rounds; more independent members hide you better.</p>

      <p className="cta">
        {hasReplay && <ReplayButton />}
        <Link className={hasReplay ? "button secondary" : "button"} data-testid="try-it" to="/app">Try it</Link>
        {!hasReplay && <ReplayButton />}
      </p>

      <figure className="quote" data-testid="user-quote">
        <blockquote>
          “I get paid in crypto. My colleagues don't know how much I earn. If any of them discovered the address I'm paid
          into, they'd know my salary.”
        </blockquote>
        <figcaption>
          <a href="https://news.ycombinator.com/item?id=32816517" target="_blank" rel="noreferrer">nevi-me on Hacker News, 12 September 2022</a>
        </figcaption>
      </figure>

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
