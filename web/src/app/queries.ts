// Public chain reads, refreshed on a timer. No indexer and no server.
import {
  readMember, readPool, readPublicFacts, readRound, readRoundTxs, supplyAprPct, type Address, type Deployment, type RoundView,
} from "@float/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { LOCAL, pc, VENUS_VU } from "./env";

const EVERY = LOCAL ? 1500 : 6000;

export const usePool = (d: Deployment | null) =>
  useQuery({ queryKey: ["pool", d?.pool], queryFn: () => readPool(pc, d!), enabled: !!d, refetchInterval: EVERY });

/** True while the page's chain reads fail, or the browser is offline. The pool is read on a timer, so it is also the heartbeat. */
export function useChainDown(d: Deployment | null): boolean {
  const pool = usePool(d);
  return !!d && (pool.isError || pool.failureCount > 1 || pool.fetchStatus === "paused");
}

export const useLiveRate = (d: Deployment | null) =>
  useQuery({ queryKey: ["apr", d?.vToken], queryFn: () => supplyAprPct(pc, d?.vToken ?? VENUS_VU), refetchInterval: 30_000 });

export const useRound = (d: Deployment | null, id: number | undefined) =>
  useQuery({
    queryKey: ["round", d?.pool, id],
    queryFn: () => readRound(pc, d!, id!),
    enabled: !!d && !!id,
    refetchInterval: EVERY,
  });

/** The newest rounds, current one first. */
export function useRecentRounds(d: Deployment | null, current: number | undefined, count = 6): RoundView[] {
  const ids = current ? Array.from({ length: Math.min(count, current) }, (_, i) => current - i) : [];
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ["round", d?.pool, id],
      queryFn: () => readRound(pc, d!, id),
      enabled: !!d,
      refetchInterval: EVERY,
    })),
  }).flatMap((q) => (q.data ? [q.data] : []));
}

export const useMember = (d: Deployment, round: number, member: Address) =>
  useQuery({ queryKey: ["member", d.pool, round, member], queryFn: () => readMember(pc, d, round, member), refetchInterval: EVERY * 2 });

export const useRoundTxs = (d: Deployment, round: RoundView) =>
  useQuery({ queryKey: ["round-txs", d.pool, round.id, round.state], queryFn: () => readRoundTxs(pc, d, round.id), enabled: round.state !== "open" });

export const usePublicFacts = (d: Deployment | null, who: Address | undefined) =>
  useQuery({ queryKey: ["facts", d?.pool, who], queryFn: () => readPublicFacts(pc, d!, who!), enabled: !!d && !!who, refetchInterval: EVERY });
