// The right column: what someone with only a block explorer can work out. Public reads only: nothing is signed or
// decrypted and no amount is labelled. The connected wallet's address only decides whose public line is kept on the page.
import { formatDollars, venusNet, type Address, type Deployment, type PoolView, type RoundView } from "@float/core";
import { useState } from "react";
import { LOCAL, shownDeployment } from "../app/env";
import { readRest, useMember, usePool, usePublicFacts, useRecentRounds } from "../app/queries";
import { PRIVATE } from "../app/route";
import { useSigner } from "../app/signer";
import { useRoundStatus } from "../features/round/facts";
import type { Status } from "../features/round/status";
import { WorkedOut } from "../features/safety";
import { DecryptTable } from "./DecryptTable";
import { Fold } from "./Fold";
import { Reading } from "./Reading";
import { SealedAmount } from "./SealedAmount";
import { Who } from "./Who";

function Wallet({ d, round, member, you }: { d: Deployment; round: number; member: Address; you: boolean }) {
  const did = useMember(d, round, member).data;
  const facts = usePublicFacts(d, member).data;
  return (
    <li>
      <Who address={member} you={you} />
      <span>
        {/* Which side is not known until it is read: say no more than that until then. */}
        {!did ? "in" : did.joined && did.left ? "joined and left" : did.left ? "left" : "joined"} round {round}
        {facts && `; made ${formatDollars(facts.madePrivate)} U private`}
        {facts && facts.madePublic > 0n && `, ${formatDollars(facts.madePublic)} U public again`}
      </span>
    </li>
  );
}

function net(r: RoundView, status: Status | null) {
  if (r.state !== "settled") return status?.outside;
  const { dollarUnits, out, exact } = venusNet(r);
  return `${exact ? "" : "about "}${formatDollars(dollarUnits)} U ${out ? "out of" : "into"} Venus`;
}

const Net = ({ d, r }: { d: Deployment; r: RoundView }) => (
  <li>
    <span>Round {r.id}: {r.members.length} {r.members.length === 1 ? "member" : "members"}</span>
    <b>{net(r, useRoundStatus(d, r))}</b>
  </li>
);

function Public({ d, pool }: { d: Deployment; pool: PoolView }) {
  const rounds = useRecentRounds(d, pool.currentRound);
  const busy = rounds.find((r) => r.members.length > 0);
  // The house fills the next round within a minute. Whoever just left or cashed out still finds their own line here.
  const me = useSigner().signer?.address.toLowerCase();
  const has = (r: RoundView) => r.members.some((m) => m.toLowerCase() === me);
  const mine = busy && !has(busy) ? rounds.find(has) : undefined;
  return (
    <>
      <p className="figure">{formatDollars(pool.poolValueDollarUnits)} U</p>
      <p>in Venus for the whole pool.</p>
      {busy && (
        <ul className="outside-wallets">
          {busy.members.map((m) => <Wallet key={m} d={d} round={busy.id} member={m} you={m.toLowerCase() === me} />)}
          {mine && <Wallet d={d} round={mine.id} member={mine.members.find((m) => m.toLowerCase() === me)!} you />}
        </ul>
      )}
      <ul className="nets">{rounds.slice(0, 3).map((r) => <Net key={r.id} d={d} r={r} />)}</ul>
      {PRIVATE && pool.currentRound > 3 && (
        <details className="fold" data-testid="earlier-rounds" onToggle={readRest}>
          <summary>Earlier rounds</summary>
          <div className="fold-body">
            {rounds.length > 3 ? <ul className="nets">{rounds.slice(3).map((r) => <Net key={r.id} d={d} r={r} />)}</ul> : <p><Reading /></p>}
          </div>
        </details>
      )}
      {!PRIVATE && rounds.length > 3 && (
        <Fold title="Earlier rounds">
          <ul className="nets">{rounds.slice(3).map((r) => <Net key={r.id} d={d} r={r} />)}</ul>
        </Fold>
      )}
    </>
  );
}

export function OutsiderPanel() {
  const d = shownDeployment();
  const pool = usePool(d);
  const [open, setOpen] = useState(false);
  const { guests } = useSigner();
  return (
    <>
      <button className="drawer-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Back to what you see" : "What an outsider sees"}
      </button>
      <aside className={`outsider ${open ? "outsider-open" : ""}`} data-testid="outsider-panel">
        <div className="outsider-in">
        <h2>What an outsider sees</h2>
        <section data-testid="outsider-public">
          <h3>Public</h3>
          <p>Every address, who joined or left, what was made private or public, each round's net, the pool total.</p>
          {!d && <p className="empty">{LOCAL ? "There is no pool on this local chain yet" : "The Float pool is not deployed on the testnet yet"}, so there is nothing to list.</p>}
          {d && !pool.data && <p><Reading /></p>}
          {d && pool.data && <Public d={d} pool={pool.data} />}
        </section>
        <section data-testid="outsider-hidden">
          <h3>Hidden</h3>
          <ul className="hidden-list">
            <li><span>Each member's amount, unless they leave alone or cash out</span><SealedAmount /></li>
            <li><span>The join total and exit total of a round that has both. With only one, the net is that total</span><SealedAmount /></li>
            <li><span>Every payment amount</span><SealedAmount /></li>
          </ul>
          {guests.length > 0 && <p data-testid="guests-not-hidden">Not for guest wallets: their keys are published, so anyone can open their amounts.</p>}
        </section>
        <section data-testid="outsider-worked-out">
          <h3>What can be worked out</h3>
          <WorkedOut />
        </section>
        <Fold title="Who can read what" id="who-reads"><DecryptTable /></Fold>
        </div>
      </aside>
    </>
  );
}
