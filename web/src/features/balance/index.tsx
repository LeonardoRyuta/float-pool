// Your money: sealed until you ask, then opened with one signature and kept current. The figure on top is what earns, the
// pool balance; private dollars, which do not, and the sum of both are below it. What it put in and earned is shown only
// when nothing but joins has touched the balance; that it earns, and at what rate, always.
import { abis, formatDollars, readRound, sharesToDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useOpenCard } from "../../app/card";
import { recordedPosition, useCast, useSeen } from "../../app/cast";
import { CHAIN_NAME, LOCAL, shownDeployment, pc } from "../../app/env";
import { useChainDown, useLiveRate, usePool, usePublicFacts } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { useSigner } from "../../app/signer";
import { Fold } from "../../components/Fold";
import { Pending } from "../../components/Pending";
import { SealedAmount } from "../../components/SealedAmount";
import { short } from "../../components/Who";
import { AsksToShow } from "../actions/asks";
import { askForFigures, houseOf, isZero, useFigures } from "../actions/figures";
import { useRecord } from "../actions/member";
import { whyNotOpened } from "../actions/session";
import { useWaitingRounds } from "../round/next";
import { listRounds } from "../round/status";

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

function Position({ d, me, shareUnits, handle, rate }: { d: Deployment; me: Address; shareUnits: bigint; handle: Hash; rate: bigint }) {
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
function Earning({ d, poolUnits }: { d: Deployment; poolUnits: bigint }) {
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

/** Measured in the browser on BSC testnet: evidence/timings.md, "Show my balance to the figures on screen". */
const USUAL = LOCAL ? undefined : PRIVATE ? "about half a minute through the mixnet" : "about 15 s";

/** As the parts are shown, to the cent, so that the total is always their sum on screen. */
const cents = (units: bigint) => ((units + 5_000n) / 10_000n) * 10_000n;

/** What somebody who was just paid can do with it. The words are the limits' words: where an amount becomes public, it says so. */
function WhatYouCanDo({ gas }: { gas: boolean }) {
  return (
    <div className="can-do" data-testid="paid-can-do">
      <h3>What you can do with it</h3>
      <ul>
        <li><b>Leave it:</b> it stays in the pool{LOCAL ? "" : ", on Venus, and earns"}.</li>
        <li><b>Pay it on:</b> "Pay someone" below. The amount is sealed again.</li>
        <li><b>Take it out:</b> "Leave the pool" makes it private dollars, then "Cash out" makes them public ones. What you cash out, anyone can read.</li>
      </ul>
      {!gas && <p className="hint">Each of these needs a little test BNB for the fee.</p>}
    </div>
  );
}

/** `second`: the form above it holds the first step, so its button is not the main one. */
export function BalanceCard({ second }: { second?: boolean }) {
  const d = shownDeployment();
  const { signer } = useSigner();
  const rate = usePool(d).data?.exchangeRate;
  const facts = usePublicFacts(d, signer?.address).data;
  const down = useChainDown(d);
  const cast = useCast();
  const openCard = useOpenCard();
  const { wanted, handles, figures, updating, failed, error, retry, received, readingReceived } = useFigures();
  const waiting = useWaitingRounds(d, signer?.address);
  useSeen(received ? Boolean(cast.labels[received.from]) : undefined);
  // Whoever comes to see what they were paid should not have to ask for it. Only a guest wallet arrives so, and it signs by itself.
  const paid = signer?.paid ? signer.address : undefined;
  useEffect(() => {
    if (paid) askForFigures(paid);
  }, [paid]);
  if (!d || !signer || !handles || (isZero(handles.share) && isZero(handles.dollar))) return null;
  const open = figures && rate !== undefined;
  const state = wanted && !failed ? "decrypting" : "sealed";
  const from = received && (cast.labels[received.from]?.label ?? short(received.from));
  const stale = !!open && updating && !failed;
  const inPool = open ? sharesToDollars(figures.shareUnits, rate) : 0n;
  const pool = <b data-testid="bal-pool">{formatDollars(inPool)} U</b>;
  const dollars = open && <b data-testid="bal-private-dollars">{formatDollars(figures.privateDollarUnits)}</b>;
  const [inPoolSays, dollarsSay] = [LOCAL ? "In the pool, on Venus" : "In the pool, earning on Venus", "Private dollars, not on Venus and not earning"];
  // What earns comes first. Someone with nothing in the pool sees their private dollars there.
  const poolLeads = inPool > 0n;
  // Sealed, it is one row, so that the next step below it is on the first screen as well. Opened, it has more to say.
  const row = !open && !signer.paid;

  return (
    <section className={`panel balance ${signer.paid ? "was-paid" : ""} ${row ? "balance-row" : ""}`} id="balance">
      <h2>{signer.paid ? "You were paid" : "Your hidden money"}</h2>
      {received && (
        <p className="received">
          <span data-testid="received-amount">Received from {from}: <b>{formatDollars(received.dollarValueUnits)} U</b></span>
          {houseOf(cast).some((h) => h.toLowerCase() === received.from.toLowerCase()) && <span data-testid="demo-payment">: a demo payment from our wallet, so you can see what being paid looks like</span>}{" "}
          {received.hash && <button className="quiet" onClick={() => openCard(received.hash!)}>What the explorer shows</button>}
        </p>
      )}
      {readingReceived && <p className="received" data-testid="received-reading"><Pending step="Reading the last payment you received" usual={USUAL} /></p>}
      {signer.paid && received && <WhatYouCanDo gas={!!facts && facts.testBnb > 0n} />}
      {open && <p className="lead-label">{poolLeads ? inPoolSays : dollarsSay}</p>}
      <div className="balance-line">
        <span className={`figure ${stale ? "stale" : ""}`} data-testid="bal-lead">
          {open ? (poolLeads ? pool : dollars) : <SealedAmount state={state} size={row ? undefined : "large"} />}
        </span>
        {stale && <span className="updating" data-testid="bal-updating"><Pending step="Updating" usual={USUAL} /></span>}
        {!wanted && <button className={`button ${second ? "secondary" : ""}`} data-testid="show-balance" onClick={() => askForFigures(signer.address)}>Show my balance</button>}
      </div>
      {!wanted && <AsksToShow />}
      {open && !stale && figures.shareUnits > 0n && <Earning d={d} poolUnits={inPool} />}
      {open && (
        <ul className={`split ${stale ? "stale" : ""}`}>
          <li className="private-line">{poolLeads ? <>{dollarsSay}: {dollars}</> : <>{inPoolSays}: {pool}</>}</li>
          <li>Together: <b data-testid="bal-total">{formatDollars(cents(inPool) + cents(figures.privateDollarUnits))} U</b></li>
        </ul>
      )}
      {waiting.length > 0 && !stale && (
        <p className="hint" data-testid="bal-waiting">Not counted here: what you have waiting in {listRounds(waiting)}.</p>
      )}
      {open && !updating && <Position d={d} me={signer.address} shareUnits={figures.shareUnits} handle={handles.share} rate={rate} />}
      {stale && <p className="hint">These are the figures from before the last change. The new ones are being opened.</p>}
      {wanted && updating && !failed && !open && <Pending step={`${LOCAL ? "The mock" : "Zama's network"} is opening your balance for you`} usual={USUAL} />}
      {failed && (
        <p className="warn" role="alert">
          {down ? `Your balance cannot be opened while this page cannot reach ${CHAIN_NAME}.` : whyNotOpened(error, "your balance")} Nothing has moved. <button className="quiet" onClick={retry}>Try again</button>
        </p>
      )}
    </section>
  );
}
