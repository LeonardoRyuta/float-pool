// Says so when a visitor would have nobody to finish a round with: no house wallet of ours sits in the open round and too
// few others wait in it. That is all a page can see of the keeper, and it is said before anything is added.
import type { Deployment } from "@float/core";
import { Link } from "react-router-dom";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { onRescueDemo } from "../../app/env";
import { usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { hasReplay } from "../../components/ReplayLink";
import { houseOf } from "../actions/figures";
import { useHeld } from "./next";

/** A running keeper seats the house again within a pass or two after a round closes. */
const RESEAT_MS = 30_000;

export function NoCompany({ d }: { d: Deployment }) {
  const cast = useCast();
  const { signer } = useSigner();
  const pool = usePool(d).data;
  const round = useRound(d, pool?.currentRound).data;
  const before = useRound(d, pool && pool.currentRound > 1 ? pool.currentRound - 1 : undefined).data;
  const waited = useHeld(`${pool?.currentRound}`, RESEAT_MS);
  const justClosed = !!before?.closedAt && Date.now() / 1000 - before.closedAt < 60;
  const own = signer && cast.labels[signer.address]; // the staged cast films scenes of its own
  if (pool && pool.currentRound > 1 && !before) return null; // or it would show for a moment and go again
  if (!pool || !round || round.state !== "open" || onRescueDemo() || (own && own.role !== GUEST_ROLE) || (justClosed && !waited)) return null;
  const has = (who: string) => round.members.some((m) => m.toLowerCase() === who.toLowerCase());
  const mine = !!signer && has(signer.address);
  const missing = pool.minMembers - round.members.length - (mine ? 0 : 1);
  if (missing <= 0 || houseOf(cast).some(has)) return null;
  return (
    <section className="panel" data-testid="no-company">
      <h2>You could not finish a round here right now</h2>
      <p>
        A round closes with {pool.minMembers} members, and {round.members.length === 0 ? "nobody is" : round.members.length === 1 ? (mine ? "only you are" : "one is") : `${round.members.length} are`} in
        the open one. When our keeper runs, two house wallets of ours take seats; they are not there now. What you add waits in the round
        until {missing} more {missing === 1 ? "member joins" : "members join"} besides you. You can take it back at any time.
      </p>
      {hasReplay && <p><Link to="/replay">Watch a real round instead</Link>: no wallet needed.</p>}
    </section>
  );
}
