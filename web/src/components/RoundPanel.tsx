// The round: members (sealed, your own row can be opened), where it is, and what gets decrypted. Every row and step
// opens the explorer card of a transaction found from the block numbers the contracts store.
import { formatDollars, sharesToDollars, type Address, type Deployment, type PoolView, type RoundView } from "@float/core";
import { useState } from "react";
import { useOpenCard } from "../app/card";
import { LOCAL } from "../app/env";
import { useMember, useRoundTxs } from "../app/queries";
import { useSigner } from "../app/signer";
import { setOwnPending, useOwnPending } from "../app/stores";
import { useFloatActions } from "../app/zama";
import { emptySide, useRoundKinds } from "../features/actions/figures";
import { RoundControls } from "../features/round";
import { MovedVersusSeen, TechnicalDetails } from "../features/round/details";
import { Asks } from "../features/actions/asks";
import { whyNotOpened } from "../features/actions/session";
import { RecentRounds } from "../features/safety";
import { useRoundTimes } from "../features/safety/times";
import { Fold } from "./Fold";
import { ReplayHint } from "./ReplayLink";
import { SealedAmount } from "./SealedAmount";
import { Who } from "./Who";

function MemberRow({ d, round, member, exchangeRate }: { d: Deployment; round: RoundView; member: Address; exchangeRate: bigint }) {
  const { signer } = useSigner();
  const getActions = useFloatActions();
  const openCard = useOpenCard();
  const info = useMember(d, round.id, member).data;
  const you = signer?.address.toLowerCase() === member.toLowerCase();
  const mine = useOwnPending(d.pool, round.id, member);
  const [state, setState] = useState<"sealed" | "decrypting" | "failed">("sealed");
  const [why, setWhy] = useState("");

  const reveal = async () => {
    setState("decrypting");
    try {
      const a = await getActions();
      setOwnPending(d.pool, round.id, member, await a!.pendingAmounts(round.id));
      setState("sealed");
    } catch (error) {
      setWhy(whyNotOpened(error, "your amount"));
      setState("failed");
    }
  };
  const opened = you && mine && round.state !== "settled" && !info?.claimTx;
  const amounts = opened
    ? [
        mine.joinDollarUnits > 0n && `Your ${formatDollars(mine.joinDollarUnits)} in`,
        mine.exitShareUnits > 0n && `Your ${formatDollars(sharesToDollars(mine.exitShareUnits, exchangeRate))} out`,
      ].filter(Boolean)
    : [];
  const did = !info ? "" : info.joined && info.left ? "joined and left" : info.joined ? "joined" : info.left ? "left" : "";

  return (
    <li className="member" data-testid="member-row">
      <Who address={member} you={you} />
      <span className="did">{did}</span>
      <span className="amount" data-testid={you ? "own-pending" : undefined}>
        {opened && amounts.length ? (
          <>
            <SealedAmount state="open" text={amounts.join(", ")} />
            <small>opened for you; sealed on the explorer</small>
          </>
        ) : (
          <SealedAmount state={state === "decrypting" ? "decrypting" : "sealed"} />
        )}
        {you && !opened && round.state !== "settled" && !info?.claimTx && (
          <>
            {state === "failed" && <small className="warn" role="alert">{why}</small>}
            <button className="quiet" onClick={reveal} disabled={state === "decrypting"}>{state === "failed" ? "Try again" : "Show mine"}</button>
            <Asks opens={["pool"]} />
          </>
        )}
      </span>
      <button className="quiet" disabled={!info?.actionTx} onClick={() => openCard(info!.actionTx!)}>
        Receipt
      </button>
    </li>
  );
}

