// Could a visitor finish a round now, and if not, did our house wallets sit in the round that has just closed? Worked out
// from the chain alone: who sits in the open round, who sat in the one before, and when that closed by the chain's clock.
// Whether our keeper runs is not on the chain, so nothing here says that it does.

/** "unsure": too few now, and the house was there a moment ago. It comes back if the keeper runs, and not otherwise. */
export type Seats = "enough" | "unsure" | "none";

/**
 * How long after a close the house may still come. It took about a minute in the visits
 * we timed: the keeper settles, pays everyone out, pays the visitor and only then takes the seats.
 */
export const RETURN_SECONDS = 180;

export function seats(i: {
  minMembers: number;
  /** Members of the open round. */
  members: readonly string[];
  me?: string;
  house: readonly string[];
  before?: { members: readonly string[]; closedAt?: number };
  /** The chain's time. */
  now: number;
  /** False when the keeper or a house wallet is known to be out of test BNB: then nobody is coming. */
  fuelled: boolean;
}): Seats {
  const sits = (who: string, list: readonly string[]) => list.some((m) => m.toLowerCase() === who.toLowerCase());
  if (i.members.length + (i.me && sits(i.me, i.members) ? 0 : 1) >= i.minMembers) return "enough";
  const { before } = i;
  // Only our keeper seats two house wallets, so where two sat it was running. The list may name more than are in use.
  const wasHere = !!before && i.house.filter((h) => sits(h, before.members)).length >= 2;
  return i.fuelled && wasHere && before.closedAt !== undefined && i.now - before.closedAt < RETURN_SECONDS ? "unsure" : "none";
}
