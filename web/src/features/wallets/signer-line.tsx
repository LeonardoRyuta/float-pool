// Who is signed in, and what that wallet has to be told: its key is public, or it has no fuel.
import { formatDollars } from "@float/core";
import { LOCAL, shownDeployment } from "../../app/env";
import { usePublicFacts } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { hasReplay } from "../../components/ReplayLink";
import { WalletChooser } from ".";

const KIND = { injected: "your wallet", guest: "shared guest wallet, not private", throwaway: "throwaway wallet in this tab", test: "test wallet" };

/** The wallet in use, or the ways to choose one. */
export function SignerLine() {
  const { signer, disconnect, error } = useSigner();
  const facts = usePublicFacts(shownDeployment(), signer?.address).data;
  return (
    <>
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
    </>
  );
}
