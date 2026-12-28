// Public chain reads, refreshed on a timer. No indexer and no server.
import {
  abis, readMember, readPool, readPublicFacts, readRound, readRoundTxs, supplyAprPct, type Address, type Deployment, type RoundView,
} from "@float/core";
import { notifyManager, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { EVERY, LOCAL, pc, VENUS_VU } from "./env";

export const usePool = (d: Deployment | null) =>
  useQuery({ queryKey: ["pool", d?.pool], queryFn: () => readPool(pc, d!), enabled: !!d, refetchInterval: EVERY });

/** True while the page's chain reads fail, or the browser is offline. The pool is read on a timer, so it is also the heartbeat. */
export function useChainDown(d: Deployment | null): boolean {
  const pool = usePool(d);
  return !!d && (pool.isError || pool.failureCount > 1 || pool.fetchStatus === "paused");
}

/** What the app page reads to show who joined or left and, with a wallet, what it can do. */
const FIRST_READS = ["pool", "round", "older", "member", "facts", "handles"];
/** True while one of these reads, asked for by something on the page, has never been answered. */
export function useFirstReadMissing(): boolean {
  const cache = useQueryClient().getQueryCache();
  const subscribe = useCallback((changed: () => void) => cache.subscribe(notifyManager.batchCalls(changed)), [cache]);
  return useSyncExternalStore(subscribe, () => cache.getAll().some((q) => FIRST_READS.includes(q.queryKey[0] as string) && q.state.data === undefined && q.isActive()));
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

/** How many rounds before the last two are looked at. docs/STATES.md says so too. */
const FAR_BACK = 60;
const paidUp = new Set<string>(); // nobody's money waits there, and nothing can be added to a closed round

/** One question to the node on the testnet; the local chain has no Multicall3 contract to put them together. */
const readAll = <T,>(contracts: { address: Address; abi: typeof abis.pool; functionName: string; args: readonly unknown[] }[]) =>
  (LOCAL ? Promise.all(contracts.map((c) => pc.readContract(c as never))) : pc.multicall({ contracts: contracts as never, allowFailure: false, batchSize: 16_384 })) as Promise<T[]>;

/** `unpaid`: whose money is still in it. `settledAt`: when it was settled, by the chain's clock. */
export type OlderRound = { round: RoundView; unpaid: Address[]; settledAt?: number };

/**
 * Rounds before the last two that still hold somebody's money: refused by Venus, say, and waiting while newer rounds pass
 * them. Asked round by round, because the page has no list of its own. Undefined until it is known.
 */
export function useOlderRounds(d: Deployment | null, current: number | undefined): OlderRound[] | undefined {
  const { data } = useQuery({
    queryKey: ["older", d?.pool, current],
    enabled: !!d && !!current && current > 2,
    refetchInterval: EVERY * 2,
    placeholderData: (before) => before,
    queryFn: async () => {
      const ask = <T,>(functionName: string, list: readonly unknown[][]) => readAll<T>(list.map((args) => ({ address: d!.pool, abi: abis.pool, functionName, args })));
      const key = (id: number) => `${d!.pool}:${id}`;
      const ids = Array.from({ length: Math.min(FAR_BACK, current! - 2) }, (_, i) => current! - 2 - i).filter((id) => !paidUp.has(key(id)));
      const members = await ask<readonly Address[]>("membersOf", ids.map((id) => [BigInt(id)]));
      const seats = ids.flatMap((id, i) => members[i]!.map((who) => ({ id, who })));
      const pending = await ask<readonly string[]>("pendingOf", seats.map(({ id, who }) => [BigInt(id), who]));
      const waiting = seats.filter((_, i) => pending[i]!.some((h) => !/^0x0*$/.test(h)));
      const found = ids.filter((id) => waiting.some((w) => w.id === id));
      for (const id of ids) if (!found.includes(id)) paidUp.add(key(id));
      return Promise.all(
        found.map(async (id): Promise<OlderRound> => {
          const round = await readRound(pc, d!, id);
          const settledAt = round.settledBlock ? Number((await pc.getBlock({ blockNumber: BigInt(round.settledBlock) })).timestamp) : undefined;
          return { round, unpaid: waiting.filter((w) => w.id === id).map((w) => w.who), settledAt };
        }),
      );
    },
  });
  return current && current <= 2 ? [] : data;
}

/**
 * When the newest of the members last acted in an open round that has enough of them, by the chain's clock. Undefined for any
 * other round, and until it is read.
 */
export function useReadySince(d: Deployment | null, round: RoundView | undefined, minMembers: number | undefined): number | undefined {
  const ready = !!d && round?.state === "open" && minMembers !== undefined && round.members.length >= minMembers;
  const { data } = useQuery({
    queryKey: ["ready-since", d?.pool, round?.id, round?.members],
    enabled: ready,
    refetchInterval: EVERY * 2,
    queryFn: async () => {
      const seats = await readAll<readonly [number, bigint, bigint]>(round!.members.map((who) => ({ address: d!.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(round!.id), who] })));
      const newest = seats.reduce((max, [, lastActionBlock]) => (lastActionBlock > max ? lastActionBlock : max), 0n);
      return Number((await pc.getBlock({ blockNumber: newest })).timestamp);
    },
  });
  return ready ? data : undefined;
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
