// How many guest visits today's balances and limits allow, and which limit stops the next one (`pnpm health`).
// Pure: the balances are read by the caller. The arithmetic is written out in docs/NUMBERS.md ("Visitor capacity").
import { GAS, gasOf } from "../scripts/lib/gas.js";
import { levels, PER_ROUND, TOPUP_DAILY_CAP } from "./fuel.js";
import { GUEST_BNB_DAILY_CAP, GUEST_POOL_DAILY, GUEST_PRIVATE_DAILY, GUEST_PRIVATE_LOW, GUEST_PRIVATE_TARGET } from "./rules.js";

/** Fewer visits a day than this and `pnpm health` fails. */
export const VISITS_WANTED = 20;
/** What a guest joins with in our recorded guest visits, private dollar units: it says how long one refill lasts. */
const VISIT_JOIN = 100_000_000n;
/** Visits one refill with private dollars lasts for: the keeper refills once the guest is below GUEST_PRIVATE_LOW. */
const VISITS_PER_REFILL = Number((GUEST_PRIVATE_TARGET - GUEST_PRIVATE_LOW) / VISIT_JOIN) + 1;

/** Gas of one guest visit (join, payment, leave, cash-out: two rounds), by who pays for it. */
export const VISIT_GAS = {
  /** Sent by the guest wallet itself. */
  guest: gasOf(["join", "pay", "leave", "cashOutRequest", "cashOutFinalize"]),
  /** Both rounds: one house wallet joins and one leaves. Once: the demo payment and the guest's pool balance. */
  house: 2n * gasOf(["join", "leave"]) + 2n * gasOf(["pay"]),
  /** Both rounds, three members each, closed, settled and paid out, and the guest's refill: test BNB, private dollars, the house's top-up. */
  keeper: 2n * gasOf(["close", "settle", "claim", "claim", "claim"]) + BigInt(2 * GAS.transfer) + gasOf(["wrap"]),
} as const;

export type CapacityInput = {
  /** Wei in the keeper, in both house wallets and in each guest wallet. The deployer is not counted: nothing moves its coins by itself. */
  keeper: bigint;
  house: readonly bigint[];
  guests: readonly bigint[];
  /** The repository variable KEEPER_TOPUP_DAILY_CAP, in wei. */
  dailyCap: bigint;
  gasPrice: bigint;
};

export type Limit = { name: string; visits: number };
export type Capacity = { visits: number; binds: Limit; limits: Limit[]; ok: boolean };

const sum = (all: readonly bigint[]) => all.reduce((a, b) => a + b, 0n);
const over = (need: bigint, have: bigint) => (need > have ? need - have : 0n);
const min = (a: bigint, b: bigint) => (a < b ? a : b);

/** The most visits for which `fits` holds (it holds up to some number and never after it). */
function most(fits: (visits: bigint) => boolean): number {
  let [low, high] = [0, 1_000_000];
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(BigInt(mid))) low = mid;
    else high = mid - 1;
  }
  return low;
}

/**
 * Visits in one UTC day, with nothing added by hand and nothing spent yet today. Each limit is worked out on its own and
 * the lowest one is the answer. The guest and house wallets are each counted as one pot: the keeper refills them.
 */
export function visitCapacity(i: CapacityInput): Capacity {
  const cost = { guest: VISIT_GAS.guest * i.gasPrice, house: VISIT_GAS.house * i.gasPrice, keeper: VISIT_GAS.keeper * i.gasPrice };
  const [house, guests] = [sum(i.house), sum(i.guests)];
  const cap = min(i.dailyCap, TOPUP_DAILY_CAP); // as in the keeper: a setting never raises the limit
  // What the keeper keeps back from the house for its own rounds.
  const spare = over(i.keeper, levels(PER_ROUND.keeper, i.gasPrice).low);
  const toHouse = (n: bigint) => over(n * cost.house, house);
  const toGuests = (n: bigint) => over(n * cost.guest, guests);
  const limits: Limit[] = [
    { name: "test BNB in the keeper, house and guest wallets", visits: most((n) => n * cost.keeper + toHouse(n) + toGuests(n) <= spare) },
    { name: "the daily top-up cap (KEEPER_TOPUP_DAILY_CAP)", visits: most((n) => toHouse(n) + toGuests(n) <= cap) },
    { name: "the guests' half of the daily top-up cap", visits: most((n) => toGuests(n) <= cap / 2n) },
    { name: "test BNB to guests in a day (GUEST_BNB_DAILY_CAP)", visits: most((n) => toGuests(n) <= GUEST_BNB_DAILY_CAP) },
    { name: "payments into guests' pool balances in a day (GUEST_POOL_DAILY)", visits: GUEST_POOL_DAILY },
    { name: "private-dollar refills of guests in a day (GUEST_PRIVATE_DAILY)", visits: GUEST_PRIVATE_DAILY * VISITS_PER_REFILL },
  ];
  const binds = limits.reduce((a, b) => (b.visits < a.visits ? b : a));
  return { visits: binds.visits, binds, limits, ok: binds.visits >= VISITS_WANTED };
}
