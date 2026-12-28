// Two columns: what you see (left), what an outsider sees (right).
import { formatDollars, type RoundView } from "@float/core";
import { notifyManager, useQueryClient, type Query } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { ActivityList } from "../components/ActivityList";
import { Demand } from "../components/Demand";
import { Fold } from "../components/Fold";
import { LiveRate } from "../components/LiveRate";
import { OutsiderPanel } from "../components/OutsiderPanel";
import { PositionCard } from "../components/PositionCard";
import { Rail } from "../components/Rail";
import { hasReplay } from "../components/ReplayLink";
import { PRIVATE, useRouteState } from "../app/route";
import { Reading } from "../components/Reading";
import { RoundPanel } from "../components/RoundPanel";
import { useCast, useSeen } from "../app/cast";
import { captureMode, CHAIN_NAME, LOCAL, MAIN_POOL_URL, onRescueDemo, rescueWait, shownDeployment } from "../app/env";
import { useChainDown, usePool, usePublicFacts, useRest, useRound } from "../app/queries";
import { useSigner } from "../app/signer";
import { useActivity } from "../app/stores";
import { ActionsPanel } from "../features/actions";
import { isZero, useHandles } from "../features/actions/figures";
import { BalanceCard } from "../features/balance";
import { MyPayments } from "../features/payments";
import { NoCompany } from "../features/round/company";
import { OutOfGas } from "../features/round/gas";
import { useOlder } from "../features/round/facts";
import { NextStep } from "../features/round/next";
import { nothingToFinish } from "../features/round/status";
import { WalletChooser } from "../features/wallets";

const KIND = { injected: "your wallet", guest: "shared guest wallet, not private", throwaway: "throwaway wallet in this tab", test: "test wallet" };

/** The chain's public node does not answer: what that means for the money, and a way to ask again. */
function ChainDown({ retry }: { retry(): void }) {
  const { phase } = useRouteState();
  if (PRIVATE && phase !== "ready")
    return (
      <section className="chain-down" role="alert" data-testid="chain-down">
        <h2>This page has no working private connection</h2>
        <p>
          Without it nothing can be read or sent, and the page does not switch to a direct connection by itself. Your money is not
          affected: the contracts on the chain hold it, not this page.
        </p>
      </section>
    );
  return (
    <section className="chain-down" role="alert" data-testid="chain-down">
      <h2>This page cannot reach {CHAIN_NAME}</h2>
      <p>
        Its connection to the chain's node failed. Your money is not affected: the contracts on the chain hold it, not this page. Until
        the connection is back, figures here may be old and nothing can be sent.
      </p>
      <p className="buttons">
        <button className="button secondary" data-testid="chain-retry" onClick={retry}>Try again now</button>
        <span>The page also keeps trying by itself.</span>
      </p>
    </section>
  );
}
const and = (parts: string[]) => (parts.length < 2 ? parts.join() : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** The parts of this page that are not there yet, because a read behind them has never been answered. Empty: all there. */
function useMissing(): string {
  const queries = useQueryClient();
  const rest = useRest(); // until then the last reads have not even been asked for
  const subscribe = useCallback((changed: () => void) => queries.getQueryCache().subscribe(notifyManager.batchCalls(changed)), [queries]);
  return useSyncExternalStore(subscribe, () => {
    const all = queries.getQueryCache().getAll();
    const current = all.map((q) => (q.queryKey[0] === "pool" ? (q.state.data as { currentRound: number } | undefined)?.currentRound : undefined)).find(Boolean);
    const waits = (...reads: [string, ((q: Query) => boolean)?][]) =>
      all.some((q) => q.state.data === undefined && q.isActive() && reads.some(([key, only]) => key === q.queryKey[0] && (!only || only(q))));
    // The last two rounds have a panel of their own.
    const shown = (q: Query) => !current || (q.queryKey[2] as number) >= current - 1;
    const older = (q: Query) => !shown(q);
    const rounds = waits(["pool"], ["round", shown]);
    return and([
      ...(rounds ? ["the rounds"] : []),
      ...(rounds || waits(["member", shown]) ? ["who joined or left"] : []),
      ...(rounds || waits(["ready-since"], ["chain-time"], ["unpaid"]) ? ["where each round stands"] : []),
      ...(waits(["handles"]) ? ["what this wallet can do"] : []),
      ...(waits(["facts"]) ? ["what each wallet made private"] : []),
      ...(!rest || waits(["older"], ["round", older], ["member", older]) ? ["earlier rounds"] : []),
      ...(!rest || waits(["public-amounts"]) ? ["the rest of what can be worked out"] : []),
      ...(!rest || waits(["round-times"]) ? ["how long rounds take"] : []),
    ]);
  });
}


/**
 * In private mode the first answers come one by one over up to a minute, and until then parts of this page are thinner or not
 * there at all. Only while the connection stands: before that, and when it stops, the strip under the top bar says what is wrong.
 * Once for each wallet: it does not come back for whatever is read later.
 */
function StillReading() {
  const ready = useRouteState().phase === "ready";
  const missing = useMissing();
  const [time, setTime] = useState<{ from: number; now: number } | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!ready || done) return;
    // One answer leads to the next question: a gap of less than a second between them is not the end.
    if (!missing) {
      const over = setTimeout(() => setDone(true), 1_000);
      return () => clearTimeout(over);
    }
    setTime((t) => t ?? { from: Date.now(), now: Date.now() });
    const tick = setInterval(() => setTime((t) => t && { ...t, now: Date.now() }), 1_000);
    return () => clearInterval(tick);
  }, [ready, missing, done]);
  if (!ready || done || !time) return null;
  return (
    <p className="hint" data-testid="still-reading">
      Still reading through the mixnet: {Math.round((time.now - time.from) / 1000)} s.{missing && ` Not here yet: ${missing}.`}
    </p>
  );
}

