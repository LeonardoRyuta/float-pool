// The round: members (sealed, your own row can be opened), where it is, and what gets decrypted. Every row and step
// opens the explorer card of a transaction found from the block numbers the contracts store.
import { formatDollars, readMember, readRoundTxs, sharesToDollars, venusNet, type Address, type Deployment, type Hash, type PoolView, type RoundView } from "@float/core";
import { useEffect, useRef, useState } from "react";
import { useOpenCard } from "../app/card";
import { LOCAL, pc } from "../app/env";
import { handlesOf, useMember, useRoundTxs } from "../app/queries";
import { PRIVATE } from "../app/route";
import { useSigner } from "../app/signer";
import { setOwnPending, useOwnPending } from "../app/stores";
import { useFloatActions } from "../app/zama";
import { emptySide, useRoundKinds } from "../features/actions/figures";
import { RoundControls } from "../features/round";
import { useRoundStatus } from "../features/round/facts";
import { did, oneSided, withVenus } from "../features/round/status";
import { inFull, MovedVersusSeen, TechnicalDetails, useKept } from "../features/round/details";
import { Asks } from "../features/actions/asks";
import { whyNotOpened } from "../features/actions/session";
import { RecentRounds } from "../features/safety/recent-rounds";
import { Fold } from "./Fold";
import { NoAnswer } from "./Reading";
import { ReplayHint } from "./ReplayLink";
import { SealedAmount } from "./SealedAmount";
import { Who } from "./Who";

/** Private mode: a receipt's transaction is looked up when it is asked for. It takes several requests, and few are ever opened. `onFound`: instead of opening its page. */
export function LookUp({ label, find, onFound }: { label: string; find(): Promise<Hash | undefined>; onFound?(hash: Hash): void }) {
  const openCard = useOpenCard();
  const [state, setState] = useState<"" | "looking" | "none" | "failed">("");
  const here = useRef(true);
  useEffect(() => ((here.current = true), () => void (here.current = false)), []);
  const look = async () => {
    setState("looking");
    const next = await find().then((hash) => hash ?? ("none" as const), () => "failed" as const);
    if (!here.current) return; // the visitor has gone to another page
    setState(next === "none" || next === "failed" ? next : "");
    if (next !== "none" && next !== "failed") (onFound ?? openCard)(next);
  };
  return (
    <>
      <button className="quiet" disabled={state === "looking"} onClick={look}>{state === "looking" ? "Looking it up…" : label}</button>
      {state === "none" && <small role="alert">The node returned no matching transaction for its block.</small>}
      {state === "failed" && <small role="alert"><NoAnswer who="The node" /></small>}
    </>
  );
}

function MemberRow({ d, round, member, exchangeRate, reading }: { d: Deployment; round: RoundView; member: Address; exchangeRate: bigint; reading?: boolean }) {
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
      const of = await handlesOf(d, round.id, member);
      setOwnPending(d.pool, round.id, member, await a!.pendingAmounts(round.id), of);
      setState("sealed");
    } catch (error) {
      setWhy(whyNotOpened(error, "your amount"));
      setState("failed");
    }
  };
  const kept = useKept(d, round);
  const after = reading && you && round.state === "settled" ? kept : undefined;
  const opened = you && mine && round.state !== "settled" && !info?.claimed;
  const amounts = after
    ? [after.join > 0n && `Your ${formatDollars(after.join)} in`, after.exit > 0n && `Your ${formatDollars(after.exit)} out`].filter(Boolean)
    : opened
    ? [
        mine.joinDollarUnits > 0n && `Your ${formatDollars(mine.joinDollarUnits)} in`,
        mine.exitShareUnits > 0n && `Your ${formatDollars(sharesToDollars(mine.exitShareUnits, exchangeRate))} out`,
      ].filter(Boolean)
    : [];

  return (
    <li className="member" data-testid="member-row">
      <Who address={member} you={you} />
      <span className="did">{did(info)}</span>
      <span className="amount" data-testid={you ? "own-pending" : undefined}>
        {amounts.length ? (
          <>
            <SealedAmount state="open" text={amounts.join(", ")} />
            <small>opened for you; sealed on the explorer</small>
          </>
        ) : (
          <SealedAmount state={state === "decrypting" ? "decrypting" : "sealed"} />
        )}
        {you && !opened && round.state !== "settled" && !info?.claimed && (
          <>
            {state === "failed" && <small className="warn" role="alert">{why}</small>}
            <button className="quiet" onClick={reveal} disabled={state === "decrypting"}>{state === "failed" ? "Try again" : "Show mine"}</button>
            <Asks opens={["pool"]} />
          </>
        )}
      </span>
      {PRIVATE && info?.acted ? (
        <LookUp label="Receipt" find={async () => (await readMember(pc, d, round.id, member)).actionTx} />
      ) : (
        <button className="quiet" disabled={!info?.actionTx} onClick={() => openCard(info!.actionTx!)}>
          Receipt
        </button>
      )}
    </li>
  );
}

