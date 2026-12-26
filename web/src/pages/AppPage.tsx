// Two columns: what you see (left), what an outsider sees (right).
import { formatDollars, type RoundView } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import { ActivityList } from "../components/ActivityList";
import { LimitsPanel } from "../components/LimitsPanel";
import { LiveRate } from "../components/LiveRate";
import { OutsiderPanel } from "../components/OutsiderPanel";
import { PositionCard } from "../components/PositionCard";
import { Rail } from "../components/Rail";
import { hasReplay } from "../components/ReplayLink";
import { Reading } from "../components/Reading";
import { RoundPanel } from "../components/RoundPanel";
import { useCast, useSeen } from "../app/cast";
import { CHAIN_NAME, LOCAL, MAIN_POOL_URL, onRescueDemo, rescueWait, shownDeployment } from "../app/env";
import { useChainDown, usePool, usePublicFacts, useRound } from "../app/queries";
import { useSigner } from "../app/signer";
import { ActionsPanel } from "../features/actions";
import { BalanceCard } from "../features/balance";
import { MyPayments } from "../features/payments";
import { WalletChooser } from "../features/wallets";

const KIND = { injected: "your wallet", guest: "shared guest wallet, not private: other visitors use it too", throwaway: "throwaway wallet in this tab", test: "test wallet" };

/** The chain's public node does not answer: what that means for the money, and a way to ask again. */
function ChainDown({ retry }: { retry(): void }) {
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

  const inRound = [current.data, previous.data].some((r) => r?.members.some((m) => m.toLowerCase() === signer?.address.toLowerCase()));
  const step = !signer || !facts ? 0 : inRound ? 3 : facts.publicDollars > 0n || facts.madePrivate > 0n ? 2 : 1;
  // A closed round still waiting for settlement matters more than the new, empty one. Right after a close the answer for
  // it may still say "open"; it is waiting all the same.
  const over = previous.data?.state === "settled" || previous.data?.rescued;
  const rounds = (over ? [current.data, previous.data] : [previous.data, current.data]).filter((r): r is RoundView => !!r);
  const cast = useCast();
  useSeen(signer ? Boolean(cast.labels[signer.address]) : undefined);

  return (
    <main className="app">
      <div className="you">
        <h1>What you see</h1>
        {down && <ChainDown retry={() => void queries.refetchQueries({ type: "active", predicate: (q) => !["figures", "received"].includes(q.queryKey[0] as string) })} />}
        {onRescueDemo() && <RescueDemoNote />}
        <Rail current={step} />
        {signer ? (
          <p className="signer">
            <span data-testid="signer-address">{signer.address}</span> <span className="tag">{KIND[signer.kind]}</span>{" "}
            <button className="quiet" onClick={disconnect}>Disconnect</button>
          </p>
        ) : (
          <WalletChooser />
        )}
        {error && <p className="warn" role="alert">{error}</p>}
        {facts && facts.testBnb === 0n && (
          <p className="warn" data-testid="no-gas-note">
            This wallet has no test BNB for gas.{" "}
            {LOCAL
              ? "Use one of the funded test accounts of the local chain: the README says how."
              : <><a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer">Get some from the faucet</a>.</>}
            {hasReplay && <>{" "}Or <span data-testid="replay-button"><a href="#/replay">watch a real round</a></span>.</>}
          </p>
        )}
        {facts && (
          <p className="public-dollars">
            Public dollars (visible to everyone) in this wallet: <b data-testid="bal-public-dollars">{formatDollars(facts.publicDollars)}</b>
          </p>
        )}
        <BalanceCard />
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
        {d && pool.data && rounds.map((r) => <RoundPanel key={r.id} d={d} round={r} pool={pool.data} />)}
        <LiveRate />
        <PositionCard />
        <ActivityList />
        <MyPayments />
        <LimitsPanel />
      </div>
      <OutsiderPanel />
    </main>
  );
}
