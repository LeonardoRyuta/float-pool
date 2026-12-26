// What can be worked out from public data alone, without decrypting anything.
import { formatDollars } from "./format.js";
import type { RoundView } from "./reads.js";
import type { Address } from "./types.js";

/**
 * What a house wallet joins or leaves with, in dollar units. Published on purpose: the keeper draws from these ranges
 * and the outsider panel prints the bounds they imply.
 */
export const HOUSE_RANGES = { joinMin: 40_000_000n, joinMax: 120_000_000n, leaveMin: 40_000_000n, leaveMax: 120_000_000n };

export type Inference = {
  subject: Address | "round";
  round?: number;
  who: "outsider" | "member" | "twoSeats";
  text: string;
  lowDollarUnits?: bigint;
  highDollarUnits?: bigint;
  /** In place of the two bounds while the net is not known here: how they follow from it. "between … and …" */
  rule?: string;
};

type Kinds = { joined: boolean; left: boolean };
export type PublicRound = RoundView & { kinds: Record<Address, Kinds> };

const RATE_SCALE = 1_000_000_000n;
/** Leavers are paid at the pinned rate, a hair under the live one the house picks its amount at. Widen by a cent. */
const EXIT_SLACK = 10_000n;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const short = (a: Address) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** The round's net in dollar units: positive when it supplied Venus, negative when it redeemed. */
function signedNet(r: RoundView): bigint | undefined {
  if (r.netSupply) return r.netSupply;
  if (r.netRedeem) return r.dollarsPerShare === undefined ? undefined : -((r.netRedeem * r.dollarsPerShare) / RATE_SCALE);
  return r.netSupply;
}

/**
 * `facts` takes what `readPublicFacts` returns. A net is public from `close` on, settled or not, so the statements
 * about members hold for every closed round; the numeric bound needs the clear net, which a RoundView has once settled.
 */
export function inferences(pub: {
  rounds: PublicRound[];
  facts: Record<Address, { madePrivate: bigint; madePublic: bigint }>;
  house: Address[];
}): Inference[] {
  const out: Inference[] = [];
  for (const [address, f] of Object.entries(pub.facts) as [Address, { madePrivate: bigint; madePublic: bigint }][])
    if (f.madePrivate === 0n && f.madePublic > 0n)
      out.push({
        subject: address,
        who: "outsider",
        lowDollarUnits: f.madePublic,
        text: `${short(address)} made nothing private and cashed out ${formatDollars(f.madePublic)}, so it was paid at least ${formatDollars(f.madePublic)} (interest included).`,
      });

  for (const r of pub.rounds) {
    const n = r.members.length;
    const isHouse = (m: Address) => pub.house.some((h) => same(h, m));
    const seated = r.members.filter(isHouse);
    const others = r.members.filter((m) => !isHouse(m));
    const target = seated.length > 0 && others.length === 1 ? others[0]! : null;
    if (r.state !== "open" && n >= 2) {
      out.push({
        subject: "round", round: r.id, who: "member",
        text: `Any member of round ${r.id} knows what the other ${n - 1} put in or took out together: the round's net less their own amount. Knowing one of those amounts as well, say because they paid that member, they can subtract it too${n === 3 ? " and have the last one's exactly" : ""}.`,
      });
      out.push({
        subject: target ?? "round", round: r.id, who: "twoSeats",
        text: target
          ? `Whoever runs the ${seated.length} house wallets in round ${r.id} knows the amount of ${short(target)} exactly.`
          : `Whoever holds ${n - 1} of the ${n} seats in round ${r.id} knows the last member's amount exactly.`,
      });
    }
    const bound = target && houseBound(r, seated, target);
    if (bound) out.push(bound);
  }
  return out;
}

const kindsOf = (r: PublicRound, m: Address): Kinds =>
  Object.entries(r.kinds).find(([a]) => same(a, m))?.[1] ?? { joined: false, left: false };

/** Everyone but `target` is a house wallet, so the net and the published ranges bracket the target's amount. */
function houseBound(r: PublicRound, seated: Address[], target: Address): Inference | null {
  const t = kindsOf(r, target);
  if (t.joined === t.left) return null; // both ways in one round: only the difference is bracketed
  // The house's own contribution to the net: joins add, exits subtract.
  let [least, most] = [0n, 0n];
  let exits = t.left;
  for (const h of seated) {
    const k = kindsOf(r, h);
    if (!k.joined && !k.left) return null; // unknown, so no honest bound
    if (k.joined) [least, most] = [least + HOUSE_RANGES.joinMin, most + HOUSE_RANGES.joinMax];
    if (k.left) [least, most, exits] = [least - HOUSE_RANGES.leaveMax, most - HOUSE_RANGES.leaveMin, true];
  }
  const left = t.left && seated.every((h) => kindsOf(r, h).left && !kindsOf(r, h).joined);
  const verb = t.joined ? "joined with" : "left with";
  const net = r.state === "open" ? undefined : signedNet(r);
  const base = { subject: target, round: r.id, who: "outsider" as const };
  if (net === undefined) {
    // Not settled yet: say how the bound follows. Amount = net - house for a join, house - net for a leave.
    const abs = (v: bigint) => (v < 0n ? -v : v);
    const term = (net: string, rest: bigint) => `${net} ${rest < 0n ? "less" : "plus"} ${formatDollars(abs(rest))}`;
    const allJoined = t.joined && !exits;
    const rule = allJoined
      ? `between ${term("the net", -most)} and ${term("the net", -least)}`
      : left // everyone left, so the net came out of Venus: amount = net out - what the house left with
        ? `between ${term("the net", least)} and ${term("the net", most)}`
        : t.joined
          ? `between ${term("the net into Venus", -most)} and ${term("the net into Venus", -least)} (if money came out of Venus instead, subtract it)`
          : `between ${term("the net out of Venus", least)} and ${term("the net out of Venus", most)} (if money went into Venus instead, subtract it)`;
    const who = `${short(target)} ${verb}`;
    return {
      ...base, rule,
      text: r.state === "open" ? `Once round ${r.id} closes, anyone will be able to place the amount ${who} ${rule}.` : `Anyone can place the amount ${who} in round ${r.id} ${rule}.`,
    };
  }
  const slack = exits ? EXIT_SLACK : 0n;
  const [lo, hi] = t.joined ? [net - most, net - least] : [least - net, most - net];
  const low = lo - slack > 0n ? lo - slack : 0n;
  const high = hi + slack;
  if (high < low) return null; // a house wallet was outside its range, so the ranges say nothing
  return { ...base, lowDollarUnits: low, highDollarUnits: high, text: `Anyone can work out that ${short(target)} ${verb} between ${formatDollars(low)} and ${formatDollars(high)} in round ${r.id}.` };
}
