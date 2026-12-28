// The keeper's decisions, as pure functions, so they can be tested without a chain.

export const ROUND_MIN_SECONDS = 45;
export const GUEST_BNB_TARGET = 2_000_000_000_000_000n; // 0.002
export const GUEST_BNB_DAILY_CAP = 10_000_000_000_000_000n; // 0.01
export const GUEST_PRIVATE_TARGET = 300_000_000n; // 300 private dollars
/** Filled again only below this: every refill is a transaction the keeper pays for. */
export const GUEST_PRIVATE_LOW = 150_000_000n;
/** What a guest wallet has in the pool to pay from, dollar units: sent sealed by the house, again once it is below the lower figure. */
export const GUEST_POOL_TARGET = 50_000_000n;
export const GUEST_POOL_LOW = 15_000_000n;
export const GUEST_POOL_DAILY = 24; // payments, over all guests: a visit that empties the pool balance takes one
/** Below this much pool balance in both house wallets together, joins are drawn high and exits low (dollar units). */
export const HOUSE_TARGET = 400_000_000n;
/** The demo payment to a visitor whose first round has settled, dollar units: drawn from this range, sealed on chain. */
export const VISITOR_PAY = { min: 2_000_000n, max: 6_000_000n };
export const VISITOR_PAY_DAILY = 24; // payments, over all visitors
export const GUEST_PRIVATE_DAILY = 12; // refills with private dollars, over all guests

/** A number in [0, 1) that nobody can predict: the amounts drawn with it are what hides a lone visitor from outsiders. */
export const random = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** An error's text without amounts: the hosted log is public, and it does not say what the house moved or holds. */
export const withoutAmounts = (text: string): string => text.replace(/\d[\d,]*\.\d+/g, "[amount]");

type Ranges = { joinMin: bigint; joinMax: bigint; leaveMin: bigint; leaveMax: bigint };

/** A whole-cent amount in [min, max]. `random` is in [0, 1). */
export function draw(min: bigint, max: bigint, random: number): bigint {
  const cent = 10_000n;
  const steps = (max - min) / cent;
  return min + BigInt(Math.floor(random * Number(steps + 1n))) * cent;
}

export type Move = { kind: "join" | "leave"; dollarUnits: bigint };
/** `held`: free pool balance in dollar units. `seated`: what the wallet already has pending in the open round. */
export type HouseWallet = { held: bigint; seated: "join" | "leave" | null };

/** How many draws the better one is taken from while the house's pool balance is below HOUSE_TARGET. */
const LEAN = 7;

/**
 * What each house wallet does in the open round: one joins and the other leaves with part of its position, so that a round
 * with one visitor in it has money on both sides and Venus sees only the difference. The wallet with more in the pool
 * leaves, which makes them take turns. Amounts are whole cents from the published ranges; a leave is also at most what
 * the wallet holds. The demo payments slowly drain the two, so below HOUSE_TARGET the join is the highest of seven
 * draws and the leave the lowest of seven. If neither wallet can leave (a new pool), both join.
 */
export function houseMoves(house: readonly HouseWallet[], ranges: Ranges, random: () => number): (Move | null)[] {
  const canLeave = (w: HouseWallet) => w.held >= ranges.leaveMin;
  const lean = house.reduce((sum, w) => sum + w.held, 0n) < HOUSE_TARGET;
  const draws = () => Array.from({ length: lean ? LEAN : 1 }, random);
  let leaver = -1;
  if (!house.some((w) => w.seated === "leave"))
    house.forEach((w, i) => {
      if (!w.seated && canLeave(w) && (leaver < 0 || w.held > house[leaver]!.held)) leaver = i;
    });
  return house.map((w, i) => {
    if (w.seated) return null;
    if (i !== leaver) return { kind: "join", dollarUnits: draw(ranges.joinMin, ranges.joinMax, Math.max(...draws())) };
    const most = w.held < ranges.leaveMax ? w.held : ranges.leaveMax;
    return { kind: "leave", dollarUnits: draw(ranges.leaveMin, most, Math.min(...draws())) };
  });
}

/** Which house wallet can fill a guest's pool balance: the one with more, if one of the two can still leave the next round. Else -1. */
export function guestPayer(held: readonly [bigint, bigint], amount: bigint, leaveMin: bigint): number {
  const i = held[0] >= held[1] ? 0 : 1;
  const left = held[i] - amount;
  return left >= leaveMin || (left >= 0n && held[1 - i]! >= leaveMin) ? i : -1;
}

/**
 * Whether the house still owes this address the demo payment for a round: not if a house wallet paid it after that round
 * closed, nor within the last 24 hours. Times are block timestamps, so this survives a lost state file.
 */
export const owesVisitor = (i: { lastPaidAt: number | null; closedAt: number; now: number }): boolean =>
  i.lastPaidAt === null || (i.lastPaidAt < i.closedAt && i.now - i.lastPaidAt >= 24 * 3600);

/** Enough members, at least one who is not a house wallet, and the round has been open long enough. */
export function readyToClose(i: { members: string[]; house: string[]; minMembers: number; ageSeconds: number; minSeconds?: number }): boolean {
  const house = new Set(i.house.map((a) => a.toLowerCase()));
  return (
    i.members.length >= i.minMembers &&
    i.members.some((m) => !house.has(m.toLowerCase())) &&
    i.ageSeconds > (i.minSeconds ?? ROUND_MIN_SECONDS)
  );
}

export type Spend = { day: string; wei: string };

/** What was spent today (UTC); yesterday's spending no longer counts. */
export const spentToday = (spend: Spend | undefined, now: Date): bigint => (spend?.day === now.toISOString().slice(0, 10) ? BigInt(spend.wei) : 0n);

/**
 * What is left today for the guests. Their keys are public, so anyone can empty them again and again: they get at most half
 * of the day's test BNB, and the other half always stays for the house.
 */
export function guestCap(dailyCap: bigint, houseSpent: bigint): bigint {
  const left = dailyCap > houseSpent ? dailyCap - houseSpent : 0n;
  return [dailyCap / 2n, left, GUEST_BNB_DAILY_CAP].reduce((a, b) => (a < b ? a : b));
}

/**
 * How much test BNB a guest wallet gets now, within the daily cap (which restarts each UTC day). Up to `target`, once
 * less than three quarters of it is left. Settings can lower `target` and `cap`, never raise them.
 */
export function guestBnb(balance: bigint, spend: Spend, now: Date, target = GUEST_BNB_TARGET, dailyCap = GUEST_BNB_DAILY_CAP): { send: bigint; spend: Spend; capped: boolean } {
  const day = now.toISOString().slice(0, 10);
  const used = spentToday(spend, now);
  const want = balance < (target * 3n) / 4n ? target - balance : 0n;
  const room = dailyCap > used ? dailyCap - used : 0n;
  const send = want < room ? want : room;
  return { send, spend: { day, wei: String(used + send) }, capped: want > send };
}
