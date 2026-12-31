// The open round and the one before it, and whether this wallet is in them.
import type { Deployment, RoundView } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useBorrowedSeat } from "./company";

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
