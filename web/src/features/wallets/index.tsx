// Three ways in. The plumbing is app/signer.tsx.
import { LOCAL, onRescueDemo } from "../../app/env";
import { ReplayHint } from "../../components/ReplayLink";
import { useSigner } from "../../app/signer";
import "./wallets.css";

export function WalletChooser() {
  const { guests, useGuest: pickGuest, connectInjected, createThrowaway } = useSigner();
  return (
    <section className="panel" aria-labelledby="choose-wallet">
      <h2 id="choose-wallet">Choose a wallet</h2>
      <ul className="wallets">
        <li>
          <button className="button" data-testid="wallet-guest" disabled={guests.length === 0} onClick={pickGuest}>Use a guest wallet</button>
          <p>
            {guests.length
              ? `A test wallet of ours with test BNB${onRescueDemo() ? ". It holds nothing in this demo pool." : " and private dollars in it."} Shared, not private: other visitors use it too. Anyone can empty it; we refill it, up to a daily limit.`
              : "Not available right now: no guest wallets are set up on this site."}
          </p>
        </li>
        <li>
          <button className="button secondary" data-testid="wallet-connect" onClick={() => void connectInjected()}>Connect my wallet</button>
          <p>{LOCAL ? "Your browser wallet on the local chain." : "Your browser wallet on BSC testnet. You need a little test BNB for fees."}</p>
        </li>
        <li>
          <button className="button secondary" data-testid="wallet-throwaway" onClick={createThrowaway}>Create a throwaway wallet in this tab</button>
          <p>New and empty: send it a little test BNB first. Its key stays in this tab and is gone when you close it.</p>
        </li>
      </ul>
      <ReplayHint after="instead." />
    </section>
  );
}
