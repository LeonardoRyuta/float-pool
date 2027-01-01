// The last payment that arrived, once it is opened, and what its owner can do with it.
import { formatDollars, sharesToDollars } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cameFrom, useOpenCard } from "../../app/card";
import { useCast, useSeen } from "../../app/cast";
import { LOCAL, shownDeployment } from "../../app/env";
import { paths, txPath } from "../../app/paths";
import { usePool, usePublicFacts, useTxBlock } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { useSigner } from "../../app/signer";
import { Pending } from "../../components/Pending";
import { Reading } from "../../components/Reading";
import { short } from "../../components/Who";
import { Money, More, Quiet, Sealed, Sentence, TxLine } from "../../ui";
import { houseOf, useFigures } from "../actions/figures";
import { useNameOf } from "../actions/pay";

/** Measured in the browser on BSC testnet: evidence/timings.md, "Show my balance to the figures on screen". */
export const USUAL = LOCAL ? undefined : PRIVATE ? "about half a minute through the mixnet" : "about 15 s";

/** What somebody who was just paid can do with it. The words are the limits' words: where an amount becomes public, it says so. */
function WhatYouCanDo({ gas }: { gas: boolean }) {
  return (
    <div className="can-do" data-testid="paid-can-do">
      <h3>What you can do with it</h3>
      <ul>
        <li><b>Leave it:</b> it stays in the pool{LOCAL ? "" : ", on Venus, and earns"}.</li>
        <li><b>Pay it on:</b> <Link to={paths.pay}>Pay someone</Link>. The amount is sealed again.</li>
        <li><b>Take it out:</b> <Link to={paths.takeOut}>Leave the pool</Link> makes it private dollars, then "Cash out" makes them public ones. What you cash out, anyone can read.</li>
      </ul>
      {!gas && <p className="hint">Each of these needs a little test BNB for the fee.</p>}
    </div>
  );
}

/**
 * Is what arrived still in the pool? Compared in shares, which do not move with Venus's rate. Only then the page says what it is
 * worth now. Undefined while the balance is sealed.
 */
const stillThere = (figures: { shareUnits: bigint } | undefined, received: { shareUnits: bigint }) => figures && figures.shareUnits >= received.shareUnits;
const NOT_ALL = "Not all of it is in the pool any more.";

/** `figures`: from the card around it, which waits for the same ones. */
export function ReceivedLine({ figures: { received, readingReceived, figures } }: { figures: ReturnType<typeof useFigures> }) {
  const { signer } = useSigner();
  const cast = useCast();
  const openCard = useOpenCard();
  const facts = usePublicFacts(shownDeployment(), signer?.address).data;
  const there = received ? stillThere(figures, received) : undefined;
  const from = received && (cast.labels[received.from]?.label ?? short(received.from));
  useSeen(received ? Boolean(cast.labels[received.from]) : undefined);
  return (
    <>
      {received && (
        <p className="received">
          <span data-testid="received-amount">Received from {from}.{there ? <> Worth now: <b>{formatDollars(received.dollarValueUnits)} U</b></> : there === false && ` ${NOT_ALL}`}</span>
          {houseOf(cast).some((h) => h.toLowerCase() === received.from.toLowerCase()) && <span data-testid="demo-payment">: a demo payment from our wallet, so you can see what being paid looks like</span>}{" "}
          {received.hash && <button className="quiet" onClick={() => openCard(received.hash!)}>What the explorer shows</button>}
        </p>
      )}
      {readingReceived && <p className="received" data-testid="received-reading"><Pending step="Reading the last payment you received" usual={USUAL} /></p>}
      {signer?.paid && received && there !== false && <WhatYouCanDo gas={!!facts && facts.testBnb > 0n} />}
    </>
  );
}

