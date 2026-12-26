// The keeper's decisions, as pure functions, so they can be tested without a chain.

export const ROUND_MIN_SECONDS = 45;
export const GUEST_BNB_TARGET = 2_000_000_000_000_000n; // 0.002
export const GUEST_BNB_DAILY_CAP = 10_000_000_000_000_000n; // 0.01
export const GUEST_PRIVATE_TARGET = 300_000_000n; // 300 private dollars
export const HOUSE_LEAVE_ABOVE = 150_000_000n; // pool balance, dollar units

type Ranges = { joinMin: bigint; joinMax: bigint; leaveMin: bigint; leaveMax: bigint };

/** A whole-cent amount in [min, max]. `random` is in [0, 1). */
export function draw(min: bigint, max: bigint, random: number): bigint {
  const cent = 10_000n;
  const steps = (max - min) / cent;
  return min + BigInt(Math.floor(random * Number(steps + 1n))) * cent;
}

/** A house wallet holding more than 150 of pool balance leaves; otherwise it joins. Amounts from the published ranges. */
export function houseMove(poolDollarUnits: bigint, ranges: Ranges, random: number): { kind: "join" | "leave"; dollarUnits: bigint } {
  return poolDollarUnits > HOUSE_LEAVE_ABOVE
    ? { kind: "leave", dollarUnits: draw(ranges.leaveMin, ranges.leaveMax, random) }
    : { kind: "join", dollarUnits: draw(ranges.joinMin, ranges.joinMax, random) };
}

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

/** How much test BNB a guest wallet gets now, within the daily cap (which restarts each UTC day). */
export function guestBnb(balance: bigint, spend: Spend, now: Date): { send: bigint; spend: Spend; capped: boolean } {
  const day = now.toISOString().slice(0, 10);
  const used = spend.day === day ? BigInt(spend.wei) : 0n;
  const want = balance < GUEST_BNB_TARGET ? GUEST_BNB_TARGET - balance : 0n;
  const room = GUEST_BNB_DAILY_CAP > used ? GUEST_BNB_DAILY_CAP - used : 0n;
  const send = want < room ? want : room;
  return { send, spend: { day, wei: String(used + send) }, capped: want > send };
}
