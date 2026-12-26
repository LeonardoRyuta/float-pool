// The proof line on the home page. The amounts in and out are sums of what we disclosed for the bundled netted run; the
// net is that round's public figure, read from the chain. No run, no line: nothing here is a literal.
import { castFromRuns, formatDollars, movedVersusSeen, readRound, txUrl, type EvidenceRun, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useOpenCard } from "../app/card";
import { bundledRuns } from "../app/cast";
import { pc } from "../app/env";

const WORDS = ["no", "one", "two", "three", "four", "five", "six"];

/** Set only by the e2e harness. The line says so when it is used. */
function fixtureRuns(): EvidenceRun[] | null {
  try {
    return JSON.parse(sessionStorage.getItem("float.fixtureRuns") ?? "null") as EvidenceRun[] | null;
  } catch {
    return null;
  }
}

function netted(runs: EvidenceRun[]) {
  const cast = castFromRuns(runs);
  for (const run of runs.filter((r) => r.name.startsWith("netted")))
    for (const round of run.rounds) {
      const found = Object.entries(cast.disclosed).find(([k]) => k.toLowerCase() === `${run.deployment.pool}:${round.id}`.toLowerCase())?.[1];
      const sum = (side: Record<string, string>) => Object.values(side).reduce((t, v) => t + BigInt(v), 0n);
      if (!found || !round.settleTx || Object.keys(found.exits).length === 0) continue;
      const people = new Set([...Object.keys(found.joins), ...Object.keys(found.exits)].map((a) => a.toLowerCase())).size;
      return { run, cast, id: round.id, settleTx: round.settleTx as Hash, people, joins: sum(found.joins), exits: sum(found.exits) };
    }
  return null;
}

export function NetLine() {
  const fixture = fixtureRuns();
  const line = netted(fixture ?? bundledRuns);
  const openCard = useOpenCard();
  const seen = useQuery({
    queryKey: ["net-line", line?.run.deployment.pool, line?.id],
    enabled: !!line,
    queryFn: async () => movedVersusSeen(line!.cast, line!.run.deployment, await readRound(pc, line!.run.deployment, line!.id)),
  }).data;
  if (!line || !seen?.matchesChain) return null;
  return (
    <p className="net-line" data-testid="net-line">
      From our own test: {WORDS[line.people] ?? line.people} test wallets of ours put in <b>{formatDollars(line.joins)} U</b> and took out{" "}
      <b>{formatDollars(line.exits)}</b>{" "}
      <span className="disclosed" data-testid="net-line-label">(amounts we chose, not readable on chain)</span>. Venus saw one
      deposit of{" "}
      <button className="quiet" onClick={() => openCard(line.settleTx)}>{formatDollars(seen.seenDollarUnits)}</button>
      {" "}(<a href={txUrl(line.settleTx)} target="_blank" rel="noreferrer" data-testid="net-line-tx">the transaction</a>).
      {fixture && <small> Test fixture, not a real run.</small>}
    </p>
  );
}
