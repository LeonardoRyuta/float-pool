// The one thing to do next about your own round, always in view at the top of the page: joining puts you into a round that
// somebody has to finish, and the round itself may be a screen further down.
import type { Address, Deployment, RoundView } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useCast } from "../../app/cast";
import { captureMode } from "../../app/env";
import { useChainTime, usePool, useRound, useStuckRounds } from "../../app/queries";
import { useActivity } from "../../app/stores";
import { useSigner } from "../../app/signer";
import { AsksToFinish, AsksToShow } from "../actions/asks";
import { askForFigures, EVERY, houseOf, useFigures } from "../actions/figures";
import { Progress } from "../actions/parts";
import { useRun, useTask } from "../actions/session";
import { useRoundTimes } from "../safety/times";
import { finishRound, unpaidMembers } from "./finish";

const has = (round: RoundView | undefined, who: Address | undefined) => !!who && !!round?.members.some((m) => m.toLowerCase() === who.toLowerCase());

/** Members of a closed round still waiting for their money. */
export const useUnpaid = (d: Deployment | null, round: RoundView | undefined) =>
  useQuery({
    queryKey: ["unpaid", d?.pool, round?.id, round?.state],
    enabled: !!d && !!round && round.state !== "open",
    // Once everyone is paid nothing can change.
    refetchInterval: (q) => (q.state.data?.length === 0 ? false : EVERY),
    queryFn: () => unpaidMembers(d!, round!.id, round!.members),
  }).data;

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
  const { current, previous, unpaid, id } = useLastTwo(d);
  const stuck = useStuckRounds(d, who, id);
  const waits = previous && (previous.state === "open" ? has(previous, who) : !!who && !!unpaid?.some((m) => m.toLowerCase() === who.toLowerCase()));
  return [...stuck.map((r) => r.id).reverse(), ...(waits ? [previous.id] : []), ...(has(current, who) ? [current!.id] : [])];
}

type Next = { kind: "finish" | "wait" | "show"; round: RoundView; unpaid?: Address[] };

export function useNext(d: Deployment | null): Next | null {
  const { signer } = useSigner();
  const min = usePool(d).data?.minMembers ?? 3;
  const { current, previous, unpaid, id } = useLastTwo(d);
  const { wanted, handles } = useFigures();
  const me = signer?.address;
  // An earlier visitor may have used this guest wallet in the last round: that result is not this visitor's to look at first.
  const newGuest = useActivity(me).length === 0 && signer?.kind === "guest";
  const stuck = useStuckRounds(d, me, id).find((r) => r.rescueOpen || r.state === "settled");
  if (previous && has(previous, me) && canFinish(previous, min, unpaid)) return { kind: "finish", round: previous, unpaid };
  if (stuck) return { kind: "finish", round: stuck };
  if (current && has(current, me)) return { kind: canFinish(current, min, undefined) ? "finish" : "wait", round: current };
  if (previous && has(previous, me) && previous.state === "settled" && !wanted && handles && !newGuest) return { kind: "show", round: previous };
  return null;
}

const LONG_AGO_S = 600;
/** "12 min", "5 h", "3 days". */
const span = (s: number) => (s < 5400 ? `${Math.round(s / 60)} min` : s < 172_800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86_400)} days`);

export function NextStep({ d }: { d: Deployment }) {
  const next = useNext(d);
  const { signer } = useSigner();
  const min = usePool(d).data?.minMembers ?? 3;
  const times = useRoundTimes(d);
  const run = useRun();
  const task = useTask();
  const house = houseOf(useCast());
  const now = useChainTime();
  const lastClose = useLastTwo(d).previous?.closedAt;
  if (!next || !signer) return null;
  const { kind, round, unpaid } = next;
  const key = `round-${round.id}`;
  const missing = min - round.members.length;
  const usual = times?.count ? `${times.medianSeconds} s, the median of recent rounds` : undefined;
  const payout = kind === "finish" && round.state === "settled";
  const owed = !!unpaid && has({ ...round, members: unpaid }, signer.address);
  const offered = kind === "finish" && !(payout && captureMode()); // while we record, our keeper pays everyone out in those seconds
  // Whether our keeper runs is not on the chain. So the member's own press is always the way on, and the keeper only a maybe,
  // named where both house wallets sit: only it seats two.
  const quiet = now !== undefined && lastClose ? now - lastClose : 0;
  const keeper = house.filter((h) => has(round, h)).length >= 2 &&
    ` Our keeper does it too, but only while it runs${round.state === "open" && quiet > LONG_AGO_S ? `; the last round closed ${span(quiet)} ago` : ""}.`;
  return (
    <section className={`next ${payout ? "next-calm" : ""}`} data-testid="next-step" aria-live="polite">
      <p>
        {kind === "show" ? (
          <><b>Round {round.id} is settled and paid out.</b> See what you hold now.</>
        ) : kind === "wait" ? (
          <>
            <b>You are in round {round.id}.</b> It needs {missing} more {missing === 1 ? "member" : "members"} to close, and nothing happens until
            then. You can take your part back at any time.
          </>
        ) : payout ? (
          <><b>Round {round.id} is settled.</b> {round.members.length - (unpaid?.length ?? 0)} of {round.members.length} members paid out{owed ? "; yours is still to come" : ", you among them"}.{" "}
          Whoever settled it usually pays out the rest within seconds.{offered && " If the count stands still, press the button: one press pays everyone."}</>
        ) : round.state === "open" ? (
          <><b>You are in round {round.id}. Next: finish it.</b> It has {round.members.length} members, so it can close, and anyone can do it: press the button now.{keeper}</>
        ) : round.rescueOpen ? (
          <><b>Round {round.id} was not settled in time.</b> Rescue returns every member's exact amount.</>
        ) : (
          <><b>Round {round.id} is closed. Next: finish it.</b> Then everyone in it is paid out.{keeper}</>
        )}
      </p>
      {(offered || (payout && !!task)) && (
        <button className={payout ? "button secondary" : "button"} data-testid="next-finish" disabled={!!task} onClick={() => run(key, "Reading the round", (s) => finishRound(s, round.id, usual))}>
          {round.rescueOpen ? `Rescue round ${round.id}` : payout ? "Pay out this round" : "Finish this round"}
        </button>
      )}
      {kind === "wait" && (
        <button className="button secondary" data-testid="next-see" onClick={() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
          See the round
        </button>
      )}
      {kind === "show" && (
        <button
          className="button" data-testid="next-balance"
          onClick={() => {
            askForFigures(signer.address);
            document.getElementById("balance")?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}
        >
          Open my balance
        </button>
      )}
      {offered && !task && <AsksToFinish round={round} unpaid={unpaid} />}
      {kind === "show" && <AsksToShow />}
      <Progress of={key} />
    </section>
  );
}
