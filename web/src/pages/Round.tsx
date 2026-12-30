import { useParams } from "react-router-dom";
import { shownDeployment } from "../app/env";
import { usePool, useRound } from "../app/queries";
import { Reading } from "../components/Reading";
import { RoundPanel } from "../components/RoundPanel";
import { NoCompany } from "../features/round/company";
import { NextStep } from "../features/round/next";
import { RoundPanels } from "../features/round/panels";
import { Page } from "../ui";
import "./app.css";

/** The round in the address, or undefined for the newest ones. */
export const useRoundId = () => {
  const { id } = useParams();
  return id && /^[1-9]\d{0,8}$/.test(id) ? Number(id) : undefined;
};

/** One round, as long as the pool has it. */
export function OneRound({ id }: { id: number }) {
  const d = shownDeployment();
  const pool = usePool(d).data;
  const round = useRound(d, pool && id <= pool.currentRound ? id : undefined).data;
  if (!d || !pool) return <p><Reading /></p>;
  if (id > pool.currentRound) return <RoundPanels d={d} />;
  return round ? <RoundPanel d={d} round={round} pool={pool} /> : <p><Reading /></p>;
}

export function RoundPage() {
  const d = shownDeployment();
  const id = useRoundId();
  return (
    <Page title="Round">
      <div className="you">
        {d && <NoCompany d={d} />}
        {d && <NextStep d={d} />}
        {id ? <OneRound id={id} /> : d && <RoundPanels d={d} />}
      </div>
    </Page>
  );
}
