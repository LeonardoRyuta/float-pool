// Two small stores other features write to.
// Activity: the transactions this signer sent from this browser (everyone else's are found from chain breadcrumbs).
// Own amounts: a member's own decrypted pending amounts, so the round panel can show their row opened.
import type { Address, Hash } from "@float/core";
import { useSyncExternalStore } from "react";
import { CHAIN_ID } from "./env";

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const changed = () => listeners.forEach((f) => f());

export type Activity = { hash: Hash; title: string; detail?: string; at: string };
const key = (who: Address) => `float.activity.${CHAIN_ID}.${who.toLowerCase()}`;

export function recordActivity(who: Address, entry: Omit<Activity, "at">) {
  const list = JSON.parse(localStorage.getItem(key(who)) ?? "[]") as Activity[];
  localStorage.setItem(key(who), JSON.stringify([{ ...entry, at: new Date().toISOString() }, ...list].slice(0, 30)));
  changed();
}

export function useActivity(who: Address | undefined): Activity[] {
  const raw = useSyncExternalStore(subscribe, () => (who ? (localStorage.getItem(key(who)) ?? "[]") : "[]"));
  return JSON.parse(raw) as Activity[];
}

export type OwnPending = { joinDollarUnits: bigint; exitShareUnits: bigint };
const own = new Map<string, OwnPending>();
const ownKey = (pool: Address, round: number, who: Address) => `${pool}:${round}:${who}`.toLowerCase();

export function setOwnPending(pool: Address, round: number, who: Address, value: OwnPending | null) {
  if (value) own.set(ownKey(pool, round, who), value);
  else own.delete(ownKey(pool, round, who));
  changed();
}
export const useOwnPending = (pool: Address, round: number, who: Address) =>
  useSyncExternalStore(subscribe, () => own.get(ownKey(pool, round, who)));
