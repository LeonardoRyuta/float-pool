// Three ways in. The plumbing is app/signer.tsx.
import { LOCAL, onRescueDemo, shownDeployment } from "../../app/env";
import { PRIVATE } from "../../app/route";
import { NetworkChoice } from "../../components/PrivateNetwork";
import { ReplayHint } from "../../components/ReplayLink";
import { useSigner } from "../../app/signer";
import { useReplayFirst } from "../round/company";
import "./wallets.css";

export function WalletChooser() {
  const { guests, fuel, useGuest: pickGuest, connectInjected, createThrowaway, hasThrowaway, elsewhere } = useSigner();
  const used = !!fuel && guests.length > 0 && guests.every((g) => fuel.guests[g.address] === false);
  // With nobody to finish a round with, the replay above is the thing to do first.
  const lonely = useReplayFirst(shownDeployment());
  // A wallet is connected already, on another network: the frame says so and has the one button. "Disconnect" leads back here.
  if (elsewhere) return null;
  return (
    <section className="panel" aria-labelledby="choose-wallet">
      <h2 id="choose-wallet">Choose a wallet</h2>
      <ul className="wallets">
        <li>
          <button className={`button ${lonely ? "secondary" : ""}`} data-testid="wallet-guest" disabled={guests.length === 0 || used} onClick={pickGuest}>Use a guest wallet</button>
          <p>
            {used
              ? "Not available right now: earlier visitors have used up the test BNB of every guest wallet, and our keeper refills them only while it runs, up to a daily limit."
              : guests.length
              ? `A test wallet of ours with test BNB${onRescueDemo() ? ". It holds nothing in this demo pool." : " and private dollars in it."} Shared, not private: other visitors use it too. Its key is published on this site, so anyone can empty it; our keeper refills it only while it runs, up to a daily limit. Test money only: never send real funds to it.`
              : "Not available right now: no guest wallets are set up on this site."}
          </p>
        </li>
        <li>
          <button className="button secondary" data-testid="wallet-connect" disabled={PRIVATE} onClick={() => void connectInjected()}>Connect my wallet</button>
          <p>{PRIVATE ? "Not while the private network is on: a browser wallet such as MetaMask sends through servers of its own, which see your internet address." : LOCAL ? "Your browser wallet on the local chain." : "Your browser wallet on BSC testnet. You need a little test BNB for fees."}</p>
        </li>
        <li>
          <button className="button secondary" data-testid="wallet-throwaway" onClick={createThrowaway}>{hasThrowaway ? "Back to my throwaway wallet" : "Create a throwaway wallet in this tab"}</button>
          <p>
            {hasThrowaway ? "The one you made in this tab, with whatever it holds." : "New and empty: send it a little test BNB first."} Its key stays in
            this tab and is gone when you close it.
          </p>
        </li>
      </ul>
      <NetworkChoice />
      {!lonely && <ReplayHint after="instead." />}
    </section>
  );
}
