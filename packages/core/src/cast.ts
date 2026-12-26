// Labels and amounts we chose ourselves. Never read from chain; always shown with the label "ours".
import { getAddress } from "viem";
import type { EvidenceRun } from "./evidence.js";
import type { RoundView } from "./reads.js";
import type { Address, Deployment, Hash } from "./types.js";

export type CastInfo = {
  labels: Record<Address, { label: string; team?: string; role?: string }>;
  /** key: "<pool>:<roundId>", dollar units as decimal strings. */
  disclosed: Record<string, { joins: Record<Address, string>; exits: Record<Address, string> }>;
};

export const disclosedKey = (pool: Address, round: number) => `${getAddress(pool)}:${round}`;

/** Our chosen amounts are shown to two decimals; an exit's dollar value also moves by interest and the rate buffer. */
export const MATCH_TOLERANCE = 50_000n; // 0.05 dollars

/**
 * Keys of a step's `disclosedByUs`: `joinDollarUnits` on a join, `exitDollarUnits` on a leave.
 * A withdrawPending step removes that wallet's amounts from the round.
 */
export function castFromRuns(runs: EvidenceRun[]): CastInfo {
  const cast: CastInfo = { labels: {}, disclosed: {} };
  for (const run of runs) {
    const byLabel = new Map<string, Address>();
    for (const w of run.wallets) {
      const address = getAddress(w.address);
      byLabel.set(w.label, address);
      cast.labels[address] = { label: w.label, ...(w.team && { team: w.team }), ...(w.role && { role: w.role }) };
    }
    for (const s of run.steps) {
      const who = byLabel.get(s.actor);
      if (s.round === undefined || !who || s.expectStatus !== "success") continue;
      const key = disclosedKey(run.deployment.pool, s.round);
      if (s.kind === "withdrawPending") {
        delete cast.disclosed[key]?.joins[who];
        delete cast.disclosed[key]?.exits[who];
        continue;
      }
      const [side, amount] =
        s.kind === "join"
          ? (["joins", s.disclosedByUs?.joinDollarUnits] as const)
          : s.kind === "leave"
            ? (["exits", s.disclosedByUs?.exitDollarUnits] as const)
            : (["joins", undefined] as const);
      if (amount === undefined) continue;
      const round = (cast.disclosed[key] ??= { joins: {}, exits: {} });
      round[side][who] = String(BigInt(round[side][who] ?? 0) + BigInt(amount));
    }
  }
  return cast;
}

/** What moved between members (our amounts) against what Venus saw (the chain). Null when there is nothing to compare. */
export function movedVersusSeen(
  c: CastInfo,
  d: Deployment,
  r: RoundView,
): { movedDollarUnits: bigint; seenDollarUnits: bigint; matchesChain: boolean } | null {
  if (r.state !== "settled" || r.netSupply === undefined || r.netRedeem === undefined) return null;
  const key = disclosedKey(d.pool, r.id).toLowerCase();
  const found = Object.entries(c.disclosed).find(([k]) => k.toLowerCase() === key)?.[1];
  if (!found) return null;
  const sum = (side: Record<string, string>) => Object.values(side).reduce((total, v) => total + BigInt(v), 0n);
  const joins = sum(found.joins);
  const exits = sum(found.exits);
  if (joins + exits === 0n) return null;

  // A redeem net is in share units; the round's pinned rate turns it into dollars.
  const redeemed = r.netRedeem === 0n ? 0n : (r.netRedeem * (r.dollarsPerShare ?? 0n)) / 1_000_000_000n;
  const net = r.netSupply - redeemed;
  const gap = joins - exits - net;
  const disclosedMembers = new Set([...Object.keys(found.joins), ...Object.keys(found.exits)].map((a) => a.toLowerCase()));
  const everyMember = r.members.every((m) => disclosedMembers.has(m.toLowerCase()));
  return {
    movedDollarUnits: joins + exits,
    seenDollarUnits: net < 0n ? -net : net,
    matchesChain: everyMember && (r.netRedeem === 0n || r.dollarsPerShare !== undefined) && gap <= MATCH_TOLERANCE && gap >= -MATCH_TOLERANCE,
  };
}

type Position = { principalDollarUnits: bigint; joinedAt: string; joinTx: Hash };

/** The position `label` holds after a run: what was joined since the last time it left. */
export function positionFromRun(run: EvidenceRun, label: string): Position | null {
  let position = null as Position | null;
  const pending = new Map<number, Position | null>(); // position before a join, to undo a take-back
  for (const s of run.steps) {
    if (s.actor !== label || s.expectStatus !== "success") continue;
    if (s.kind === "join" && s.tx && s.disclosedByUs?.joinDollarUnits !== undefined) {
      if (s.round !== undefined && !pending.has(s.round)) pending.set(s.round, position);
      position = {
        principalDollarUnits: (position?.principalDollarUnits ?? 0n) + BigInt(s.disclosedByUs.joinDollarUnits),
        joinedAt: position?.joinedAt ?? s.at,
        joinTx: position?.joinTx ?? s.tx,
      };
    } else if (s.kind === "leave") position = null;
    else if ((s.kind === "withdrawPending" || s.kind === "rescue") && s.round !== undefined && pending.has(s.round))
      position = pending.get(s.round)!;
  }
  return position;
}
