// What the first page leaves out, in six short parts, with a link to everything that is told in full elsewhere.
import { addressUrl, explainTx, formatDollars, type Address } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useOpenCard } from "../app/card";
import { useSeen } from "../app/cast";
import { SUBHEAD, TRUST_LINE } from "../app/copy";
import { LOCAL, pc, REPO, shownDeployment, TEST_U, VENUS_VU } from "../app/env";
import { paths, roundPath } from "../app/paths";
import { useLiveRate, usePool } from "../app/queries";
import { AloneOrRound } from "../components/AloneOrRound";
import { DecryptTable } from "../components/DecryptTable";
import { Demand } from "../components/Demand";
import { EarnedLine } from "../components/EarnedLine";
import { NetLine } from "../components/NetLine";
import { Reading, useWaiting } from "../components/Reading";
import { ReplayHint } from "../components/ReplayLink";
import { More, Page } from "../ui";
import { recordedPayments } from "./Home";
import "./home.css";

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

/** A payment of ours made in public, from Venus, of the same amount as the sealed one on the first page. */
function PublicCard() {
  const openCard = useOpenCard();
  const { plain } = recordedPayments();
  const amount = usePublicAmount(plain);
  // With no answer from the chain the card keeps the figure of the recorded run, and says that it does.
  const wait = useWaiting();
  const recorded = wait.late && !amount && plain?.public.paidDollarUnits ? `${formatDollars(BigInt(plain.public.paidDollarUnits))} U` : "";
  useSeen(plain ? true : undefined);
  return (
    <article className="pay-card" data-testid="plain-card">
      <h3>Paying from Venus, in public</h3>
      <div className="pay-figure"><span className="clear-amount">{plain ? amount ?? (recorded || "…") : "80.00 U"}</span></div>
      <p className="pay-claim">{plain ? `${plain.actor} paid ${plain.public.to}. Anyone can read this.${recorded ? ` Our record of ${plain.at.slice(0, 10)}: ${wait.record}.` : ""}` : "Anyone can read this."}</p>
      {plain ? (
        <button className="quiet" onClick={() => openCard(plain.tx)}>What the explorer shows</button>
      ) : (
        <span className="example">An example, not a recorded payment.</span>
      )}
    </article>
  );
}

/** Read from the chain, and said to be missing where the chain has not said it. */
function Market() {
  const d = shownDeployment();
  const pool = usePool(d);
  const rate = useLiveRate(d);
  const apr = LOCAL ? "not modelled on the local mock" : rate.data === undefined ? <Reading inline /> : `${rate.data.toFixed(2)}% a year`;
  return (
    <p className="live-numbers" data-testid="live-numbers">
      {(LOCAL || rate.data !== undefined) && pool.data ? "Read from the chain just now. " : ""}Venus's supply rate: <b>{apr}</b>. In the Float pool:{" "}
      <b>{!d ? (LOCAL ? "no pool on this chain yet" : "no pool on testnet yet") : pool.data ? `${formatDollars(pool.data.poolValueDollarUnits)} U` : <Reading inline />}</b>.
    </p>
  );
}

function Contracts() {
  const d = shownDeployment();
  const all: [string, Address][] = d
    ? [["Float pool", d.pool], ["Private dollars", d.dollars], ["Pool balance", d.shares], ["Venus vU market", d.vToken], ["Test dollar contract", d.underlying]]
    : [["Venus vU market", VENUS_VU], ["Test dollar contract", TEST_U]];
  return (
    <ul className="how-contracts" data-testid="how-contracts">
      {all.map(([name, address]) => (
        <li key={name}>
          <span>{name}</span>{" "}
          {LOCAL ? <code>{address}</code> : <a href={addressUrl(address)} target="_blank" rel="noreferrer"><code>{address}</code></a>}
        </li>
      ))}
    </ul>
  );
}

const doc = (path: string) => `${REPO}/blob/main/${path}`;

export function HowPage() {
  const round = usePool(shownDeployment()).data?.currentRound;
  return (
    <Page cover="slim" title="How this works">
      <div className="home how">
        <p className="subhead" data-testid="subhead">{SUBHEAD}</p>

        <section data-testid="how-public">
          <h2>What stays public</h2>
          <p>Who pays whom, and when, is public too. Two seats of three can work out the third.</p>
          <PublicCard />
          <p className="how-links">
            <Link to={paths.outside}>What an outsider sees</Link>
            <a href={doc("docs/PRIVACY.md#what-can-be-worked-out")} target="_blank" rel="noreferrer">What can be worked out</a>
          </p>
        </section>

        <section data-testid="how-rounds">
          <AloneOrRound id="why-rounds" heading="h2" more={<a href={doc("contracts/src/FloatPool.sol")} target="_blank" rel="noreferrer">Read the contract</a>} />
          <NetLine />
          <EarnedLine />
          <Market />
          {round !== undefined && <p><Link to={roundPath(round, true)} data-testid="how-round">Technical details of round {round}</Link></p>}
        </section>

        <section data-testid="how-read">
          <h2>Who can read what</h2>
          <p>
            To check a payment, press "Who can open this?" on its page: it asks Zama's access list, on the chain, about both sides and
            any address you type. A contract on the list can compute with the amount but has no key to open it. The list does not say
            what can be worked out from public figures.
          </p>
          <More title="A round's amounts, and value by value">
          <p>
            In a round's result only the net is read from the chain. The amounts in and out are a member's own read, or amounts we chose
            and gave to the page. "Worth now" on a received payment is today's worth of the pool shares that arrived, not the amount
            that was sent.
          </p>
          <DecryptTable />
          </More>
        </section>

        <section data-testid="how-wrong">
          <h2>What can go wrong</h2>
          <p className="trust" data-testid="trust-line">{TRUST_LINE}</p>
          <p><Link to={paths.limits}>All limits, and what happens when something fails</Link></p>
        </section>

        <section data-testid="how-network">
          <h2>Private network</h2>
          <p>
            Off by default. With it on, the chain's nodes and Zama's relayer see the address of a Nym exit instead of yours. They still see
            which wallet asks for what. No round has been closed or settled through the mixnet yet.
          </p>
          <More title="If you type the address yourself">
            <p>
              Typing <code>?route=nym</code> over an open direct page does not wait: requests of that page can still end afterwards, and
              they can carry the address of a wallet in use. So use the button, or type the address into a new tab.
            </p>
          </More>
          <p className="how-links">
            <Link to={paths.network}>Turn it on, or see where it stands</Link>
            <Link to={paths.networkDetails}>What this hides, what it does not, and where this page's requests went</Link>
          </p>
        </section>

        <section data-testid="how-check">
          <h2>Check it yourself</h2>
          <ReplayHint after="and check it against the chain yourself." />
          <p className="how-links">
            <a href={`${REPO}#what-other-projects-do-and-what-float-does`} target="_blank" rel="noreferrer">What other projects do, and what Float does</a>
          </p>
          <Contracts />
        </section>

        <Demand />
      </div>
    </Page>
  );
}
