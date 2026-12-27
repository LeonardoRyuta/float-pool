// Says so when a visitor would have nobody to finish a round with: no house wallet of ours sits in the open round and too
// few others wait in it. Right after a round has closed the house is on its way back, and that is a different sentence.
import type { Deployment, RoundView } from "@float/core";
import { Link } from "react-router-dom";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { onRescueDemo } from "../../app/env";
import { useChainTime, usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { hasReplay } from "../../components/ReplayLink";
import { houseOf } from "../actions/figures";
import { seats, type Seats } from "./seats";

/** Null while it is not known, on the rescue demo pool, and for the staged cast, which films scenes of its own. */
export function useCompany(d: Deployment | null): { state: Seats; round: RoundView; before?: RoundView; minMembers: number; mine: boolean } | null {
  const cast = useCast();
  const { signer, fuel } = useSigner();
  const pool = usePool(d).data;
  const round = useRound(d, pool?.currentRound).data;
  const before = useRound(d, pool && pool.currentRound > 1 ? pool.currentRound - 1 : undefined).data;
  const now = useChainTime();
  const own = signer && cast.labels[signer.address];
  if (!pool || !round || round.state !== "open" || now === undefined || onRescueDemo() || (own && own.role !== GUEST_ROLE)) return null;
  if (pool.currentRound > 1 && (!before || before.state === "open")) return null; // read a moment too early: it has closed since
  const state = seats({
    minMembers: pool.minMembers, members: round.members, me: signer?.address, house: houseOf(cast), before, now,
    fuelled: !fuel?.keeperOut && !fuel?.houseOut,
  });
  const mine = !!signer && round.members.some((m) => m.toLowerCase() === signer.address.toLowerCase());
  return { state, round, before, minMembers: pool.minMembers, mine };
}

export function NoCompany({ d }: { d: Deployment }) {
  const company = useCompany(d);
  if (!company || company.state === "enough") return null;
  const { round, before, minMembers, mine } = company;
  if (company.state === "returning")
    return (
      <section className="next next-calm" data-testid="house-returning">
        <p>
          <b>Round {before!.id} has closed, and round {round.id} is filling.</b> Our two house wallets, when our keeper runs, take their
          seats again about a minute after a close. Then one visitor is enough to finish the next round.
        </p>
      </section>
    );
  const missing = minMembers - round.members.length - (mine ? 0 : 1);
  return (
    <section className="panel" data-testid="no-company">
      <h2>You could not finish a round here right now</h2>
      {hasReplay && <p className="cta"><Link className="button" data-testid="replay-instead" to="/replay">Watch a real round (no wallet)</Link></p>}
      <p>
        A round closes with {minMembers} members, and {round.members.length === 0 ? "nobody is" : round.members.length === 1 ? (mine ? "only you are" : "one is") : `${round.members.length} are`} in
        the open one. When our keeper runs, two house wallets of ours take seats; they are not there now. What you add waits in the round
        until {missing} more {missing === 1 ? "member joins" : "members join"} besides you. You can take it back at any time. What you
        already hold is not affected.
      </p>
    </section>
  );
}
