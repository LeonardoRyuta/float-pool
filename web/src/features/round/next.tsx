// The one thing to do next about your own round, always in view at the top of the page: joining puts you into a round that
// somebody has to finish, and the round itself may be a screen further down.
import type { Address, Deployment, RoundView } from "@float/core";
import { captureMode } from "../../app/env";
import { usePool, useRound, useStuckRounds } from "../../app/queries";
import { useActivity } from "../../app/stores";
import { useSigner } from "../../app/signer";
import { AsksToFinish, AsksToShow } from "../actions/asks";
import { askForFigures, useFigures } from "../actions/figures";
import { Progress } from "../actions/parts";
import { useRun, useTask } from "../actions/session";
import { useCompany } from "./company";
import { sits as has, useRoundStatus } from "./facts";
import { finishRound, useUnpaid } from "./finish";
import { unfinished, type Status } from "./status";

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
  const waits = previous && (previous.state === "open" ? has(who, previous) : !!who && !!unpaid?.some((m) => m.toLowerCase() === who.toLowerCase()));
  return [...stuck.map((r) => r.id).reverse(), ...(waits ? [previous.id] : []), ...(has(who, current) ? [current!.id] : [])];
}

type Next = { round: RoundView; unpaid?: Address[] };

/** The round this visitor should look at first: their own, or one that waits for anybody to finish it. */
export function useNext(d: Deployment | null): Next | null {
  const { signer } = useSigner();
  const min = usePool(d).data?.minMembers ?? 3;
  const { current, previous, unpaid, id } = useLastTwo(d);
  const { wanted, handles } = useFigures();
  const me = signer?.address;
  // An earlier visitor may have used this guest wallet in the last round: that result is not this visitor's to look at first.
  const newGuest = useActivity(me).length === 0 && signer?.kind === "guest";
  const stuck = useStuckRounds(d, me, id).find((r) => r.rescueOpen || r.state === "settled");
  const state = useRoundStatus(d, previous);
  if (previous && has(me, previous) && canFinish(previous, min, unpaid)) return { round: previous, unpaid };
  if (stuck) return { round: stuck };
  if (current && has(me, current)) return { round: current };
  if (previous && has(me, previous) && previous.state === "settled" && !wanted && handles && !newGuest) return { round: previous };
  // Somebody else's round that nobody has moved on for a while. Not over a payment somebody came to see, nor on film.
  if (previous && state && unfinished(state) && !has(me, previous) && !signer?.paid && !captureMode() && canFinish(previous, min, unpaid) && (state.busy || !state.recent))
    return { round: previous, unpaid };
  return null;
}

/** The sentence of status.ts about one round. */
export function StatusText({ status: s }: { status: Status }) {
  return (
    <p data-testid="round-status" data-phase={s.phase}>
      <b>{s.headline}</b> {s.detail}
      {s.slow && <>{" "}<span data-testid="slow-state">{s.slow}</span></>}
    </p>
  );
}

const LABEL = { finish: "Finish this round", retry: "Try to settle it again", payout: "Pay out this round" } as const;

export function NextStep({ d }: { d: Deployment }) {
  const next = useNext(d);
  const { signer } = useSigner();
  const status = useRoundStatus(d, next?.round);
  const lonely = useCompany(d);
  const run = useRun();
  const task = useTask();
  if (!next || !status) return null;
  const { round, unpaid } = next;
  const { action, phase } = status;
  const key = `round-${round.id}`;
  const payout = action === "payout";
  // While we record, our keeper pays everyone out in those seconds.
  const pressable = signer && (payout ? !captureMode() || status.busy : action === "finish" || action === "retry" || action === "rescue");
  // The main thing for a member; for somebody else only while they could not start a round of their own.
  const main = !payout && (has(signer?.address, round) || (!!lonely && lonely.state !== "enough"));
  return (
    <section className={`next ${payout ? "next-calm" : ""}`} data-testid="next-step" aria-live="polite">
      <StatusText status={status} />
      {pressable && (
        <button className={main ? "button" : "button secondary"} data-testid="next-finish" disabled={!!task} onClick={() => run(key, "Reading the round", (s) => finishRound(s, round.id))}>
          {action === "rescue" ? `Rescue round ${round.id}` : LABEL[action as keyof typeof LABEL]}
        </button>
      )}
      {phase === "filling" && (
        <button className="button secondary" data-testid="next-see" onClick={() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
          See the round
        </button>
      )}
      {action === "balance" && signer && (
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
      {pressable && !task && <AsksToFinish round={round} unpaid={unpaid} />}
      {action === "balance" && <AsksToShow />}
      <Progress of={key} />
    </section>
  );
}
