// Two columns: what you see (left), what an outsider sees (right).
import { formatDollars, type RoundView } from "@float/core";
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
import { LOCAL, mainDeployment } from "../app/env";
import { usePool, usePublicFacts, useRound } from "../app/queries";
import { useSigner } from "../app/signer";
import { ActionsPanel } from "../features/actions";
import { BalanceCard } from "../features/balance";
import { MyPayments } from "../features/payments";
import { WalletChooser } from "../features/wallets";

const KIND = { injected: "your wallet", guest: "shared guest wallet, not private: other visitors use it too", throwaway: "throwaway wallet in this tab", test: "test wallet" };

export function AppPage() {
  const d = mainDeployment();
  const { signer, disconnect, error } = useSigner();
  const pool = usePool(d);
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
        {!d && (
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
