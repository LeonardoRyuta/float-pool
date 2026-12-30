// How long rounds take, from close to settled. Public reads only.
import { Link } from "react-router-dom";
import { bundledRuns } from "../../app/cast";
import { shownDeployment } from "../../app/env";
import { usePool, useRecentRounds } from "../../app/queries";
import { useRoundTimes } from "./times";
import "./safety.css";

export function RecentRounds() {
  const d = shownDeployment();
  const times = useRoundTimes(d);
  const rounds = useRecentRounds(d, usePool(d).data?.currentRound);
  if (!times) return null;
  // The one unsettled round on the main pool is a recorded run of ours: the key network's silence was staged to show a rescue.
  const rescue = bundledRuns.find((r) => r.name.startsWith("rescue") && r.deployment.pool.toLowerCase() === d?.pool.toLowerCase());
  const staged = times.unsettledIds.filter((id) => rescue?.steps.some((s) => s.round === id)).length;
  // The times are read less often than the rounds: a round this page already shows as settled is not called unsettled.
  const done = times.unsettledIds.filter((id) => rounds.some((r) => r.id === id && r.state === "settled")).length;
  const others = times.unsettled - staged - done;
  return (
    <p className="recent-rounds" data-testid="recent-rounds">
      {times.count === 0
        ? "No round has been settled yet, so there is no usual time to show."
        : `From close to settled, recent rounds: median ${times.medianSeconds} s, worst ${times.worstSeconds} s (last ${times.count + times.unsettled}, read from chain).`}
      {times.count > 0 && staged > 0 && <> {staged} was rescued on purpose: <Link to={`/replay/${rescue!.name}`}>see the run</Link>.</>}
      {times.count > 0 && others > 0 && ` ${others} of them not settled.`}
    </p>
  );
}
