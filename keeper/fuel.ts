// Gas for the keeper and the house wallets: when to refill, from where, how much in one day, and when to give up loudly.
import { GAS, gasOf } from "../scripts/lib/gas.js";
import type { Spend } from "./rules.js";

/** The most that may leave the funding wallet for the keeper and the house in one UTC day. A setting can only lower it. */
export const TOPUP_DAILY_CAP = 20_000_000_000_000_000n; // 0.02 test BNB

/** Gas one round costs a wallet: the keeper closes, settles and claims for four; a house wallet wraps, joins and pays. */
export const PER_ROUND = {
  keeper: gasOf(["close", "settle", "claim", "claim", "claim", "claim"]),
  house: gasOf(["wrap", "join", "pay"]),
} as const;

const LOW_ROUNDS = 4n;
const FULL_ROUNDS = 12n;

/** What a balance is measured against, in wei. A gas limit is set a quarter above the estimate, and must be affordable. */
export function levels(gasPerRound: bigint, gasPrice: bigint) {
  const round = (gasPerRound * gasPrice * 5n) / 4n;
  return { round, low: round * LOW_ROUNDS, full: round * FULL_ROUNDS };
}

export type Tank = { name: string; have: bigint; gasPerRound: bigint };
export type TopUp = { name: string; wei: bigint };

/** Rounds a wallet can still pay for. */
export const roundsLeft = (t: Tank, gasPrice: bigint) => Number(t.have / levels(t.gasPerRound, gasPrice).round);
/** Wallets that cannot pay for one more round. */
export const empty = (tanks: Tank[], gasPrice: bigint) => tanks.filter((t) => t.have < levels(t.gasPerRound, gasPrice).round);

/** Tanks below `low` are filled to `full`, in the order given, while the day's cap and the funding wallet allow. */
export function planTopUps(i: { tanks: Tank[]; gasPrice: bigint; available: bigint; spend: Spend; cap: bigint; now: Date }): { sends: TopUp[]; spend: Spend; capped: boolean } {
  const day = i.now.toISOString().slice(0, 10);
  let used = i.spend.day === day ? BigInt(i.spend.wei) : 0n;
  let available = i.available;
  let capped = false;
  const fee = (BigInt(GAS.transfer) * i.gasPrice * 3n) / 2n;
  const sends: TopUp[] = [];
  for (const t of i.tanks) {
    const { low, full } = levels(t.gasPerRound, i.gasPrice);
    if (t.have >= low) continue;
    const room = i.cap > used ? i.cap - used : 0n;
    const spare = available > fee ? available - fee : 0n;
    let wei = full - t.have;
    if (wei > room) [wei, capped] = [room, true];
    if (wei > spare) wei = spare;
    if (wei <= fee) continue; // not worth its own transaction
    sends.push({ name: t.name, wei });
    used += wei;
    available -= wei + fee;
  }
  return { sends, spend: { day, wei: String(used) }, capped };
}
