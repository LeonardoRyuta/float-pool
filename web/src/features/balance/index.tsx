// Your money: sealed until you ask, then opened with one signature and kept current. Also what you put in and what it
// earned, when nothing but joins has touched the balance.
import { formatDollars, positionFromRun, readRound, sharesToDollars, type Address, type Deployment } from "@float/core";
import { useQueries } from "@tanstack/react-query";
import { useOpenCard } from "../../app/card";
import { bundledRuns, useCast } from "../../app/cast";
import { LOCAL, mainDeployment, pc } from "../../app/env";
import { useLiveRate, usePool } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Pending } from "../../components/Pending";
import { SealedAmount } from "../../components/SealedAmount";
import { short } from "../../components/Who";
import { askForFigures, EVERY, isZero, useFigures } from "../actions/figures";
import { useRecord } from "../actions/member";

/** What this browser joined with, counting settled rounds only: a pending, taken-back or rescued join earns nothing. */
function useOwnPosition(d: Deployment, me: Address) {
  const { joins, mixed } = useRecord(d.pool, me);
  const ids = Object.keys(joins).map(Number);
  const rounds = useQueries({
    queries: ids.map((id) => ({ queryKey: ["round", d.pool, id], queryFn: () => readRound(pc, d, id), refetchInterval: EVERY })),
  });
  const mine = ids.filter((_, i) => rounds[i]?.data?.state === "settled").map((id) => joins[id]!);
  if (!mine.length) return null;
  const first = mine.reduce((a, b) => (a.at < b.at ? a : b));
  return { principal: mine.reduce((sum, j) => sum + BigInt(j.dollarUnits), 0n), joinedAt: first.at, joinTx: first.tx, mixed: !!mixed };
}

const shares = (units: bigint) => `${units / 1_000_000n}.${String(units % 1_000_000n).padStart(6, "0")}`;
/** U per share, from Venus's raw rate (18 decimals of U per 8 decimals of vU, scaled 1e18). */
const perShare = (rate: bigint) => (Number(rate / 10n ** 16n) / 1e12).toFixed(8);

function Position({ d, me, shareUnits, rate }: { d: Deployment; me: Address; shareUnits: bigint; rate: bigint }) {
  const cast = useCast();
  const openCard = useOpenCard();
  const apr = useLiveRate(d).data;
  const local = useOwnPosition(d, me);
  const { mixed } = useRecord(d.pool, me);
  const label = cast.labels[me]?.label;
  const recorded = label ? bundledRuns.map((run) => positionFromRun(run, label)).find(Boolean) : null;
  const position = recorded
    ? { principal: recorded.principalDollarUnits, joinedAt: recorded.joinedAt, joinTx: recorded.joinTx, mixed: !!mixed }
    : local;
  if (!position || shareUnits === 0n) return null;
  const now = sharesToDollars(shareUnits, rate);
  const days = Math.floor((Date.now() - Date.parse(position.joinedAt)) / 86_400_000);
  const earned = now > position.principal ? now - position.principal : 0n;
  // Our own recorded positions already have a card (components/PositionCard); this adds today's value to it.
  return (
    <div className="position" data-testid={recorded ? "position-value" : "position-card"}>
      {!recorded && <h3>Earning since {new Date(position.joinedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</h3>}
      <p>
        Put in: <b>{formatDollars(position.principal)} U</b>. Now: <b>{formatDollars(now)} U</b> = {shares(shareUnits)} shares x Venus's
        rate {perShare(rate)}.
      </p>
      {position.mixed ? (
        <p className="hint">You have paid or taken out part since, so the difference is not the interest.</p>
      ) : (
        <p>
          Interest: <b>+{formatDollars(earned)} U</b> in {days} {days === 1 ? "day" : "days"}
          {!LOCAL && apr !== undefined && <> at the live Venus rate ({apr.toFixed(1)}% a year today; our own deposits lower it)</>}.
        </p>
      )}
      {!recorded && <button className="quiet" onClick={() => openCard(position.joinTx)}>See the join</button>}
    </div>
  );
}

export function BalanceCard() {
  const d = mainDeployment();
  const { signer } = useSigner();
  const rate = usePool(d).data?.exchangeRate;
  const cast = useCast();
  const openCard = useOpenCard();
  const { wanted, handles, figures, updating, failed, retry, received } = useFigures();
  if (!d || !signer || !handles || (isZero(handles.share) && isZero(handles.dollar))) return null;
  const open = figures && rate !== undefined;
  const state = wanted && !failed ? "decrypting" : "sealed";
  const from = received && (cast.labels[received.from]?.label ?? short(received.from));

  return (
    <section className="panel balance">
      <h2>Your pool balance</h2>
      {received && (
        <p className="received">
          <span data-testid="received-amount">Received from {from}: <b>{formatDollars(received.dollarValueUnits)} U</b></span>{" "}
          {received.hash && <button className="quiet" onClick={() => openCard(received.hash!)}>What the explorer shows</button>}
        </p>
      )}
      <div className="balance-line">
        <span className="figure" data-testid="bal-pool">
          {open ? `${formatDollars(sharesToDollars(figures.shareUnits, rate))} U` : <SealedAmount state={state} size="large" />}
        </span>
        {!wanted && <button className="button" data-testid="show-balance" onClick={() => askForFigures(signer.address)}>Show my balance</button>}
      </div>
      {open && figures.shareUnits > 0n && <p className="earning">{LOCAL ? "In the pool. The mock market pays no interest." : "Still earning."}</p>}
      {open && <Position d={d} me={signer.address} shareUnits={figures.shareUnits} rate={rate} />}
      <p className="private-line">
        Private dollars (hidden): <b data-testid="bal-private-dollars">{open ? formatDollars(figures.privateDollarUnits) : <SealedAmount state={state} />}</b>
      </p>
      {wanted && updating && !failed && <Pending step={figures ? "Your balance changed; opening the new one" : "Zama's network is opening your balance for you"} />}
      {failed && (
        <p className="warn" role="alert">
          Zama's network did not open your balance. Your money is safe. <button className="quiet" onClick={retry}>Try again</button>
        </p>
      )}
    </section>
  );
}
