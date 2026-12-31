// Which round comes first. The page of a round (page.tsx) has its button, and every other page a line that leads to it
// (reminder.tsx).
import type { Address, Deployment, RoundView } from "@float/core";
import { captureMode } from "../../app/env";
import { usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Fold } from "../../components/Fold";
import { useFigures } from "../actions/figures";
import { useBorrowedSeat, useNewGuest } from "./company";
import { sits as has, useOlder, useRoundStatus, type Judged } from "./facts";
import { useUnpaid } from "./finish";
import { pickRound, STUCK, type Status } from "./status";

export const canFinish = (round: RoundView, minMembers: number, unpaid: Address[] | undefined) =>
  round.state === "open" ? round.members.length >= minMembers : !round.rescued && (round.state === "closed" || !!unpaid?.length);

function useLastTwo(d: Deployment | null) {
  const id = usePool(d).data?.currentRound;
  const current = useRound(d, id).data;
  const previous = useRound(d, id && id > 1 ? id - 1 : undefined).data;
  return { current, previous, unpaid: useUnpaid(d, previous), id };
}

/** The rounds that hold money of this wallet right now: it is in neither of its two balances. */
export function useWaitingRounds(d: Deployment | null, who: Address | undefined): number[] {
  const { current, previous, unpaid } = useLastTwo(d);
  const older = (useOlder(d) ?? []).filter((r) => has(who, { members: r.unpaid! }));
  const waits = previous && (previous.state === "open" ? has(who, previous) : has(who, { members: unpaid ?? [] }));
  return [...older.map((r) => r.id).sort((a, b) => a - b), ...(waits ? [previous.id] : []), ...(has(who, current) ? [current!.id] : [])];
}

type Next = Judged & { also: string };

/** The round this visitor should look at first: pickRound of status.ts, given what is on the chain. */
export function useNext(d: Deployment | null): Next | null {
  const { signer } = useSigner();
  const { current, previous, unpaid } = useLastTwo(d);
  const { wanted, handles } = useFigures();
  const older = useOlder(d) ?? [];
  const [now, before] = [useRoundStatus(d, current), useRoundStatus(d, previous)];
  const me = useBorrowedSeat() ? undefined : signer?.address;
  // An earlier visitor may have left this guest wallet in a round. That is on the round's own card, and not this visitor's next step.
  const newGuest = useNewGuest();
  const rounds: Judged[] = [
    ...older,
    ...(previous && before ? [{ id: previous.id, round: previous, unpaid, status: before, mine: has(me, previous), owed: before.phase !== "paid" && has(me, previous.state === "settled" ? { members: unpaid ?? [] } : previous), result: previous.state === "settled" && !wanted && !!handles }] : []),
    ...(current && now ? [{ id: current.id, round: current, status: now, mine: has(me, current), owed: has(me, current), current: true }] : []),
  ];
  const pick = pickRound(rounds, !!signer?.paid || captureMode());
  const next = pick && { ...rounds.find((r) => r.id === pick.id)!, also: pick.also };
  return newGuest && !next?.status.busy ? null : next; // their first step is to pay
}

export const Detail = ({ status: s, also }: { status: Status; also?: string }) => (
  <>
    {s.detail}
    {s.slow && <>{" "}<span data-testid="slow-state">{s.slow}</span></>}
    {also && <>{" "}{also}</>}
  </>
);

const Stuck = ({ status: { stuck }, open }: { status: Status; open?: boolean }) => (stuck ? <Fold title={STUCK} id="if-stuck" open={open}><p>{stuck}</p></Fold> : null);

/** The sentence of status.ts about one round. `open`: with what is folded away elsewhere. */
export function StatusText({ status, also, open }: { status: Status; also?: string; open?: boolean }) {
  return (
    <div className="round-says">
      <p data-testid="round-status" data-phase={status.phase}><b>{status.headline}</b> <Detail status={status} also={also} /></p>
      <Stuck status={status} open={open} />
    </div>
  );
}

export const LABEL = { finish: "Finish this round", retry: "Try to settle it again", payout: "Pay out this round" } as const;
