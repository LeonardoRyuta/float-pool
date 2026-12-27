// Three ways in. The plumbing is app/signer.tsx.
import { LOCAL, onRescueDemo } from "../../app/env";
import { ReplayHint } from "../../components/ReplayLink";
import { useSigner } from "../../app/signer";
import "./wallets.css";

export function WalletChooser() {
  const { guests, fuel, useGuest: pickGuest, connectInjected, createThrowaway } = useSigner();
  const used = !!fuel && guests.length > 0 && guests.every((g) => fuel.guests[g.address] === false);
  return (
    <section className="panel" aria-labelledby="choose-wallet">
      <h2 id="choose-wallet">Choose a wallet</h2>
      <ul className="wallets">
        <li>
          <button className="button" data-testid="wallet-guest" disabled={guests.length === 0 || used} onClick={pickGuest}>Use a guest wallet</button>
          <p>
            {used
              ? "Not available right now: earlier visitors have used up the test BNB of every guest wallet, and our refill is limited per day."
              : guests.length
              ? `A test wallet of ours with test BNB${onRescueDemo() ? ". It holds nothing in this demo pool." : " and private dollars in it."} Shared, not private: other visitors use it too. Its key is published on this site, so anyone can empty it; we refill it, up to a daily limit. Test money only: never send real funds to it.`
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
