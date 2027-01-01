// Public chain reads, refreshed on a timer. No indexer and no server.
import {
  abis, readMember, readMemberKinds, readPool, readPublicFacts, readRound, readRoundTxs, supplyAprPct, type Address, type Deployment, type Hash, type RoundView,
} from "@float/core";
import { notifyManager, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { TransactionReceiptNotFoundError } from "viem";
import { EVERY, LOCAL, pc, VENUS_VU } from "./env";
import { PRIVATE, useRouteState } from "./route";
import { checkOwnPending } from "./stores";

export const usePool = (d: Deployment | null) =>
  useQuery({ queryKey: ["pool", d?.pool], queryFn: () => readPool(pc, d!), enabled: !!d, refetchInterval: EVERY });

/** True while the page's chain reads fail, or the browser is offline. The pool is read on a timer, so it is also the heartbeat. */
export function useChainDown(d: Deployment | null): boolean {
  const pool = usePool(d);
  return !!d && (pool.isError || pool.failureCount > 1 || pool.fetchStatus === "paused");
}

const LAST_BLOCK = ["last-block"];
/**
 * The number of the last block that the node gave to this page, and a way to ask it again now. Never from viem's memory, and
 * on the timer of the other reads, so in private mode it rests with them during an action. Undefined before the first answer; while the node
 * is silent the last one stays.
 */
export function useLastBlock(): { block?: number; askAgain(): Promise<number> } {
  const { data, refetch } = useQuery({ queryKey: LAST_BLOCK, refetchInterval: EVERY, ...(PRIVATE && { retry: false }), queryFn: async () => Number(await pc.getBlockNumber({ cacheTime: 0 })) });
  const askAgain = useCallback(async () => (await refetch({ throwOnError: true })).data!, [refetch]);
  return { block: data, askAgain };
}

/** The block a transaction is in, and whether it was undone there. Asked until there is a receipt, then kept for good. */
export const useTxBlock = (hash?: Hash): { block: number; failed: boolean } | undefined =>
  useQuery({
    queryKey: ["tx-block", hash],
    enabled: !!hash,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchInterval: (q) => (q.state.data ? false : EVERY),
    queryFn: async () => {
      try {
        const { blockNumber, status } = await pc.getTransactionReceipt({ hash: hash! });
        return { block: Number(blockNumber), failed: status !== "success" };
      } catch (error) {
        if (error instanceof TransactionReceiptNotFoundError) return null; // not in a block that this node knows
        throw error;
      }
    },
  }).data ?? undefined;

/** What the app page reads to show who joined or left, how long a round has waited and, with a wallet, what it can do. */
const FIRST_READS = ["pool", "round", "older", "member", "facts", "handles", "ready-since", "chain-time"];
/** True while one of these reads, asked for by something on the page, has never been answered. */
export function useFirstReadMissing(): boolean {
  const cache = useQueryClient().getQueryCache();
  const subscribe = useCallback((changed: () => void) => cache.subscribe(notifyManager.batchCalls(changed)), [cache]);
  return useSyncExternalStore(subscribe, () => cache.getAll().some((q) => FIRST_READS.includes(q.queryKey[0] as string) && q.state.data === undefined && q.isActive()));
}

/**
 * In private mode the requests queue, so what nobody has asked for yet (rounds before the last three, usual times, a redeem's
 * receipt) waits until the first reads are answered, or until it is asked for with `readRest`. Always true in the direct mode.
 */
let rest = !PRIVATE;
const restWatchers = new Set<() => void>();
export function readRest() {
  rest = true;
  restWatchers.forEach((f) => f());
}
export function useRest(): boolean {
  if (!PRIVATE) return true; // fixed for the life of the page, so the hooks below never change their order
  const open = useSyncExternalStore((f) => (restWatchers.add(f), () => void restWatchers.delete(f)), () => rest);
  const ready = useRouteState().phase === "ready";
  const missing = useFirstReadMissing();
  const queries = useQueryClient();
  useEffect(() => {
    if (open || !ready || missing) return;
    // One answer leads to the next question, so not at once; and after the page's reading line, which waits one second.
    const over = setTimeout(() => {
      if (rest) return;
      readRest();
      void queries.invalidateQueries({ queryKey: ["round"], predicate: (q) => !!(q.state.data as RoundView | undefined)?.netRedeem });
    }, 1_500);
    return () => clearTimeout(over);
  }, [open, ready, missing, queries]);
  return open;
}

export const useLiveRate = (d: Deployment | null) =>
  useQuery({ queryKey: ["apr", d?.vToken], queryFn: () => supplyAprPct(pc, d?.vToken ?? VENUS_VU), refetchInterval: 30_000 });

/** Private mode shows a redeem's net from the round's own rate, "about", until there is time for its receipt. */
const roundQuery = (d: Deployment | null, id: number | undefined) => ({
  queryKey: ["round", d?.pool, id],
  queryFn: () => readRound(pc, d!, id!, { receipt: rest }),
  enabled: !!d && !!id,
  refetchInterval: EVERY,
});
export const useRound = (d: Deployment | null, id: number | undefined) => useQuery(roundQuery(d, id));

/** Seconds, by the chain's clock: a visitor's own may be wrong, and a round's times are the chain's. */
export const useChainTime = () =>
  useQuery({ queryKey: ["chain-time"], refetchInterval: EVERY, queryFn: async () => Number((await pc.getBlock()).timestamp) }).data;

/** How many rounds before the last two are looked at. docs/STATES.md says so too. */
const FAR_BACK = 60;
const paidUp = new Set<string>(); // nobody's money waits there, and nothing can be added to a closed round

/** One question to the node on the testnet; the local chain has no Multicall3 contract to put them together. */
const readAll = <T,>(contracts: { address: Address; abi: typeof abis.pool; functionName: string; args: readonly unknown[] }[]) =>
  (LOCAL ? Promise.all(contracts.map((c) => pc.readContract(c as never))) : pc.multicall({ contracts: contracts as never, allowFailure: false, batchSize: 16_384 })) as Promise<T[]>;

/** The two sealed amounts of one member in a round, as one text. Read before they are opened, so that an older amount never passes for a newer one. */
export const handlesOf = async (d: Deployment, round: number, who: Address) =>
  ((await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(round), who] })) as readonly Hash[]).join();

