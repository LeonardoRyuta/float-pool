// Why there are rounds, shown by two recorded transactions of ours: one wallet leaves alone, another leaves in a round.
// Every name, figure and day comes from the run files. Nothing here is read from the chain, so nothing here says so; the
// explorer card behind each button reads the receipt.
import { formatDollars, type EvidenceStep, type Hash } from "@float/core";
import type { ReactNode } from "react";
import { useOpenCard } from "../app/card";
import { bundledRuns, byLead } from "../app/cast";
import { HOW_ENCRYPTED, WHY_A_ROUND, WHY_A_ROUND_SHORT } from "../app/copy";
import { Fold } from "./Fold";
import { SealedAmount } from "./SealedAmount";
import "./AloneOrRound.css";

/** The two transactions, or null while one of them has no recorded run (the local mock build has none). */
function recorded() {
  const runs = (kind: string) => bundledRuns.filter((r) => r.name.startsWith(`${kind}-`)).sort(byLead);
  const sent = (s: EvidenceStep) => !!s.tx && s.expectStatus === "success";
  const alone = runs("publicexit").flatMap((r) => r.steps).find((s) => sent(s) && s.kind === "publicExitRedeem" && s.public.exitDollarUnits);
  for (const run of runs("netted")) {
    const leave = run.steps.find((s) => sent(s) && s.kind === "leave");
    const round = run.rounds.find((r) => r.id === leave?.round && r.settleTx && r.direction === "supply"); // the net of a supply is in dollars
    if (alone && leave && round) return { alone, leave, net: round.net };
  }
  return null;
}

const day = (s: EvidenceStep) => new Date(s.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Card(p: { id: string; title: string; figure: ReactNode; claim: string; step: EvidenceStep }) {
  const openCard = useOpenCard();
  return (
    <article className="way-card" data-testid={p.id}>
      <h3>{p.title}</h3>
      <div className="way-figure">{p.figure}</div>
      <p className="way-claim">{p.claim}</p>
      <button className="quiet" onClick={() => openCard(p.step.tx as Hash)}>See {p.step.actor}'s transaction</button>
    </article>
  );
}

/** `heading`: h2 on a page, h3 inside a card that has an h2 of its own. `more`: goes behind "How", after the paragraph. */
export function AloneOrRound({ id, heading: Heading, more }: { id: string; heading: "h2" | "h3"; more?: ReactNode }) {
  const found = recorded();
  return (
    <section className="ways" data-testid={id}>
      <Heading>Why a round?</Heading>
      <p>{WHY_A_ROUND_SHORT}</p>
      {found && (
        <>
          <div className="way-cards">
            <Card id="left-alone" title={`${found.alone.actor} left alone`} step={found.alone}
              figure={<b className="way-amount">{formatDollars(BigInt(found.alone.public.exitDollarUnits!))} U</b>} claim="Anyone can read it." />
            <Card id="left-in-round" title={`${found.leave.actor} left in a round`} step={found.leave}
              figure={<SealedAmount />} claim={`Venus saw the net, ${formatDollars(BigInt(found.net))} U.`} />
          </div>
          <p className="disclosed" data-testid="ways-label">
            Recorded on BSC testnet: {found.alone.actor} on {day(found.alone)}, {found.leave.actor} on {day(found.leave)}. Both are test wallets of ours.
          </p>
        </>
      )}
      <Fold title="How" id={`${id}-how`}>
        <p>{WHY_A_ROUND} {HOW_ENCRYPTED} {more}</p>
      </Fold>
    </section>
  );
}
