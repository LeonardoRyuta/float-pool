// Says so when a visitor would have nobody to finish a round with, and makes the recorded rounds the thing to do instead.
// The page cannot see whether our keeper runs, so what depends on that is said as a condition (seats.ts).
import type { Deployment, RoundView } from "@float/core";
import { Link } from "react-router-dom";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { onRescueDemo } from "../../app/env";
import { useChainTime, usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useActivity } from "../../app/stores";
import { hasReplay } from "../../components/ReplayLink";
import { houseOf } from "../actions/figures";
import { seats, type Seats } from "./seats";

type Company = {
  state: Seats; round: RoundView; before?: RoundView; minMembers: number;
  /** This wallet is in the open round. */
  mine: boolean;
  /** This visitor was in the round that has just closed and is not looking for one now. An earlier user of the same guest wallet does not count. */
  justIn: boolean;
  /** House wallets in the open round. */
  seated: number;
};

/** Null while it is not known, on the rescue demo pool, and for the staged cast, which films scenes of its own. */
export function useCompany(d: Deployment | null): Company | null {
  const cast = useCast();
  const { signer, fuel } = useSigner();
  const pool = usePool(d).data;
  const round = useRound(d, pool?.currentRound).data;
  const before = useRound(d, pool && pool.currentRound > 1 ? pool.currentRound - 1 : undefined).data;
  const now = useChainTime();
  const acted = useActivity(signer?.address).length > 0;
  const own = signer && cast.labels[signer.address];
  if (!pool || !round || round.state !== "open" || now === undefined || onRescueDemo() || (own && own.role !== GUEST_ROLE)) return null;
  if (pool.currentRound > 1 && (!before || before.state === "open")) return null; // read a moment too early: it has closed since
  const house = houseOf(cast);
  const state = seats({
    minMembers: pool.minMembers, members: round.members, me: signer?.address, house, before, now,
    fuelled: !fuel?.keeperOut && !fuel?.houseOut,
  });
  const sits = (who: string | undefined, r: RoundView | undefined) => !!who && !!r?.members.some((m) => m.toLowerCase() === who.toLowerCase());
  return {
    state, round, before, minMembers: pool.minMembers, mine: sits(signer?.address, round),
    justIn: state === "unsure" && sits(signer?.address, before) && (signer?.kind !== "guest" || acted), seated: house.filter((h) => sits(h, round)).length,
  };
}

/** True while a join would only wait: then the replay is the main thing to do, and joining the second. */
export function useReplayFirst(d: Deployment | null): boolean {
  const company = useCompany(d);
  return hasReplay && !!company && company.state !== "enough" && !company.justIn;
}

export function NoCompany({ d }: { d: Deployment }) {
  const company = useCompany(d);
  if (!company || company.state === "enough") return null;
  const { state, round, before, minMembers, mine, justIn, seated } = company;
  const count = round.members.length;
  if (justIn)
    return (
      <p className="hint" data-testid="house-returning">
        Round {round.id} cannot be finished right now: it has {count} of {minMembers} members. If our keeper is running, our two house
        wallets take seats about a minute after a close. Paying someone needs no round.
      </p>
    );
  const missing = minMembers - count - (mine ? 0 : 1);
  return (
    <section className="panel" data-testid="no-company">
      <h2>You could not finish a round here right now</h2>
      {hasReplay && <p className="cta"><Link className="button" data-testid="replay-instead" to="/replay">Watch a real round (no wallet)</Link></p>}
      <p>
        A round closes with {minMembers} members, and {count === 0 ? "nobody is" : count === 1 ? (mine ? "only you are" : "one is") : `${count} are`} in
        the open one.{" "}
        {state === "unsure"
          ? `Round ${before!.id} has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round ${round.id} about a minute later and this note goes away. If it is not, they do not come.`
          : `Two house wallets of ours take seats only while our keeper runs, and they are not ${seated ? "both " : ""}there now.`}{" "}
        What you add waits in the round until {missing} more {missing === 1 ? "member joins" : "members join"} besides you. You can take it
        back at any time. What you already hold is not affected, and paying someone needs no round.
      </p>
    </section>
  );
}
