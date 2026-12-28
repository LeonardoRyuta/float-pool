// Gathers what status.ts judges: chain reads, and what this page itself is doing with a round.
import type { Address, Deployment, RoundView } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useCast } from "../../app/cast";
import { onRescueDemo, pc } from "../../app/env";
import { useChainTime, useOlderRounds, usePool, useReadySince, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useRefusals } from "../../app/stores";
import { houseOf } from "../actions/figures";
import { useTask } from "../actions/session";
import { useRoundTimes } from "../safety/times";
import { useUnpaid } from "./finish";
import { statusOf, type Refusal, type Seen, type Status, type Viewer } from "./status";

export const sits = (who: string | undefined, r: { members: readonly string[] } | undefined) =>
  !!who && !!r?.members.some((m) => m.toLowerCase() === who.toLowerCase());

/** The chain's time of a block; it never changes. */
const useBlockTime = (block: number | undefined) =>
  useQuery({ queryKey: ["block-time", block], enabled: !!block, staleTime: Infinity, queryFn: async () => Number((await pc.getBlock({ blockNumber: BigInt(block!) })).timestamp) }).data;

type Known = { unpaid?: readonly string[]; /** Its last step on the chain; for an open round the close of the one before. */ last?: number; refused?: Refusal; /** Since when an open round could close at the latest. */ ready?: number };

/** Everything but the round itself, once for however many rounds are judged. */
function useJudge(d: Deployment | null): (round: RoundView, known: Known) => Status {
  const { signer, fuel } = useSigner();
  const pool = usePool(d).data;
  const now = useChainTime();
  const times = useRoundTimes(d);
  const task = useTask();
  const houses = houseOf(useCast());
  return (round, { unpaid, last, refused, ready }) => {
    const viewer: Viewer = !signer ? "visitor" : sits(signer.address, round) ? "member" : signer.paid ? "payee" : "other";
    const own = task?.round?.id === round.id ? { step: task.round.step, seconds: Math.max(0, (Date.now() - task.round.at) / 1000) } : undefined;
    return statusOf({
      id: round.id, state: round.state, rescueOpen: round.rescueOpen, rescued: round.rescued,
      members: round.members.length, minMembers: pool?.minMembers ?? 3, viewer, house: houses.filter((h) => sits(h, round)).length >= 2,
      // Our keeper takes no part in the rescue demo pool, so nothing there says anything about it.
      ready: !onRescueDemo() && now !== undefined && ready !== undefined ? Math.max(0, now - ready) : undefined,
      others: round.members.some((m) => !sits(m, { members: houses })), keeperOut: fuel?.keeperOut,
      passed: pool ? Math.max(0, pool.currentRound - 1 - round.id) : 0,
      since: now !== undefined && last !== undefined ? Math.max(0, now - last) : undefined,
      rescueAt: round.deadline ? new Date(round.deadline * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : undefined,
      unpaid: unpaid?.length, owed: !!unpaid && sits(signer?.address, { members: unpaid }),
      own, refused, usual: times?.count ? times.medianSeconds : undefined,
    });
  };
}

export function useRoundStatus(d: Deployment | null, round: RoundView | undefined): Status | null {
  const before = useRound(d, round?.state === "open" && round.id > 1 ? round.id - 1 : undefined).data;
  const unpaid = useUnpaid(d, round);
  const settledAt = useBlockTime(round?.state === "settled" && unpaid?.length ? round.settledBlock : undefined);
  const refused = useRefusals(d?.pool, round ? [round.id] : []);
  const ready = useReadySince(d, round, usePool(d).data?.minMembers);
  const judge = useJudge(d);
  if (!round) return null;
  return judge(round, { unpaid, ready, last: round.state === "open" ? before?.closedAt : round.state === "closed" ? round.closedAt : settledAt, refused: refused(round.id) });
}

export type Judged = Seen & { round: RoundView; unpaid?: Address[] };

/** The rounds before the last two that still wait, judged like any other. Undefined until it is known whether there are any. */
export function useOlder(d: Deployment | null): Judged[] | undefined {
  const me = useSigner().signer?.address;
  const older = useOlderRounds(d, usePool(d).data?.currentRound);
  const refused = useRefusals(d?.pool, older?.map((o) => o.round.id) ?? []);
  const judge = useJudge(d);
  return older?.map(({ round, unpaid, settledAt }) => ({
    id: round.id, round, unpaid, mine: sits(me, round), owed: sits(me, { members: unpaid }),
    status: judge(round, { unpaid, last: round.state === "closed" ? round.closedAt : settledAt, refused: refused(round.id) }),
  }));
}
