// The disclosed-amounts toggle: do the amounts we say we chose add up to the net Venus actually saw?
import { castFromRuns, formatDollars, movedVersusSeen, readRound } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { pc } from "../../app/env";
import { Pending } from "../../components/Pending";
import { roundIds, type Replay } from "./data";

function RoundSum({ replay: { run, fixture }, id }: { replay: Replay; id: number }) {
  const cast = castFromRuns([run]);
  const found = Object.entries(cast.disclosed).find(([k]) => k.toLowerCase() === `${run.deployment.pool}:${id}`.toLowerCase())?.[1];
  const round = useQuery({ queryKey: ["replay-round", fixture, run.name, id], queryFn: () => readRound(pc, run.deployment, id), enabled: !!found });
  if (!found) return null;
  const sum = (side: Record<string, string>) => Object.values(side).reduce((t, v) => t + BigInt(v), 0n);
  const [joins, exits] = [sum(found.joins), sum(found.exits)];
  if (joins + exits === 0n) return null;
  const chosen = `${formatDollars(joins)} U in, ${formatDollars(exits)} U out`;
  let line;
  if (round.isError) line = <p className="mark mark-skip">{chosen}. Not re-checked: the round could not be read.</p>;
  else if (!round.data) line = <Pending step="Reading the round from the chain" />;
  else {
    const seen = movedVersusSeen(cast, run.deployment, round.data);
    const listed = new Set([...Object.keys(found.joins), ...Object.keys(found.exits)].map((a) => a.toLowerCase()));
    if (!seen) line = <p className="mark mark-skip">{chosen}. The round is not settled, so there is no public net to compare.</p>;
    else if (!round.data.members.every((m) => listed.has(m.toLowerCase())))
      line = <p className="mark mark-skip">{chosen}. This file does not list every member's amount, so the sum cannot be checked.</p>;
    else if (!seen.matchesChain)
      line = <p className="mark mark-fail">{chosen}. These do not add up to the net Venus saw, {formatDollars(seen.seenDollarUnits)} U.</p>;
    else
      line = (
        <p className="mark mark-pass" data-testid="moved-vs-seen">
          {joins > 0n && exits > 0n
            ? <>{chosen}, both sealed; Venus saw {formatDollars(seen.seenDollarUnits)} U.</>
            : <>{chosen}, each amount sealed; Venus saw {formatDollars(seen.seenDollarUnits)} U.</>}{" "}
          The sum matches the public net.
        </p>
      );
  }
  return <li><b>Round {id}</b>{line}</li>;
}

export function Sums({ replay, on, toggle }: { replay: Replay; on: boolean; toggle(): void }) {
  return (
    <section className="panel">
      <label className="toggle">
        <input type="checkbox" data-testid="replay-disclosed-toggle" checked={on} onChange={toggle} />
        Amounts we chose (disclosed by us, not readable on chain)
      </label>
      {on && (
        <ul className="sums">
          {roundIds(replay.run).map((id) => <RoundSum key={id} replay={replay} id={id} />)}
        </ul>
      )}
    </section>
  );
}
