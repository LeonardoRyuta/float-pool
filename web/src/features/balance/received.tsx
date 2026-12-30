// The last payment that arrived, once it is opened, and what its owner can do with it.
import { formatDollars } from "@float/core";
import { useOpenCard } from "../../app/card";
import { useCast, useSeen } from "../../app/cast";
import { LOCAL, shownDeployment } from "../../app/env";
import { usePublicFacts } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { useSigner } from "../../app/signer";
import { Pending } from "../../components/Pending";
import { short } from "../../components/Who";
import { houseOf, useFigures } from "../actions/figures";

/** Measured in the browser on BSC testnet: evidence/timings.md, "Show my balance to the figures on screen". */
export const USUAL = LOCAL ? undefined : PRIVATE ? "about half a minute through the mixnet" : "about 15 s";

/** What somebody who was just paid can do with it. The words are the limits' words: where an amount becomes public, it says so. */
function WhatYouCanDo({ gas }: { gas: boolean }) {
  return (
    <div className="can-do" data-testid="paid-can-do">
      <h3>What you can do with it</h3>
      <ul>
        <li><b>Leave it:</b> it stays in the pool{LOCAL ? "" : ", on Venus, and earns"}.</li>
        <li><b>Pay it on:</b> "Pay someone" below. The amount is sealed again.</li>
        <li><b>Take it out:</b> "Leave the pool" makes it private dollars, then "Cash out" makes them public ones. What you cash out, anyone can read.</li>
      </ul>
      {!gas && <p className="hint">Each of these needs a little test BNB for the fee.</p>}
    </div>
  );
}

/** `figures`: from the card around it, which waits for the same ones. */
export function ReceivedLine({ figures: { received, readingReceived } }: { figures: ReturnType<typeof useFigures> }) {
  const { signer } = useSigner();
  const cast = useCast();
  const openCard = useOpenCard();
  const facts = usePublicFacts(shownDeployment(), signer?.address).data;
  const from = received && (cast.labels[received.from]?.label ?? short(received.from));
  useSeen(received ? Boolean(cast.labels[received.from]) : undefined);
  return (
    <>
      {received && (
        <p className="received">
          <span data-testid="received-amount">Received from {from}: <b>{formatDollars(received.dollarValueUnits)} U</b></span>
          {houseOf(cast).some((h) => h.toLowerCase() === received.from.toLowerCase()) && <span data-testid="demo-payment">: a demo payment from our wallet, so you can see what being paid looks like</span>}{" "}
          {received.hash && <button className="quiet" onClick={() => openCard(received.hash!)}>What the explorer shows</button>}
        </p>
      )}
      {readingReceived && <p className="received" data-testid="received-reading"><Pending step="Reading the last payment you received" usual={USUAL} /></p>}
      {signer?.paid && received && <WhatYouCanDo gas={!!facts && facts.testBnb > 0n} />}
    </>
  );
}