function RescueDemoNote() {
  const d = shownDeployment();
  return (
    <section className="panel" data-testid="rescue-demo-note">
      <h2>This is the rescue demo pool</h2>
      {d ? (
        <p>
          The short-delay demo deployment: the same contracts as the main pool, with a rescue deadline of {rescueWait(d)} instead of one
          hour, so that a rescue can be tried out. When a round here is closed and nobody settles it in time, "Rescue this round" appears for
          anyone. Balances here are separate from the main pool, and our keeper and house wallets do not take part.
        </p>
      ) : (
        <p>It is not deployed on {CHAIN_NAME} yet.</p>
      )}
      <p><a href={MAIN_POOL_URL}>Go to the main pool</a></p>
    </section>
  );
}

export function AppPage() {
  const d = shownDeployment();
  const { signer, disconnect, error } = useSigner();
  const pool = usePool(d);
  const down = useChainDown(d);
  const queries = useQueryClient();
  const current = useRound(d, pool.data?.currentRound);
  const previous = useRound(d, pool.data && pool.data.currentRound > 1 ? pool.data.currentRound - 1 : undefined);
  const facts = usePublicFacts(d, signer?.address).data;
  // A settlement changes the pool's total and the recent times: read them at once, not at their next turn.
  const settled = [current.data, previous.data].find((r) => r?.state === "settled")?.id;
  useEffect(() => {
    if (settled) for (const key of ["pool", "round-times"]) void queries.invalidateQueries({ queryKey: [key] });
  }, [settled, queries]);

  const sent = useActivity(signer?.address).length;
  const handles = useHandles(d, signer?.address);
  // Not before the balance is read: a wallet that has money must not flash them.
  // The three steps are for a wallet that has yet to put money in. Someone who was paid, or has joined, needs no beginning.
  // A guest wallet already holds some, so there it is the visitor who is new: until this browser has sent something from it.
  const newGuest = signer?.kind === "guest" && !signer.paid && sent === 0;
  // Their first step is to join, so the main button is in the form for it. Decided once: nothing may change after a press.
  const arrived = useRef<{ me: string; first: boolean } | null>(null);
  if (signer && arrived.current?.me !== signer.address) arrived.current = { me: signer.address, first: newGuest };
  const formFirst = !!signer && !!arrived.current?.first;
  const beginner = !signer || newGuest || (!signer.paid && !!handles && isZero(handles.share));
  const isIn = (r: RoundView | undefined) => !!r?.members.some((m) => m.toLowerCase() === signer?.address.toLowerCase());
  // Somebody else may have used this guest wallet in the last round: once that is over, it says nothing about this visitor.
  const previousOver = previous.data?.state === "settled" || previous.data?.rescued;
  const inLast = isIn(previous.data) && !(newGuest && previousOver);
  // A rescued round has nothing left to finish: its member is back at joining, and is told why.
  const inRound = isIn(current.data) || (inLast && !previous.data?.rescued);
  const rescued = !inRound && inLast ? previous.data?.id : undefined;
  const step = !signer || !facts ? 0 : inRound ? 3 : facts.publicDollars > 0n || facts.madePrivate > 0n ? 2 : 1;
  // First whatever concerns you or still waits: a closed round before the new one, and a settled one while the new one is
  // empty or you are only in the old one. Right after a close the answer for it may still say "open"; it is waiting.
  const newFirst = previousOver && !!current.data?.members.length && (isIn(current.data) || !isIn(previous.data));
  const rounds = (newFirst ? [current.data, previous.data] : [previous.data, current.data]).filter((r): r is RoundView => !!r);
  // Older ones that still hold somebody's money stay on the page until it is paid out: anyone can finish them.
  const older = (useOlder(d) ?? []).filter((r) => (r.mine || !captureMode()) && !rounds.some((x) => x.id === r.id));
  const cast = useCast();
  useSeen(signer ? Boolean(cast.labels[signer.address]) : undefined);

  return (
    <main className="app">
      <div className="you">
        <h1>What you see</h1>
        {down && <ChainDown retry={() => void queries.refetchQueries({ type: "active", predicate: (q) => !["figures", "received"].includes(q.queryKey[0] as string) })} />}
        {PRIVATE && d && <StillReading key={signer?.address} />}
        {onRescueDemo() && <RescueDemoNote />}
        {d && <OutOfGas />}
        {d && <NoCompany d={d} />}
        {beginner && <Rail current={step} />}
        {beginner && rescued && <p className="hint" data-testid="nothing-to-finish">{nothingToFinish(rescued)}</p>}
        {d && !signer && <NextStep d={d} />}
        {signer ? (
          <p className="signer">
            <span data-testid="signer-address">{signer.address}</span> <span className="tag">{KIND[signer.kind]}</span>{" "}
            <button className="quiet" onClick={disconnect}>Disconnect</button>
            {facts && (
              <span className="public-dollars">
                Public dollars (visible to everyone): <b data-testid="bal-public-dollars">{formatDollars(facts.publicDollars)}</b>
              </span>
            )}
          </p>
        ) : (
          <WalletChooser />
        )}
        {signer?.kind === "guest" && (
          <p className="warn guest-note" data-testid="guest-note">
            This guest wallet's key is published on this site: anyone can open and spend it. Never send real funds.
          </p>
        )}
        {error && <p className="warn" role="alert">{error}</p>}
        {facts && facts.testBnb === 0n && (
          <p className="warn" data-testid="no-gas-note">
            This wallet has no test BNB for gas.{" "}
            {LOCAL
              ? "Use one of the funded test accounts of the local chain (docs/OPERATIONS.md)."
              : <><a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer">Get some from the faucet</a>.</>}
            {hasReplay && <>{" "}Or <span data-testid="replay-button"><a href="#/replay">watch a real round</a></span>.</>}
          </p>
        )}
        {d && signer && <NextStep d={d} />}
        <BalanceCard second={formFirst} />
        <ActionsPanel />
        {!d && !onRescueDemo() && (
          <section className="panel">
            <h2>{LOCAL ? "There is no pool on this local chain yet" : "The pool is not on the testnet yet"}</h2>
            <p className="empty">
              {LOCAL
                ? "Start `pnpm local`, then build the app again."
                : "The contracts are waiting for deployment. Until then this page reads only the live Venus market and shows no rounds."}
            </p>
          </section>
        )}
        {d && !pool.data && <p><Reading /></p>}
        {d && pool.data && rounds.map((r) => <RoundPanel key={r.id} d={d} round={r} pool={pool.data} aside={newFirst && r === previous.data} />)}
        {d && pool.data && older.map(({ round: r }) => <RoundPanel key={r.id} d={d} round={r} pool={pool.data} />)}
        <PositionCard />
        {signer && sent > 0 && (
          <Fold title={`Your activity and payments (${sent})`} id="history">
            <ActivityList />
            <MyPayments />
          </Fold>
        )}
        {!signer && <Demand />}
        <LiveRate />
        <p className="limits-line" data-testid="limits-line">
          Testnet only, not audited. Wallets with a name are ours. Addresses, each round's net, and what you make private or public are
          public. Two seats of three can work out the third. If Zama's network stops, your money waits for it.{" "}
          <Link to="/limits" data-testid="limits-link">All limits, and what happens when something fails</Link>
        </p>
      </div>
      <OutsiderPanel />
    </main>
  );
}
