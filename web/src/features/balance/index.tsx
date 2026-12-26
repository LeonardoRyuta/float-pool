// Your money: sealed until you ask, then opened with one signature and kept current. Also what you put in and what it
// earned, when nothing but joins has touched the balance.
import { abis, formatDollars, readRound, sharesToDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useOpenCard } from "../../app/card";
import { recordedPosition, useCast, useSeen } from "../../app/cast";
import { CHAIN_NAME, LOCAL, shownDeployment, pc } from "../../app/env";
import { useChainDown, useLiveRate, usePool } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Pending } from "../../components/Pending";
import { SealedAmount } from "../../components/SealedAmount";
import { short } from "../../components/Who";
import { askForFigures, isZero, useFigures } from "../actions/figures";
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
      <div className="position" data-testid="position-mixed">
        <p>{value}</p>
        <p className="hint">
          This is not only what you added in this browser: money was paid to you or by you, taken out, or added elsewhere. We
          cannot tell interest apart from that here, so no interest is shown.
        </p>
        {cost}
      </div>
    );
  const days = Math.max(0, Math.floor((Date.now() - position.since) / 86_400_000));
  const earned = now > position.principal ? now - position.principal : 0n;
  return (
    <div className="position" data-testid={recorded ? "position-value" : "position-card"}>
      {!recorded && <h3>Earning since {new Date(position.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</h3>}
      <p>Put in: <b>{formatDollars(position.principal)} U</b>. {value}</p>
      <p>
        Interest: <b>+{formatDollars(earned)} U</b> in {days} {days === 1 ? "day" : "days"}
        {!LOCAL && apr !== undefined && <> at the live Venus rate ({apr.toFixed(1)}% a year today; our own deposits lower it)</>}.
      </p>
      {cost}
      {!recorded && position.joinTx && <button className="quiet" onClick={() => openCard(position.joinTx!)}>See the join</button>}
    </div>
  );
}

export function BalanceCard() {
  const d = shownDeployment();
  const { signer } = useSigner();
  const rate = usePool(d).data?.exchangeRate;
  const down = useChainDown(d);
  const cast = useCast();
  const openCard = useOpenCard();
  const { wanted, handles, figures, updating, failed, retry, received } = useFigures();
  useSeen(received ? Boolean(cast.labels[received.from]) : undefined);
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
      {open && !updating && <Position d={d} me={signer.address} shareUnits={figures.shareUnits} handle={handles.share} rate={rate} />}
      <p className="private-line">
        Private dollars (hidden): <b data-testid="bal-private-dollars">{open ? formatDollars(figures.privateDollarUnits) : <SealedAmount state={state} />}</b>
      </p>
      {wanted && updating && !failed && <Pending step={figures ? "Your balance changed; opening the new one" : "Zama's network is opening your balance for you"} />}
      {failed && (
        <p className="warn" role="alert">
          {down ? `Your balance cannot be opened while this page cannot reach ${CHAIN_NAME}.` : "Zama's network did not open your balance."} Nothing has moved. <button className="quiet" onClick={retry}>Try again</button>
        </p>
      )}
    </section>
  );
}