function Stepper({ d, round }: { d: Deployment; round: RoundView }) {
  const openCard = useOpenCard();
  const txs = useRoundTxs(d, round).data;
  const status = useRoundStatus(d, round);
  const at = status?.steps.done ?? 0;
  const redeem = (round.netRedeem ?? 0n) > 0n;
  const none = round.netSupply === 0n && round.netRedeem === 0n;
  const steps = [
    { label: "Open" },
    { label: "Closed", tx: txs?.closeTx, find: round.closedBlock ? ("closeTx" as const) : undefined },
    { label: round.rescueOpen ? "Not settled in time" : at === 2 && status ? status.steps.now : "Working out the difference" },
    { label: round.rescued ? "Returned to every member" : round.rescueOpen ? "Rescue" : at === 3 && status ? status.steps.now : at < 3 ? "Settle with Venus" : none ? "Nothing went to Venus" : redeem ? "Brought back from Venus" : "Sent to Venus", tx: txs?.settleTx, find: round.settledBlock ? ("settleTx" as const) : undefined },
  ];
  return (
    <ol className="stepper">
      {steps.map((s, i) => (
        <li key={i} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
          {s.tx ? (
            <button className="quiet" onClick={() => openCard(s.tx!)}>{s.label}: see the receipt</button>
          ) : PRIVATE && s.find ? (
            <LookUp label={`${s.label}: see the receipt`} find={async () => (await readRoundTxs(pc, d, round.id))[s.find!]} />
          ) : (
            s.label
          )}
          {i === at && status?.steps.spinner && <span className="pending step-wait"><span className="spinner" aria-hidden="true" /></span>}
        </li>
      ))}
    </ol>
  );
}

const OPENED_BY = LOCAL ? "opened by the mock that stands in for Zama's key network" : "decrypted by Zama's key network, checked on chain";

function Net({ d, round }: { d: Deployment; round: RoundView }) {
  const status = useRoundStatus(d, round);
  if (round.state !== "settled") return <>{status?.net}</>;
  const net = venusNet(round);
  const { dollarUnits, out, exact } = net;
  return <><strong>Net {!exact && "about "}{inFull(dollarUnits)} U{dollarUnits === 0n && !out ? `, ${withVenus(net)}` : ` ${out ? "out of" : "into"} Venus`}</strong>: {OPENED_BY}.</>;
}

/** What becomes of the two totals. With one side empty the net is the other side's total, and saying "sealed" would be false. */
function Totals({ d, round }: { d: Deployment; round: RoundView }) {
  const [known] = useRoundKinds(d, [round]);
  if (!known) return null; // who joined and who left is not read yet
  const empty = emptySide(known);
  const open = round.state === "open";
  if (empty)
    return (
      <li data-testid="one-sided">{oneSided(empty, open)}</li>
    );
  if (open) return null;
  return (
    <>
      <li>Join total: sealed. The pool never publishes it.</li>
      <li>Exit total: sealed. The pool never publishes it.</li>
    </>
  );
}

/** `aside`: a finished round under a busier one. Its result stays in view and the rest folds away. `reading`: on the details page, without the buttons, which are on the round's own page. */
export function RoundPanel({ d, round, pool, aside, reading }: { d: Deployment; round: RoundView; pool: PoolView; aside?: boolean; reading?: boolean }) {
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
          <MemberRow key={m} d={d} round={round} member={m} exchangeRate={pool.exchangeRate} reading={reading} />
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
        <li className="net" data-testid="round-net"><Net d={d} round={round} /></li>
      </ul>
      {aside ? <Fold title={`Who was in round ${round.id}, and its receipts`} id="round-rest">{members}</Fold> : members}
      {round.state === "closed" && !round.rescueOpen && (
        <ReplayHint after="in the meantime." />
      )}
      <RoundControls deployment={d} round={round} reading={reading} />
      <TechnicalDetails d={d} round={round} reading={reading} />
      <RecentRounds />
    </section>
  );
}
