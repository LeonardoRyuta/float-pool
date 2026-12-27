// Public chain reads, refreshed on a timer. No indexer and no server.
import {
  abis, readMember, readPool, readPublicFacts, readRound, readRoundTxs, supplyAprPct, type Address, type Deployment, type RoundView,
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

/** Seconds, by the chain's clock: a visitor's own may be wrong, and a round's times are the chain's. */
export const useChainTime = () =>
  useQuery({ queryKey: ["chain-time"], refetchInterval: EVERY, queryFn: async () => Number((await pc.getBlock()).timestamp) }).data;

const FAR_BACK = 60;
const settledUp = new Set<string>(); // nothing of this wallet's waits there, and nothing can be added to a closed round

/**
 * Rounds before the last two that still hold this wallet's money: refused by Venus, say, and waiting for their rescue
 * while newer rounds pass them. Asked round by round, because the page of another browser has no list of its own.
 */
export function useStuckRounds(d: Deployment | null, who: Address | undefined, current: number | undefined): RoundView[] {
  return useQuery({
    queryKey: ["stuck", d?.pool, who, current],
    enabled: !!d && !!who && !!current && current > 2,
    refetchInterval: EVERY * 2,
    placeholderData: (before, query) => (query?.queryKey[2] === who ? before : undefined),
    queryFn: async () => {
      const key = (id: number) => `${d!.pool}:${who}:${id}`;
      const ids = Array.from({ length: Math.min(FAR_BACK, current! - 2) }, (_, i) => current! - 2 - i).filter((id) => !settledUp.has(key(id)));
      const found: RoundView[] = [];
      for (let i = 0; i < ids.length; i += 10)
        await Promise.all(
          ids.slice(i, i + 10).map(async (id) => {
            const handles = await pc.readContract({ address: d!.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(id), who!] });
            if (handles.every((h) => /^0x0*$/.test(h))) settledUp.add(key(id));
            else found.push(await readRound(pc, d!, id));
          }),
        );
      return found.sort((a, b) => b.id - a.id);
    },
  }).data ?? [];
}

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
