// What stands behind the page of a round: receipts, the steps, whose wallets are in it and why that matters, the two totals, and
// how long rounds take. For reading: the buttons are on the round's own page.
import { Link } from "react-router-dom";
import { shownDeployment } from "../app/env";
import { paths, roundPath } from "../app/paths";
import { usePool, useRound } from "../app/queries";
import { Reading } from "../components/Reading";
import { RoundPanel } from "../components/RoundPanel";
import { RoundById } from "../features/round/page";
import { StillReading } from "../features/wallets/still-reading";
import { Page } from "../ui";
import { useRoundId } from "./Round";
import "./app.css";

function Details({ id }: { id: number }) {
  const d = shownDeployment();
  const pool = usePool(d).data;
  const round = useRound(d, pool && id <= pool.currentRound ? id : undefined).data;
  if (d && pool && id > pool.currentRound) return <RoundById d={d} id={id} />; // says that there is none
  return d && pool && round ? <RoundPanel d={d} round={round} pool={pool} reading /> : <p><Reading /></p>;
}

export function RoundDetailsPage() {
  const id = useRoundId();
  // What the line names is about the last two rounds: beside an older one it would name parts that are on the page.
  const current = usePool(shownDeployment()).data?.currentRound;
  return (
    <Page cover="slim" title="Round">
      <div className="you">
        {(!current || !id || id >= current - 1) && <StillReading />}
        <p><Link to={id ? roundPath(id) : paths.round} data-testid="round-back">See the round</Link></p>
        {id && <Details id={id} />}
        <p><Link to={paths.outside}>What an outsider sees</Link></p>
      </div>
    </Page>
  );
}
