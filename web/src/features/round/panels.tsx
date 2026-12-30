// Which rounds a page shows, and which first: the last two, and older ones that still hold somebody's money.
import type { Deployment, RoundView } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { captureMode } from "../../app/env";
import { usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Reading } from "../../components/Reading";
import { RoundPanel } from "../../components/RoundPanel";
import { useBorrowedSeat } from "./company";
import { useOlder } from "./facts";

/** A settlement changes the pool's total and the recent times: read them at once, not at their next turn. */
export function useReadAfterSettlement(...lastTwo: (RoundView | undefined)[]) {
  const queries = useQueryClient();
  const settled = lastTwo.find((r) => r?.state === "settled")?.id;
  useEffect(() => {
    if (settled) for (const key of ["pool", "round-times"]) void queries.invalidateQueries({ queryKey: [key] });
  }, [settled, queries]);
}

export function useLastRounds(d: Deployment | null) {
  const { signer } = useSigner();
  const pool = usePool(d);
  const current = useRound(d, pool.data?.currentRound);
  const previous = useRound(d, pool.data && pool.data.currentRound > 1 ? pool.data.currentRound - 1 : undefined);
  useReadAfterSettlement(current.data, previous.data);
  const borrowed = useBorrowedSeat();
  const isIn = (r: RoundView | undefined) => !!r?.members.some((m) => m.toLowerCase() === signer?.address.toLowerCase());
  // Somebody else may have used this guest wallet in the last round: once that is over, it says nothing about this visitor,
  // who is shown the open round first, also after a payment.
  const previousOver = previous.data?.state === "settled" || !!previous.data?.rescued;
  return {
    pool: pool.data, current: current.data, previous: previous.data, previousOver,
    inCurrent: isIn(current.data),
    inLast: isIn(previous.data) && !(borrowed && previousOver),
  };
}

export function RoundPanels({ d }: { d: Deployment }) {
  const { pool, current, previous, previousOver, inCurrent, inLast } = useLastRounds(d);
  // First whatever concerns you or still waits: a closed round before the new one, and a settled one while the new one is
  // empty or you are only in the old one. Right after a close the answer for it may still say "open"; it is waiting.
  const newFirst = previousOver && !!current?.members.length && (inCurrent || !inLast);
  const rounds = (newFirst ? [current, previous] : [previous, current]).filter((r): r is RoundView => !!r);
  // Older ones that still hold somebody's money stay on the page until it is paid out: anyone can finish them.
  const older = (useOlder(d) ?? []).filter((r) => (r.mine || !captureMode()) && !rounds.some((x) => x.id === r.id));
  if (!pool) return <p><Reading /></p>;
  return (
    <>
      {rounds.map((r) => <RoundPanel key={r.id} d={d} round={r} pool={pool} aside={newFirst && r === previous} />)}
      {older.map(({ round: r }) => <RoundPanel key={r.id} d={d} round={r} pool={pool} />)}
    </>
  );
}
