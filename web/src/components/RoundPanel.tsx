// The round: members (sealed, your own row can be opened), where it is, and what gets decrypted. Every row and step
// opens the explorer card of a transaction found from the block numbers the contracts store.
import { formatDollars, sharesToDollars, type Address, type Deployment, type PoolView, type RoundView } from "@float/core";
import { useState } from "react";
import { useOpenCard } from "../app/card";
import { useCast } from "../app/cast";
import { useMember, useRoundTxs } from "../app/queries";
import { useSigner } from "../app/signer";
import { setOwnPending, useOwnPending } from "../app/stores";
import { useFloatActions } from "../app/zama";
import { RoundControls } from "../features/round";
import { RecentRounds } from "../features/safety";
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

  const reveal = async () => {
    setState("decrypting");
    try {
      const a = await getActions();
      setOwnPending(d.pool, round.id, member, await a!.pendingAmounts(round.id));
      setState("sealed");
    } catch {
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
          <button className="quiet" onClick={reveal} disabled={state === "decrypting"}>
            {state === "failed" ? "Decryption did not answer. Try again" : "Show mine"}
          </button>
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
        </li>
      ))}
    </ol>
  );
}

function netText(round: RoundView) {
  if (round.state === "open") return "Net: nothing is decrypted until the round closes.";
  if (round.rescued) return "Net: nothing went to Venus, and every member got their exact amount back. The net itself stays publicly readable.";
  if (round.rescueOpen) return "Net: not settled in time, so nothing goes to Venus.";
  if (round.state === "closed") return "Net: waiting for Zama's key network.";
  const redeem = (round.netRedeem ?? 0n) > 0n;
  const dollars = redeem ? (round.netRedeem! * (round.dollarsPerShare ?? 0n)) / 1_000_000_000n : (round.netSupply ?? 0n);
  return `Net ${formatDollars(dollars)} U ${redeem ? "out of" : "into"} Venus: decrypted by Zama's key network, checked on chain.`;
}

export function RoundPanel({ d, round, pool }: { d: Deployment; round: RoundView; pool: PoolView }) {
  const cast = useCast();
  const house = round.members.filter((m) => cast.labels[m]?.label.toLowerCase().startsWith("house")).length;
  return (
    <section className="panel round">
      <div className="panel-head">
        <h2 data-testid="round-id">Round {round.id}</h2>
        <span className={`state state-${round.state}`} data-testid="round-state">{round.rescued ? "rescued" : round.state}</span>
        <span data-testid="round-members">
          {round.state !== "open"
            ? `${round.members.length} members`
            : round.members.length < pool.minMembers
              ? `${round.members.length} of ${pool.minMembers} members needed to close`
              : `${round.members.length} members; it can close`}
        </span>
      </div>
      {round.state === "open" && house > 0 && (
        <p className="note" data-testid="house-note">
          {house} house {house === 1 ? "member (ours) is" : "members (ours) are"} in this round.
        </p>
      )}
      {round.members.length === 0 ? (
        <p className="empty">Nobody is in this round yet. Add to the pool to be its first member.</p>
      ) : (
        <ul className="members">
          {round.members.map((m) => (
            <MemberRow key={m} d={d} round={round} member={m} exchangeRate={pool.exchangeRate} />
          ))}
        </ul>
      )}
      <Stepper d={d} round={round} />
      <ul className="lines" data-testid="round-lines">
        <li>Join total: sealed. The pool never publishes it.</li>
        <li>Exit total: sealed. The pool never publishes it.</li>
        <li className="net" data-testid="round-net">{netText(round)}</li>
      </ul>
      {round.state === "closed" && !round.rescueOpen && (
        <p data-testid="replay-button"><a href="#/replay">Watch a real round (no wallet)</a> while this one settles.</p>
      )}
      <RoundControls deployment={d} round={round} />
      <RecentRounds />
    </section>
  );
}
