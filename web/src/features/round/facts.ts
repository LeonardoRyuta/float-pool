// Gathers what status.ts judges: chain reads, and what this page itself is doing with a round.
import type { Deployment, RoundView } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useCast } from "../../app/cast";
import { pc } from "../../app/env";
import { useChainTime, usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useRefusal } from "../../app/stores";
import { houseOf } from "../actions/figures";
import { useTask } from "../actions/session";
import { useRoundTimes } from "../safety/times";
import { useUnpaid } from "./finish";
import { statusOf, type Status, type Viewer } from "./status";

export const sits = (who: string | undefined, r: { members: readonly string[] } | undefined) =>
  !!who && !!r?.members.some((m) => m.toLowerCase() === who.toLowerCase());

/** The chain's time of a block; it never changes. */
const useBlockTime = (block: number | undefined) =>
  useQuery({ queryKey: ["block-time", block], enabled: !!block, staleTime: Infinity, queryFn: async () => Number((await pc.getBlock({ blockNumber: BigInt(block!) })).timestamp) }).data;

export function useRoundStatus(d: Deployment | null, round: RoundView | undefined): Status | null {
  const { signer } = useSigner();
  const pool = usePool(d).data;
  const before = useRound(d, round?.state === "open" && round.id > 1 ? round.id - 1 : undefined).data;
  const unpaid = useUnpaid(d, round);
  const now = useChainTime();
  const settledAt = useBlockTime(round?.state === "settled" && unpaid?.length ? round.settledBlock : undefined);
  const times = useRoundTimes(d);
  const task = useTask();
  const house = houseOf(useCast()).filter((h) => sits(h, round)).length >= 2;
  const refused = useRefusal(d?.pool, round?.id);
  if (!round) return null;
  const last = round.state === "open" ? before?.closedAt : round.state === "closed" ? round.closedAt : settledAt;
  const viewer: Viewer = !signer ? "visitor" : sits(signer.address, round) ? "member" : signer.paid ? "payee" : "other";
  const own = task?.round?.id === round.id ? { step: task.round.step, seconds: Math.max(0, (Date.now() - task.round.at) / 1000) } : undefined;
  return statusOf({
    id: round.id, state: round.state, rescueOpen: round.rescueOpen, rescued: round.rescued,
    members: round.members.length, minMembers: pool?.minMembers ?? 3, viewer, house,
    since: now !== undefined && last !== undefined ? Math.max(0, now - last) : undefined,
    rescueAt: round.deadline ? new Date(round.deadline * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : undefined,
    unpaid: unpaid?.length, owed: !!unpaid && sits(signer?.address, { members: unpaid }),
    own, refused, usual: times?.count ? times.medianSeconds : undefined,
  });
}
