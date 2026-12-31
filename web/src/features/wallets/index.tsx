// Three ways in. The plumbing is app/signer.tsx.
import type { ReactNode } from "react";
import { LOCAL, onRescueDemo, shownDeployment } from "../../app/env";
import { PRIVATE } from "../../app/route";
import { NetworkChoice } from "../../components/PrivateNetwork";
import { ReplayHint } from "../../components/ReplayLink";
import { useSigner } from "../../app/signer";
import { Button, More, Sentence } from "../../ui";
import { useReplayFirst } from "../round/company";
import "./wallets.css";

function Way({ says, children }: { says: ReactNode; children: ReactNode }) {
  return (
    <li>
      <p>{says}</p>
      {children}
    </li>
  );
}

/** `lead`: the question is what the page is about, so it is its first line. */
export function WalletChooser({ lead }: { lead?: boolean }) {
  const { guests, fuel, useGuest: pickGuest, connectInjected, createThrowaway, hasThrowaway, elsewhere } = useSigner();
  const used = !!fuel && guests.length > 0 && guests.every((g) => fuel.guests[g.address] === false);
  // With nobody to finish a round with, the replay above is the thing to do first.
  const lonely = useReplayFirst(shownDeployment());
  // A wallet is connected already, on another network: the frame says so and has the one button. "Disconnect" leads back here.
  if (elsewhere) return null;
  return (
    <section className="wallets" aria-labelledby="choose-wallet">
      {lead ? <Sentence><span id="choose-wallet">Choose a wallet</span></Sentence> : <h2 id="choose-wallet">Choose a wallet</h2>}
      <ul className="ui-rows ways">
        <Way
          says={
            used
              ? "Not available right now: earlier visitors have used up the test BNB of every guest wallet, and our keeper refills them only while it runs, up to a daily limit."
              : guests.length
              ? `${onRescueDemo() ? "It has test BNB and holds nothing in this demo pool." : "Test BNB and private dollars are in it."} Its key is published on this site, so anyone can empty it.`
              : "Not available right now: no guest wallets are set up on this site."
          }
        >
          <Button main={!lonely} data-testid="wallet-guest" disabled={guests.length === 0 || used} onClick={pickGuest}>Use a guest wallet</Button>
        </Way>
        <Way
          says={PRIVATE ? "Not while the private network is on: a browser wallet such as MetaMask sends through servers of its own, which see your internet address." : LOCAL ? "Your browser wallet on the local chain." : "Your browser wallet on BSC testnet. You need a little test BNB for fees."}
        >
          <Button data-testid="wallet-connect" disabled={PRIVATE} onClick={() => void connectInjected()}>Connect my wallet</Button>
        </Way>
        <Way
          says={`${hasThrowaway ? "The one you made in this tab, with whatever it holds." : "A throwaway wallet, new and empty."} Its key stays in this tab and is gone when you close it.`}
        >
          <Button data-testid="wallet-throwaway" onClick={createThrowaway}>{hasThrowaway ? "Back to my throwaway wallet" : "Create one in this tab"}</Button>
        </Way>
      </ul>
      <More title="More about these wallets">
        <p>A guest wallet is shared, not private: other visitors use it too. Our keeper refills it only while it runs, up to a daily limit. Test money only: never send real funds to it.</p>
        <p>A throwaway wallet needs a little test BNB before it can send anything.</p>
      </More>
      <NetworkChoice />
      {!lonely && <ReplayHint after="instead." />}
    </section>
  );
}
