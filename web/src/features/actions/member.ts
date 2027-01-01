// What this browser remembers about its own signer: payments sent, joins, the last amounts moved, and a half-finished
// cash-out or public exit so a refresh can resume it. Local storage only; nothing here comes from or goes to a server.
import type { Address, Hash } from "@float/core";
import { useMemo, useSyncExternalStore } from "react";
import { CHAIN_ID } from "../../app/env";

/** Amounts are decimal strings: JSON has no bigint. `dollarUnits`: what was asked for. `moved`: what the transaction moved, read back from the chain; absent until it is. `rate`: Venus's, then. */
export type Payment = { hash: Hash; to: Address; dollarUnits: string; at: string; rate?: string; moved?: string };
/** `tx`: the first step, kept from the moment it is sent. Its receipt has the `requestId`. `notFound`: the chain did not have it when it was last looked for. */
export type Unfinished = { kind: "cashOut" | "publicExit"; tx?: Hash; /** Of `tx`: what takes its place in the wallet has the same. */ nonce?: number; requestId?: Hash; dollarUnits: string; notFound?: boolean };
export type MemberRecord = {
  payments: Payment[];
  /** By round id. Cleared when the member leaves with everything. */
  joins: Record<string, { dollarUnits: string; at: string; tx: Hash }>;
  lastJoin?: string;
  lastExit?: string;
  unfinished?: Unfinished;
  /** The record as it was before a leave, so taking it back restores it. */
  beforeLeave?: { round: number } & Pick<MemberRecord, "joins" | "lastExit">;
};

const EMPTY: MemberRecord = { payments: [], joins: {} };
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const keyOf = (pool: Address, who: Address) => `float.member.${CHAIN_ID}.${pool}.${who}`.toLowerCase();

function parse(raw: string | null): MemberRecord {
  try {
    return { ...EMPTY, ...(JSON.parse(raw ?? "{}") as Partial<MemberRecord>) };
  } catch {
    return EMPTY;
  }
}

export const readRecord = (pool: Address, who: Address) => parse(localStorage.getItem(keyOf(pool, who)));

export function updateRecord(pool: Address, who: Address, change: (r: MemberRecord) => Partial<MemberRecord>) {
  const now = readRecord(pool, who);
  localStorage.setItem(keyOf(pool, who), JSON.stringify({ ...now, ...change(now) }));
  listeners.forEach((f) => f());
}

export function useRecord(pool: Address | undefined, who: Address | undefined): MemberRecord {
  const raw = useSyncExternalStore(subscribe, () => (pool && who ? localStorage.getItem(keyOf(pool, who)) : null));
  return useMemo(() => parse(raw), [raw]);
}
