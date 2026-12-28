// Says so when a visitor would have nobody to finish a round with, and makes the recorded rounds the thing to do instead.
// The page cannot see whether our keeper runs, so what depends on that is said as a condition. The words are in status.ts.
import type { Deployment, RoundView } from "@float/core";
import { Link } from "react-router-dom";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { onRescueDemo } from "../../app/env";
import { useChainTime, usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useActivity } from "../../app/stores";
import { hasReplay } from "../../components/ReplayLink";
import { houseOf, isZero, useHandles } from "../actions/figures";
import { sits, useOlder, useRoundStatus } from "./facts";
import { useUnpaid } from "./finish";
import { seats, type Seats } from "./seats";
import { comesFirst, openNote } from "./status";

type Company = {
  state: Seats; round: RoundView; before?: RoundView; minMembers: number;
  /** This wallet is in the open round. */
  mine: boolean;
  /** This visitor was in the round that has just closed and is not looking for one now. An earlier user of the same guest wallet does not count. */
  justIn: boolean;
  /** House wallets in the open round. */
  seated: number;
  /** The round before, or an older one, is there to be finished (`comesFirst` of status.ts): that comes before any new round. */
  unfinished: boolean;
};

/** A guest wallet from which this browser has sent nothing: whatever it is in, an earlier visitor put it there. */
export function useNewGuest(): boolean {
  const { signer } = useSigner();
  return useActivity(signer?.address).length === 0 && signer?.kind === "guest" && !signer.paid;
}

/** A guest wallet that this browser never took into a round. It may have paid since: a seat it has is still an earlier visitor's. */
export function useBorrowedSeat(): boolean {
  const { signer } = useSigner();
  return !useActivity(signer?.address).some((a) => /^(Joined|Left (the|with))/.test(a.title)) && signer?.kind === "guest"; // the titles of money.ts
}

/** Null while it is not known, on the rescue demo pool, and for the staged cast, which films scenes of its own. */
export function useCompany(d: Deployment | null): Company | null {
  const cast = useCast();
  const { signer, fuel } = useSigner();
  const pool = usePool(d).data;
  const round = useRound(d, pool?.currentRound).data;
  const before = useRound(d, pool && pool.currentRound > 1 ? pool.currentRound - 1 : undefined).data;
  const now = useChainTime();
  const status = useRoundStatus(d, before);
  const older = useOlder(d);
  const unpaid = useUnpaid(d, before);
  const borrowed = useBorrowedSeat();
  const own = signer && cast.labels[signer.address];
  if (!pool || !round || !older || round.state !== "open" || now === undefined || onRescueDemo() || (own && own.role !== GUEST_ROLE)) return null;
  if (pool.currentRound > 1 && (!before || before.state === "open")) return null; // read a moment too early: it has closed since
  const house = houseOf(cast);
  const state = seats({
    minMembers: pool.minMembers, members: round.members, me: signer?.address, house, before, now,
    fuelled: !fuel?.keeperOut && !fuel?.houseOut,
  });
  return {
    state, round, before, minMembers: pool.minMembers, mine: sits(signer?.address, round),
    unfinished: (!!status && comesFirst(status, sits(signer?.address, { members: unpaid ?? [] }))) || older.some((r) => comesFirst(r.status, r.owed)),
    justIn: state === "unsure" && sits(signer?.address, before) && !borrowed, seated: house.filter((h) => sits(h, round)).length,
  };
}

/** True while a join would only wait and nothing else is to be finished: then the replay is the main thing to do, and joining the second. */
export function useReplayFirst(d: Deployment | null): boolean {
  const company = useCompany(d);
  return hasReplay && !!company && company.state !== "enough" && !company.unfinished && !company.justIn;
}

export function NoCompany({ d }: { d: Deployment }) {
  const company = useCompany(d);
  const { signer } = useSigner();
  const handles = useHandles(d, signer?.address);
  // Not before it is known whether this guest wallet can pay: then a line is enough, and the panel must not flash before it.
  if (!company || (signer?.kind === "guest" && !handles)) return null;
  const canPay = signer?.kind === "guest" && !isZero(handles?.share);
  const { state, round, before, minMembers, mine, justIn, seated, unfinished } = company;
  const note = openNote({ id: round.id, members: round.members.length, minMembers, mine, seated, company: state, before: before?.id, unfinished, other: justIn || !!signer?.paid || canPay });
  if (!note) return null;
  if (note.form === "line") return <p className="hint" data-testid="house-returning">{note.text}</p>;
  return (
    <section className="panel" data-testid="no-company">
      <h2>{note.title}</h2>
      {hasReplay && <p className="cta"><Link className="button" data-testid="replay-instead" to="/replay">Watch a real round (no wallet)</Link></p>}
      <p>{note.text}</p>
    </section>
  );
}