export type PendingHandles = Record<Address, { join?: Hash; exit?: Hash }>;
/**
 * The sealed amounts that wait in a round, for each member: what BscScan shows in their place. One question for the whole
 * round. A side without an amount is left out, and after the payout everybody is. Undefined until it is read.
 */
export const usePendingHandles = (d: Deployment | null, round: RoundView | undefined): PendingHandles | undefined =>
  useQuery({
    queryKey: ["pending-handles", d?.pool, round?.id, round?.state, round?.members],
    enabled: !!d && !!round,
    // Nothing comes back into a round that has paid out.
    refetchInterval: (q) => (round?.state !== "open" && q.state.data && !Object.keys(q.state.data).length ? false : EVERY),
    queryFn: async () => {
      const pairs = await readAll<readonly [Hash, Hash]>(round!.members.map((who) => ({ address: d!.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(round!.id), who] })));
      round!.members.forEach((who, i) => {
        if (pairs[i]!.some((h) => !/^0x0*$/.test(h))) checkOwnPending(d!.pool, round!.id, who, pairs[i]!.join());
      });
      const some = (h: Hash) => (/^0x0*$/.test(h) ? undefined : h);
      const found = round!.members.map((who, i) => [who, { join: some(pairs[i]![0]), exit: some(pairs[i]![1]) }] as const);
      return Object.fromEntries(found.filter(([, { join, exit }]) => join || exit)) as PendingHandles;
    },
  }).data;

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
      // Tens of rounds at once are 100 KB. Asked in the same moment, the small questions about the newest ones travel with them
      // through the mixnet and come back as late as they do.
      if (PRIVATE) await new Promise((after) => setTimeout(after, 1_000));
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
  const most = useRest() ? count : Math.min(count, 3);
  const ids = current ? Array.from({ length: Math.min(most, current) }, (_, i) => current - i) : [];
  return useQueries({
    queries: ids.map((id) => roundQuery(d, id)),
  }).flatMap((q) => (q.data ? [q.data] : []));
}

/** `acted`, `claimed`: there is a transaction for it. In private mode its hash is looked up when somebody asks for the receipt. */
export type MemberPart = { joined: boolean; left: boolean; acted: boolean; claimed: boolean; actionTx?: Hash };
async function readPart(d: Deployment, round: number, member: Address): Promise<MemberPart> {
  if (PRIVATE) {
    const { joined, left, lastActionBlock, claimedBlock } = await readMemberKinds(pc, d, round, member);
    return { joined, left, acted: lastActionBlock > 0n, claimed: claimedBlock > 0n };
  }
  const { joined, left, actionTx, claimTx } = await readMember(pc, d, round, member);
  return { joined, left, acted: !!actionTx, claimed: !!claimTx, actionTx };
}
export const memberQuery = (d: Deployment | null, round: number, member: Address) => ({
  queryKey: ["member", d?.pool, round, member],
  queryFn: () => readPart(d!, round, member),
  enabled: !!d,
  refetchInterval: EVERY * 2,
});
export const useMember = (d: Deployment, round: number, member: Address) => useQuery(memberQuery(d, round, member));

export const useRoundTxs = (d: Deployment, round: RoundView) =>
  useQuery({ queryKey: ["round-txs", d.pool, round.id, round.state], queryFn: () => readRoundTxs(pc, d, round.id), enabled: !PRIVATE && round.state !== "open" });

export const usePublicFacts = (d: Deployment | null, who: Address | undefined) =>
  useQuery({ queryKey: ["facts", d?.pool, who], queryFn: () => readPublicFacts(pc, d!, who!), enabled: !!d && !!who, refetchInterval: EVERY });
