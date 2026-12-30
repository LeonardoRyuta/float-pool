// Everything a wallet can see and do, on one page. The pages of their own (Pay, Round, Cash out and so on) use the same parts;
// this one goes when they no longer need it.
import { useRef, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ActivityList } from "../components/ActivityList";
import { Fold } from "../components/Fold";
import { LiveRate } from "../components/LiveRate";
import { PositionCard } from "../components/PositionCard";
import { Rail } from "../components/Rail";
import { PRIVATE, useRouteState } from "../app/route";
import { CHAIN_NAME, LOCAL, MAIN_POOL_URL, onRescueDemo, rescueWait, shownDeployment } from "../app/env";
import { and, missingParts } from "../app/missing";
import { paths } from "../app/paths";
import { usePublicFacts, useRest } from "../app/queries";
import { useSigner } from "../app/signer";
import { useActivity } from "../app/stores";
import { ActionsPanel } from "../features/actions";
import { isZero, useHandles } from "../features/actions/figures";
import { BalanceCard } from "../features/balance/lead";
import { MyPayments } from "../features/payments";
import { NoCompany, useNewGuest } from "../features/round/company";
import { OutOfGas } from "../features/round/gas";
import { NextStep } from "../features/round/next";
import { RoundPanels, useLastRounds } from "../features/round/panels";
import { nothingToFinish } from "../features/round/status";
import { SignerLine } from "../features/wallets/signer-line";
import { Page } from "../ui";
import "./app.css";

/** The parts of this page that are not there yet, because a read behind them has never been answered. Empty: all there. */
function useMissing(): string {
  const queries = useQueryClient();
  const rest = useRest(); // until then the last reads have not even been asked for
  const subscribe = useCallback((changed: () => void) => queries.getQueryCache().subscribe(notifyManager.batchCalls(changed)), [queries]);
  return useSyncExternalStore(subscribe, () => and(missingParts(queries.getQueryCache().getAll(), rest)));
}

/**
 * In private mode the answers come one by one over a minute or two, and until then parts of this page are thinner or not there at
 * all. Only while the connection stands: before that, and when it stops, the strip under the top bar says what is wrong.
 * Once for each wallet: it goes when the last of them is in, and does not come back for whatever is read later.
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
  const { signer } = useSigner();
  const facts = usePublicFacts(d, signer?.address).data;
  const { previous, inCurrent, inLast } = useLastRounds(d);
  const sent = useActivity(signer?.address).length;
  const handles = useHandles(d, signer?.address);
  // Not before the balance is read: a wallet that has money must not flash them.
  // The three steps are for a wallet of the visitor's own that has yet to put money in. Someone who was paid, or has joined,
  // needs no beginning; a guest wallet holds some already, and its first step is to pay.
  const empty = !!signer && !signer.paid && !!handles && isZero(handles.share);
  const beginner = empty && signer.kind !== "guest";
  // A new guest's main button is in the form. Decided once: nothing may change after a press.
  const newGuest = useNewGuest();
  const arrived = useRef<{ me: string; first: boolean } | null>(null);
  if (signer && arrived.current?.me !== signer.address) arrived.current = { me: signer.address, first: newGuest };
  const formFirst = !!signer && !!arrived.current?.first;
  // A rescued round has nothing left to finish: its member is back at joining, and is told why.
  const inRound = inCurrent || (inLast && !previous?.rescued);
  const rescued = !inRound && inLast ? previous?.id : undefined;
  const step = !facts ? 0 : inRound ? 3 : facts.publicDollars > 0n || facts.madePrivate > 0n ? 2 : 1;

  return (
    <Page>
      <div className="app">
        <div className="you">
          {PRIVATE && d && <StillReading key={signer?.address} />}
          {onRescueDemo() && <RescueDemoNote />}
          {d && <OutOfGas />}
          {d && <NoCompany d={d} />}
          {beginner && <Rail current={step} />}
          {empty && rescued && <p className="hint" data-testid="nothing-to-finish">{nothingToFinish(rescued)}</p>}
          {d && !signer && <NextStep d={d} />}
          <SignerLine />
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
          {d && <RoundPanels d={d} />}
          <PositionCard />
          {signer && sent > 0 && (
            <Fold title={`Your activity and payments (${sent})`} id="history">
              <ActivityList />
              <MyPayments />
            </Fold>
          )}
          <LiveRate />
          <p><Link to={paths.outside} data-testid="outside-link">What an outsider sees</Link></p>
          <p className="limits-line" data-testid="limits-line">
            Testnet only, not audited. Addresses, each round's net, and what you make private or public are
            public. Two seats of three can work out the third. If Zama's network stops, your money waits for it.{" "}
            <Link to="/limits" data-testid="limits-link">All limits, and what happens when something fails</Link>
          </p>
        </div>
      </div>
    </Page>
  );
}
