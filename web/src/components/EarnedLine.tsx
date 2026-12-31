// That the money in the pool earns, as a figure anyone can check: a recorded deposit of ours, the shares its round gave for
// it (public) and Venus's exchange rate now (public). Nothing is decrypted for it.
import { formatDollars, readRound, sharesToDollars } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useOpenCard } from "../app/card";
import { bundledRuns } from "../app/cast";
import { pc, shownDeployment } from "../app/env";
import { usePool } from "../app/queries";
import { UNANSWERED, useReadAge } from "./ReadAge";

/** The first deposit we recorded into this pool. */
function firstJoin(pool: string | undefined) {
  const joins = bundledRuns
    .filter((r) => r.deployment.pool.toLowerCase() === pool?.toLowerCase())
    .flatMap((r) => r.steps.filter((s) => s.kind === "join" && s.tx && s.round && s.expectStatus === "success" && s.disclosedByUs?.joinDollarUnits));
  return joins.sort((a, b) => a.at.localeCompare(b.at))[0];
}

export function EarnedLine() {
  const d = shownDeployment();
  const openCard = useOpenCard();
  const join = firstJoin(d?.pool);
  const pool = usePool(d);
  const rate = pool.data?.exchangeRate;
  const age = useReadAge(pool);
  const given = useQuery({
    queryKey: ["earned-line", d?.pool, join?.round], enabled: !!d && !!join, staleTime: Infinity,
    queryFn: async () => (await readRound(pc, d!, join!.round!)).sharesPerDollar ?? null,
  }).data;
  if (!join) return null;
  const put = BigInt(join.disclosedByUs!.joinDollarUnits!);
  const day = new Date(join.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  const sentence = (worth: string, ago: string) => (
    <>
      It earns: <b>{formatDollars(put)} U</b> that we put into round {join.round} on {day} is worth <b>{worth} U</b> at the shares that
      round gave and Venus's rate, read {ago}. The {formatDollars(put)} is an amount we chose.{" "}
    </>
  );
  // Until the chain has answered, the line's room is kept, so that what follows does not jump.
  if (!given || rate === undefined || !age)
    return <p className="room" aria-hidden="true">{sentence("000.0000", "00 s ago")}<button className="quiet" tabIndex={-1}>See the deposit</button></p>;
  const now = sharesToDollars((put * given) / 1_000_000_000n, rate);
  if (now - put < 100n) return null; // less than the four decimals shown
  const exact = `${now / 1_000_000n}.${String((now % 1_000_000n) / 100n).padStart(4, "0")}`;
  return (
    <p data-testid="earned-line">
      {sentence(exact, age.ago)}
      <button className="quiet" onClick={() => openCard(join.tx!)}>See the deposit</button>
      {age.unanswered && <> {UNANSWERED}</>}
    </p>
  );
}
