// The proof line on the home page. The amounts in and out are sums of what we disclosed for the bundled netted run; the
// net is that round's public figure, read from the chain. No run, no line: nothing here is a literal.
import { castFromRuns, formatDollars, movedVersusSeen, readRound, txUrl, type EvidenceRun, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useOpenCard } from "../app/card";
import { bundledRuns, byLead } from "../app/cast";
import { pc } from "../app/env";
import { useWaiting } from "./Reading";

const WORDS = ["no", "one", "two", "three", "four", "five", "six"];
function word(n: number, first = false) {
  const w = WORDS[n] ?? String(n);
  return first ? w[0]!.toUpperCase() + w.slice(1) : w;
}

/** Set only by the e2e harness. The line says so when it is used. */
export function fixtureRuns(): EvidenceRun[] | null {
  try {
    return JSON.parse(sessionStorage.getItem("float.fixtureRuns") ?? "null") as EvidenceRun[] | null;
  } catch {
    return null;
  }
}

function netted(runs: EvidenceRun[]) {
  const cast = castFromRuns(runs);
  for (const run of runs.filter((r) => r.name.startsWith("netted")).sort(byLead))
    for (const round of run.rounds) {
      const found = Object.entries(cast.disclosed).find(([k]) => k.toLowerCase() === `${run.deployment.pool}:${round.id}`.toLowerCase())?.[1];
      const sum = (side: Record<string, string>) => Object.values(side).reduce((t, v) => t + BigInt(v), 0n);
      if (!found || !round.settleTx || Object.keys(found.exits).length === 0) continue;
      const [joiners, leavers] = [Object.keys(found.joins).length, Object.keys(found.exits).length]; // nobody is on both sides of a round
      return { run, cast, id: round.id, settleTx: round.settleTx as Hash, net: BigInt(round.net ?? 0), joiners, leavers, joins: sum(found.joins), exits: sum(found.exits) };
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
  });
  const wait = useWaiting(seen.isError);
  if (!line) return null;
  // No answer from the chain: the figure of the recorded run, called that. A chain that contradicts it still hides the line.
  const recorded = !seen.data && (wait.late || seen.isError);
  // Until the chain has answered, the line's room is kept, so that what follows does not jump.
  const room = !recorded && !seen.data;
  if (!recorded && !room && !seen.data?.matchesChain) return null;
  const net = seen.data && !recorded ? seen.data.seenDollarUnits : line.net;
  // In the room nothing is shown or named: the same words, so that they have their place when they come.
  const id = (name: string) => (room ? undefined : name);
  return (
    <p className={room ? "net-line room" : "net-line"} data-testid={id("net-line")} aria-hidden={room || undefined}>
      <b data-testid={id("net-delta")}>{formatDollars(line.joins)} in, {formatDollars(line.exits)} out, Venus saw {formatDollars(net)}.</b> From our own test: {word(line.joiners + line.leavers)} test wallets of ours in one round. {word(line.joiners, true)} put in{" "}
      <b>{formatDollars(line.joins)} U</b>, {word(line.leavers)} took out <b>{formatDollars(line.exits)}</b>{" "}
      <span className="disclosed" data-testid={id("net-line-label")}>(amounts we chose, not readable on chain)</span>. Venus saw one
      deposit of{" "}
      <button className="quiet" onClick={() => openCard(line.settleTx)}>{formatDollars(net)}</button>
      {" "}(<a href={txUrl(line.settleTx)} target="_blank" rel="noreferrer" data-testid={id("net-line-tx")}>the transaction</a>).
      {recorded && <span data-testid="net-line-recorded"> Our record of {line.run.startedAt.slice(0, 10)}: {wait.record}.</span>}
      {fixture && <small> Test fixture, not a real run.</small>}
    </p>
  );
}
