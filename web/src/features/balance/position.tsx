// What a balance is made of: put in, earned, and how fast it grows. What it put in and earned is shown only when nothing but
// joins has touched the balance; that it earns, and at what rate, always.
import { abis, formatDollars, readRound, sharesToDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useOpenCard } from "../../app/card";
import { recordedPosition, useCast } from "../../app/cast";
import { LOCAL, pc } from "../../app/env";
import { useLiveRate } from "../../app/queries";
import { Fold } from "../../components/Fold";
import { useRecord } from "../actions/member";

type Own = { principal: bigint; since: number; joinTx?: Hash };

/**
 * What this wallet put in, but only when that explains its whole pool balance: every share it holds came out of joins we
 * know (made in this browser, or disclosed by us for our own wallets). A payment, an exit or a join made elsewhere breaks
 * the match, and then "now less put in" would not be interest. `null`: no match. `undefined`: not known yet.
 */
function useOwnPosition(d: Deployment, me: Address, shareUnits: bigint, handle: Hash): Own | null | undefined {
  const { joins } = useRecord(d.pool, me);
  const { disclosed } = useCast();
  const here = Object.fromEntries(Object.entries(joins).map(([id, j]) => [id, j.dollarUnits]));
  const chosen: Record<string, string> = {};
  for (const [key, round] of Object.entries(disclosed)) {
    const [pool, id] = key.split(":");
    const mine = Object.entries(round.joins).find(([who]) => who.toLowerCase() === me.toLowerCase())?.[1];
    if (mine && pool!.toLowerCase() === d.pool.toLowerCase()) chosen[id!] = mine;
  }
  const all = { ...chosen, ...here };
  const ids = Object.keys(all);
  const arrived = useQuery({
    queryKey: ["arrived", d.pool, me, handle, ids.join()],
    staleTime: Infinity,
    queryFn: async () => {
      const rounds = await Promise.all(
        ids.map(async (id) => {
          const [round, [, , claimed]] = await Promise.all([
            readRound(pc, d, Number(id)),
            pc.readContract({ address: d.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), me] }),
          ]);
          return round.state === "settled" && claimed > 0n ? [round] : [];
        }),
      );
      // A claim in the meantime made a new balance; the next handle asks again.
      const now = await pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [me] });
      return now === handle ? rounds.flat() : null;
    },
  }).data;
  if (!arrived) return undefined;
  for (const put of [here, all]) {
    const rounds = arrived.filter((r) => put[r.id]).sort((a, b) => a.id - b.id);
    // The same rounding as the pool's: down, per round.
    const got = rounds.reduce((sum, r) => sum + (BigInt(put[r.id]!) * r.sharesPerDollar!) / 1_000_000_000n, 0n);
    if (rounds.length && got === shareUnits)
      return { principal: rounds.reduce((sum, r) => sum + BigInt(put[r.id]!), 0n), since: rounds[0]!.closedAt! * 1000, joinTx: joins[rounds[0]!.id]?.tx };
  }
  return null;
}

const shares = (units: bigint) => `${units / 1_000_000n}.${String(units % 1_000_000n).padStart(6, "0")}`;
/** U per share, from Venus's raw rate (18 decimals of U per 8 decimals of vU, scaled 1e18). */
const perShare = (rate: bigint) => (Number(rate / 10n ** 16n) / 1e12).toFixed(8);

