// Two small stores other features write to.
// Activity: the transactions this signer sent from this browser (everyone else's are found from chain breadcrumbs).
// Own amounts: a member's own decrypted pending amounts, so the round panel can show their row opened.
import type { Address, Hash } from "@float/core";
import { useSyncExternalStore } from "react";
import type { Refusal } from "../features/round/status";
import { CHAIN_ID } from "./env";

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const changed = () => listeners.forEach((f) => f());
window.addEventListener("storage", changed); // the same site in another tab, for example a second wallet of yours

export type Activity = { hash: Hash; title: string; detail?: string; at: string };
const key = (who: Address) => `float.activity.${CHAIN_ID}.${who.toLowerCase()}`;

/** One line for each transaction: recorded again, for example once its amount is checked, it replaces the first line. */
export function recordActivity(who: Address, entry: Omit<Activity, "at">) {
  const list = JSON.parse(localStorage.getItem(key(who)) ?? "[]") as Activity[];
  const known = list.some((a) => a.hash === entry.hash);
  const next = known ? list.map((a) => (a.hash === entry.hash ? { ...entry, at: a.at } : a)) : [{ ...entry, at: new Date().toISOString() }, ...list];
  localStorage.setItem(key(who), JSON.stringify(next.slice(0, 30)));
  changed();
}

export function useActivity(who: Address | undefined): Activity[] {
  const raw = useSyncExternalStore(subscribe, () => (who ? (localStorage.getItem(key(who)) ?? "[]") : "[]"));
  return JSON.parse(raw) as Activity[];
}

export type OwnPending = { joinDollarUnits: bigint; exitShareUnits: bigint };
const own = new Map<string, OwnPending & { of?: string }>();
window.addEventListener("float:forgot", () => (own.clear(), changed())); // Disconnect (signer.tsx)
const ownKey = (pool: Address, round: number, who: Address) => `${pool}:${round}:${who}`.toLowerCase();
const roundKey = (pool: Address, round: number) => `float.own.${CHAIN_ID}.${pool}:${round}`.toLowerCase();
type Kept = Record<string, { join: string; exitShares: string; of?: string }>;
const parseKept = (raw: string | null) => JSON.parse(raw ?? "{}") as Kept;

/** `value`: what the wallet decrypted, never what was typed. `of`: the sealed amounts it was opened from (`handlesOf` in queries.ts). Kept in this browser, so a settled round can be summed up. */
export function setOwnPending(pool: Address, round: number, who: Address, value: OwnPending | null, of?: string) {
  const kept = parseKept(localStorage.getItem(roundKey(pool, round)));
  if (value) {
    own.set(ownKey(pool, round, who), { ...value, of });
    kept[who.toLowerCase()] = { join: String(value.joinDollarUnits), exitShares: String(value.exitShareUnits), ...(of && { of }) };
  } else {
    own.delete(ownKey(pool, round, who));
    delete kept[who.toLowerCase()];
  }
  localStorage.setItem(roundKey(pool, round), JSON.stringify(kept));
  changed();
}
/** What waits there now, seen twice because a node may be behind: the amounts opened from something else are another tab's past. */
const other = new Map<string, string>();
export function checkOwnPending(pool: Address, round: number, who: Address, now: string) {
  const at = ownKey(pool, round, who);
  const opened = own.get(at)?.of;
  if (!opened || opened === now) return void other.delete(at);
  if (other.get(at) !== now) return void other.set(at, now);
  other.delete(at);
  own.delete(at);
  const kept = parseKept(localStorage.getItem(roundKey(pool, round)));
  if (kept[who.toLowerCase()]?.of === opened) {
    delete kept[who.toLowerCase()];
    localStorage.setItem(roundKey(pool, round), JSON.stringify(kept));
  }
  changed();
}
export const ownPending = (pool: Address, round: number, who: Address) => own.get(ownKey(pool, round, who));
export const useOwnPending = (pool: Address, round: number, who: Address) =>
  useSyncExternalStore(subscribe, () => own.get(ownKey(pool, round, who)));

/** What each wallet used in this browser moved in a round, by lower-case address. */
export function useOwnAmounts(pool: Address, round: number): Kept {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(roundKey(pool, round)));
  return parseKept(raw);
}

/** A settlement that this page tried and the contract refused. Kept for this tab: the chain has no trace of a refusal that a node said beforehand. */
const refusalKey = (pool: Address, round: number) => `float.refused.${CHAIN_ID}.${pool}:${round}`.toLowerCase();
export function recordRefusal(pool: Address, round: number, reason: Refusal["reason"]) {
  const at = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  sessionStorage.setItem(refusalKey(pool, round), JSON.stringify({ reason, at }));
  changed();
}
const refusal = (pool: Address, round: number) => sessionStorage.getItem(refusalKey(pool, round));
export function useRefusals(pool: Address | undefined, rounds: number[]): (round: number) => Refusal | undefined {
  useSyncExternalStore(subscribe, () => (pool ? rounds.map((id) => refusal(pool, id)).join() : ""));
  return (round) => {
    const raw = pool && refusal(pool, round);
    return raw ? (JSON.parse(raw) as Refusal) : undefined;
  };
}