function Stepper({ d, round }: { d: Deployment; round: RoundView }) {
  const openCard = useOpenCard();
  const txs = useRoundTxs(d, round).data;
  const at = round.state === "open" ? 0 : round.state === "closed" && !round.rescued ? 2 : 4;
  const times = useRoundTimes(d);
  const redeem = (round.netRedeem ?? 0n) > 0n;
  const steps = [
    { label: "Open" },
    { label: "Closed", tx: txs?.closeTx },
    { label: round.rescued ? "Not settled in time" : "Working out the difference" },
    { label: round.rescued ? "Returned to every member" : redeem ? "Brought back from Venus" : "Sent to Venus", tx: txs?.settleTx },
  ];
  return (
    <ol className="stepper">
      {steps.map((s, i) => (
        <li key={i} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
          {s.tx ? (
            <button className="quiet" onClick={() => openCard(s.tx!)}>{s.label}: see the receipt</button>
          ) : (
            s.label
          )}
          {i === at && i === 2 && !round.rescueOpen && (
            <span className="pending step-wait"><span className="spinner" aria-hidden="true" />{!!times?.count && <small>usually {times.medianSeconds} s</small>}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

const OPENED_BY = LOCAL ? "opened by the mock that stands in for Zama's key network" : "decrypted by Zama's key network, checked on chain";

function netText(round: RoundView) {
  if (round.state === "open") return "Nothing is decrypted until the round closes.";
  if (round.rescued) return "Net: nothing went to Venus, and every member got their exact amount back. The net itself stays publicly readable.";
  if (round.rescueOpen) return "Net: not settled in time, so nothing goes to Venus.";
  if (round.state === "closed") return "Net: waiting for Zama's key network.";
  const redeem = (round.netRedeem ?? 0n) > 0n;
  const dollars = redeem ? (round.netRedeem! * (round.dollarsPerShare ?? 0n)) / 1_000_000_000n : (round.netSupply ?? 0n);
  return <><strong>Net {formatDollars(dollars)} U {redeem ? "out of" : "into"} Venus</strong>: {OPENED_BY}.</>;
}

/** What becomes of the two totals. With one side empty the net is the other side's total, and saying "sealed" would be false. */
function Totals({ d, round }: { d: Deployment; round: RoundView }) {
  const [known] = useRoundKinds(d, [round]);
  if (!known) return null; // who joined and who left is not read yet
  const empty = emptySide(known);
  const open = round.state === "open";
  if (empty)
    return (
      <li data-testid="one-sided">
        {empty === "exit" ? (open ? "Nobody is leaving in this round so far" : "Nobody left in this round") : open ? "Nobody is joining in this round so far" : "Nobody joined in this round"}
        , so the net {open ? "would be" : "is"} the {empty === "exit" ? "join" : "exit"} total: public{open && " once it closes"}. Each person's own amount stays sealed.
      </li>
    );
  if (open) return null;
  return (
    <>
      <li>Join total: sealed. The pool never publishes it.</li>
      <li>Exit total: sealed. The pool never publishes it.</li>
    </>
  );
}

/** `aside`: a finished round under a busier one. Its result stays in view and the rest folds away. */
export function RoundPanel({ d, round, pool, aside }: { d: Deployment; round: RoundView; pool: PoolView; aside?: boolean }) {
  const count = round.members.length;
  const head = (
    <div className="panel-head">
      <h2 data-testid="round-id">Round {round.id}</h2>
      <span className={`state state-${round.state}`} data-testid="round-state">{round.rescued ? "rescued" : round.state}</span>
      <span data-testid="round-members">
        {round.state !== "open"
          ? `${count} members`
          : count < pool.minMembers
            ? `${count} of ${pool.minMembers} members needed to close`
            : `${count} members; it can close`}
      </span>
    </div>
  );
  if (round.state === "open" && count === 0) return <section className="panel round round-empty" id={`round-${round.id}`}>{head}</section>;
  const members = (
    <>
      <ul className="members">
        {round.members.map((m) => (
          <MemberRow key={m} d={d} round={round} member={m} exchangeRate={pool.exchangeRate} />
        ))}
      </ul>
      {round.state !== "open" && <Stepper d={d} round={round} />}
    </>
  );
  const settled = round.state === "settled";
  return (
    <section className={`panel round ${settled ? "round-settled" : ""}`} id={`round-${round.id}`}>
      {head}
      {settled && <MovedVersusSeen d={d} round={round} />}
      <ul className="lines" data-testid="round-lines">
        <Totals d={d} round={round} />
        <li className="net" data-testid="round-net">{netText(round)}</li>
      </ul>
      {aside ? <Fold title={`Who was in round ${round.id}, and its receipts`} id="round-rest">{members}</Fold> : members}
      {round.state === "closed" && !round.rescueOpen && (
        <ReplayHint after="while this one settles." />
      )}
      <RoundControls deployment={d} round={round} />
      <TechnicalDetails d={d} round={round} />
      <RecentRounds />
    </section>
  );
}