/** The page of what this wallet was paid. `inPool`: the pool balance, once it is opened and current. `children`: the button that opens it. */
export function Received({ inPool, children }: { inPool?: bigint; children: ReactNode }) {
  const { signer } = useSigner();
  const cast = useCast();
  const queries = useQueryClient();
  const { received, readingReceived, handles, wanted, failed, figures } = useFigures();
  const rate = usePool(shownDeployment()).data?.exchangeRate;
  const facts = usePublicFacts(shownDeployment(), signer?.address).data;
  const { name } = useNameOf(received?.from);
  const block = useTxBlock(received?.hash ?? undefined)?.block;
  if (!handles) return <><div className="task-said"><Sentence>Received</Sentence></div><p><Reading /></p></>;
  if (!handles.received)
    return (
      <>
        <div className="task-said"><Sentence>No payment has arrived in this wallet.</Sentence></div>
        <p className="buttons"><Link to={paths.pay}>Pay someone</Link></p>
      </>
    );
  if (received === null)
    return (
      <>
        <div className="task-said"><Sentence>{handles.received === 1 ? "The payment to this wallet moved nothing." : "The last payments to this wallet moved nothing."}</Sentence></div>
        <p className="buttons"><Link to={paths.pay}>Pay someone</Link></p>
      </>
    );
  if (!received) {
    // Neither opened nor being opened, although it was asked for.
    const unread = wanted && !failed && !readingReceived;
    return (
      <>
        <div className="task-said"><Sentence>Received: <Sealed size="figure" state={readingReceived ? "decrypting" : "sealed"} /></Sentence></div>
        {readingReceived && <p data-testid="received-reading"><Pending step="Reading the last payment you received" usual={USUAL} /></p>}
        {unread && <p className="ui-wrong" role="alert">The last payment could not be read. <Quiet onClick={() => void queries.refetchQueries({ queryKey: ["received"], type: "active" })}>Try again</Quiet></p>}
        {children}
      </>
    );
  }
  const nothingLeft = inPool === 0n;
  const allThere = inPool === undefined ? undefined : stillThere(figures, received); // undefined also while a newer balance is being opened
  return (
    <>
      <div className="task-said" data-testid="received-amount">
        {/* The chain holds shares. What they were worth when they were sent, a node that keeps no old states cannot say. */}
        <Sentence>Received from <span className="task-who">{name}.</span>{allThere !== false && <>{" "}<span className="task-worth">Worth now: {allThere ? <Money units={rate ? sharesToDollars(received.shareUnits, rate) : received.dollarValueUnits} size="figure" mine unit /> : <Sealed size="figure" state={wanted && !failed ? "decrypting" : "sealed"} />}</span></>}</Sentence>
      </div>
      {allThere === false && <p className="task-lead" data-testid="received-left">{NOT_ALL}</p>}
      {allThere && <p className="task-lead" data-testid="received-earning">{LOCAL ? "In the pool, on Venus." : "In the pool, earning on Venus."}</p>}
      {houseOf(cast).some((h) => h.toLowerCase() === received.from.toLowerCase()) && <p data-testid="demo-payment">A demo payment from our wallet, so you can see what being paid looks like.</p>}
      <TxLine hash={received.hash ?? undefined} block={block} />
      <p className="buttons">
        {!nothingLeft && <Link className="button" to={paths.takeOut} data-testid="take-it-out">Take it out</Link>}
        <Link to={paths.pay}>Pay someone</Link>
        {received.hash && <Link to={txPath(received.hash)} state={cameFrom}>What the explorer shows</Link>}
      </p>
      {children}
      {allThere !== false && (
        <More title="What you can do with it">
          <ul className="task-list" data-testid="paid-can-do">
            <li><b>Leave it:</b> it stays in the pool{LOCAL ? "" : ", on Venus, and earns"}.</li>
            <li><b>Pay it on:</b> "Pay someone". The amount is sealed again.</li>
            <li><b>Take it out:</b> "Take it out" makes it private dollars, then "Cash out" makes them public ones. What you cash out, anyone can read.</li>
          </ul>
          {facts?.testBnb === 0n && <p>Each of these needs a little test BNB for the fee.</p>}
        </More>
      )}
    </>
  );
}