const CENT = 10_000n;
/** Joining costs a little, so a young position is worth less than was put in. What is awaited, and at today's rate how long. */
function waitingForACent(principal: bigint, now: bigint, apr: number | undefined): string {
  const short = principal > now ? principal - now : 0n;
  const first = short >= 5_000n ? `Interest has first to make up the ${formatDollars(short)} U that joining cost` : "Interest is still below one cent";
  if (LOCAL) return `No interest to show yet. ${first}. This mock market pays none by itself.`;
  const perDay = apr === undefined ? 0 : (Number(now) * apr) / 100 / 365;
  const days = perDay > 0 ? Number(principal + CENT - now) / perDay : undefined;
  const when = days === undefined ? "" : days < 1 ? "in less than a day" : days < 730 ? `in about ${Math.ceil(days)} ${Math.ceil(days) === 1 ? "day" : "days"}` : "in more than two years";
  // From half a cent on, "Now" already rounds up to the next cent: say the exact figure instead of "no interest".
  const said = now - principal >= 100n ? `Interest so far: ${shares(now - principal).slice(0, -2)} U, less than one cent.` : `No interest to show yet. ${first}.`;
  return `${said}${when && ` At today's Venus rate (${apr!.toFixed(1)}% a year; our own deposits lower it) the first +0.01 U shows ${when}.`}`;
}

export function Position({ d, me, shareUnits, handle, rate }: { d: Deployment; me: Address; shareUnits: bigint; handle: Hash; rate: bigint }) {
  const openCard = useOpenCard();
  const apr = useLiveRate(d).data;
  const position = useOwnPosition(d, me, shareUnits, handle);
  // Our own recorded positions already have a card (components/PositionCard); this adds today's value to it.
  const recorded = recordedPosition(me);
  if (position === undefined || shareUnits === 0n) return null;
  const now = sharesToDollars(shareUnits, rate);
  const value = <>Now: <b>{formatDollars(now)} U</b> = {shares(shareUnits)} shares x Venus's rate {perShare(rate)}.</>;
  const cost = (
    <p className="hint">
      Each join and leave costs about {d.bufferPpm / 10_000}%, kept in the pool against rounding, so a balance can be a cent or so short.
    </p>
  );
  if (!position)
    return (
      <Fold title="How this is worked out">
        <div className="position" data-testid="position-mixed">
          <p>{value}</p>
          <p className="hint">
            Whatever it has earned is in that figure. How much of it is interest we cannot tell: money was also paid to you or by you,
            taken out, or added elsewhere.
          </p>
          {cost}
        </div>
      </Fold>
    );
  const days = Math.max(0, Math.floor((Date.now() - position.since) / 86_400_000));
  const earned = now > position.principal ? now - position.principal : 0n;
  return (
    <div className="position" data-testid={recorded ? "position-value" : "position-card"}>
      {!recorded && <h3>Earning since {new Date(position.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</h3>}
      <p>
        Put in: <b>{formatDollars(position.principal)} U</b>. {value}{" "}
        {!recorded && position.joinTx && <button className="quiet" onClick={() => openCard(position.joinTx!)}>See the join</button>}
      </p>
      {earned >= CENT ? (
        <p className="earned" data-testid="interest">
          Interest earned: <b>+{formatDollars(earned)} U</b> in {days < 1 ? "less than a day" : days === 1 ? "1 day" : `${days} days`}
          {!LOCAL && apr !== undefined && <> at the live Venus rate ({apr.toFixed(1)}% a year today; our own deposits lower it)</>}.
          {!LOCAL && recorded && " This is our proof that interest accrues."}
        </p>
      ) : (
        <p data-testid="interest-waiting">{waitingForACent(position.principal, now, apr)}</p>
      )}
      {cost}
    </div>
  );
}

/** That the pool balance grows, and how fast: shares x Venus's rate, whoever paid them in. Never "you earned". */
export function Earning({ d, poolUnits }: { d: Deployment; poolUnits: bigint }) {
  const apr = useLiveRate(d).data;
  const perDay = apr === undefined ? 0 : (Number(poolUnits) / 1e6) * (apr / 100 / 365);
  return (
    <p className="earning" data-testid="earning">
      {LOCAL
        ? "In the pool, on a mock Venus market that pays no interest. On the real one it grows at Venus's rate."
        : apr === undefined
          ? "Your pool balance grows at Venus's rate."
          : `Your pool balance grows at Venus's rate: ${apr.toFixed(2)}% a year today, ${perDay >= 0.0001 ? `about ${perDay.toFixed(4)}` : "less than 0.0001"} U a day while the rate holds.`}
    </p>
  );
}
