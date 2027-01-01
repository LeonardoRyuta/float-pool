// Under each round: who can work out what, and what you can do about it. Take back, close (or be told why not), finish,
// and the slow-network message.
import { formatDollars, HOUSE_RANGES, inferences, sharesToDollars, type Address, type Deployment, type RoundView } from "@float/core";
import { useEffect, useState } from "react";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { LEAVING_NEEDS } from "../../app/copy";
import { captureMode } from "../../app/env";
import { usePool } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useOwnPending } from "../../app/stores";
import { Fold } from "../../components/Fold";
import { Asks, AsksToFinish } from "../actions/asks";
import { houseOf, useRoundKinds } from "../actions/figures";
import { takeBack } from "../actions/money";
import { Progress } from "../actions/parts";
import { usePress } from "../actions/press";
import { LeaveInPublic } from "../actions/reveal";
import { useRun, useTask } from "../actions/session";
import { useRoundStatus } from "./facts";
import { useBorrowedSeat, useNewGuest } from "./company";
import { finishRound, useUnpaid } from "./finish";
import { canFinish, StatusText, useNext } from "./next";
import "./round.css";

const same = (a?: string, b?: string) => !!a && a.toLowerCase() === b?.toLowerCase();

function HouseTruth({ d, round }: { d: Deployment; round: RoundView }) {
  const cast = useCast();
  const { signer } = useSigner();
  const needed = usePool(d).data?.minMembers ?? 3;
  const house = houseOf(cast);
  const [known] = useRoundKinds(d, [round]);
  const seated = round.members.filter((m) => house.includes(m)).length;
  if (seated === 0) return null;
  const others = round.members.filter((m) => !house.includes(m));
  const bound = known && inferences({ rounds: [known], facts: {}, house }).find((i) => i.who === "outsider");
  const [low, high] = [bound?.lowDollarUnits, bound?.highDollarUnits];
  const you = others.length === 1 && same(others[0], signer?.address);
  const whose = you ? "your amount" : "the other member's amount";
  const open = round.state === "open";
  // A guest wallet is ours as well, and so is everybody else with a name here.
  const kinds = known && round.members.filter((m) => house.includes(m)).map((m) => known.kinds[m]);
  const oneEach = kinds?.length === 2 && kinds.some((k) => k?.joined && !k.left) && kinds.some((k) => k?.left && !k.joined);
  const ours = oneEach && `One house wallet joined and one ${open ? "is leaving" : "left"}, both sealed; Venus ${open ? "will see" : round.state === "settled" ? "saw" : "sees"} only the net. `;
  // Not "independent": a wallet without a name here could still be ours, or two of them one person's.
  const unknown = others.filter((m) => !cast.labels[m]).length;
  const guest = others.some((m) => cast.labels[m]?.role === GUEST_ROLE);
  return (
    <div className="house">
      <p>
        <span data-testid="house-note">
          {seated} house {seated === 1 ? "member (ours) is" : "members (ours) are"} in this round.
        </span>{" "}
        {ours}
        {others.length === 0
          ? "If you alone join them, we can work out your amount."
          : `We can work out ${others.length === 1 ? whose : "what everyone else moved together"}${ours ? ", because both are ours" : ""}.`}{" "}
        <span data-testid="independent-members">Members not known to be ours: {unknown} of {Math.max(needed, round.members.length)}</span>.
      </p>
      <Fold title="Why this matters">
        <p data-testid="house-truth">
          {open ? "When the round closes, its net becomes public" : "The round is closed and its net is public"}: what went in less what
          went out, as one figure. We know what our {seated === 1 ? "wallet" : "wallets"} moved, and can subtract it.
        </p>
        {bound && (
          <p data-testid="outsider-bound">
            {low !== undefined && high !== undefined
              ? `An outsider${guest ? " without the guest key" : ""} can place ${whose} between ${formatDollars(low)} and ${formatDollars(high)}.`
              : `Anyone else${guest ? " without the guest key" : ""} ${open ? "will get" : "gets"} a range, not the exact figure: ${whose} is ${bound.rule}.`}
          </p>
        )}
        {bound && <p>That range holds if each house wallet moved {formatDollars(HOUSE_RANGES.joinMin)} to {formatDollars(HOUSE_RANGES.joinMax)} U, as our published rule says. Some amounts in it are likelier than others.</p>}
        {guest && (
          <p data-testid="guest-members">
            Guest wallets count as ours: they are, and we hand their keys to visitors, so anyone with the key can open that amount.
          </p>
        )}
      </Fold>
    </div>
  );
}

/** Closing now would open the amounts of too few people. Nobody is stuck: take it back, or leave alone in public. */
export function Held({ d, round }: { d: Deployment; round: RoundView }) {
  const cast = useCast();
  const { signer } = useSigner();
  const pool = usePool(d).data;
  const [known] = useRoundKinds(d, [round]);
  const me = signer?.address as Address | undefined;
  const own = useOwnPending(d.pool, round.id, me ?? d.pool);
  const only = round.members.length === 1 ? round.members[0]! : null;
  const whose = only ? (cast.labels[only] ? `${cast.labels[only]!.label}'s` : same(only, me) ? "your" : "that member's") : null;
  const mine = round.members.find((m) => same(m, me));
  const leaving = mine && known?.kinds[mine]?.left;
  return (
    <div className="held" role="alert" data-testid="round-held">
      <p>
        <b>Round held. {round.members.length} of {pool?.minMembers ?? 3} members.</b>{" "}
        {whose ? `Closing now would publish ${whose} amount.` : "Closing now would tell each of the two what the other moved."}
      </p>
      {mine && <TakeBack round={round} />}
      {leaving && (
        <LeaveInPublic
          fromRound={round.id}
          amount={own && pool ? sharesToDollars(own.exitShareUnits, pool.exchangeRate) : null}
        />
      )}
      <p>You never need other members to get your money. With others your amount stays sealed; alone it is public. {LEAVING_NEEDS}</p>
    </div>
  );
}

export const RescuedNote = () => (
  <p className="note" data-testid="rescued-note">
    This round was not settled in time and was rescued. If you join again, choose a different amount: this round's net stays
    public, and two nets that differ by one person show that person's amount.
  </p>
);

export function TakeBack({ round, quiet }: { round: RoundView; quiet?: boolean }) {
  const run = useRun();
  const task = useTask();
  const Line = quiet ? "span" : "p";
  const press = usePress(task ? null : `${round.id}`, () => void run("take-back", "Sending", (s) => takeBack(s, round.id)));
  return (
    <Line className={quiet ? "" : "buttons"}>
      <button {...press} className={quiet ? "quiet" : "button secondary"} data-testid="take-back" disabled={!!task}>
        Take it back
      </button>
      <Asks tx={1} />
      <Progress of="take-back" />
    </Line>
  );
}

export function RoundControls({ deployment: d, round, reading }: { deployment: Deployment; round: RoundView; reading?: boolean }) {
  const { signer } = useSigner();
  const run = useRun();
  const task = useTask();
  const pool = usePool(d).data;
  const [refused, setRefused] = useState(false);
  const unpaid = useUnpaid(d, round);
  // On /app the strip at the top already shows the button and its progress for your own round.
  const inStrip = useNext(d)?.round.id === round.id && !reading;
  const status = useRoundStatus(d, round);
  const newGuest = useNewGuest(); // their main button is in the form above
  const borrowed = useBorrowedSeat(); // over, an earlier visitor's round says nothing about this one
  const mine = round.members.some((m) => same(m, signer?.address));
  useEffect(() => setRefused(false), [round.id, mine]);
  const held = round.state === "open" && round.members.length < (pool?.minMembers ?? 3);
  const key = `round-${round.id}`;

  const closeOrExplain = () =>
    run(key, "Asking the pool", async (s) => {
      const answer = await s.a.canClose();
      if (answer.ok) return finishRound(s, round.id); // someone joined in the meantime
      setRefused(true);
    });
  // While we record, our keeper pays everyone out; the button would be up for the seconds it needs.
  const finishable = canFinish(round, pool?.minMembers ?? 3, unpaid) && !(captureMode() && round.state === "settled");

  return (
    <>
      {(round.state === "open" || (mine && !borrowed)) && <HouseTruth d={d} round={round} />}
      {status && !inStrip && !["settled", "paid"].includes(status.phase) && <StatusText status={status} open={reading} />}
      {round.rescued && <RescuedNote />}
      {held && refused && round.members.length > 0 && <Held d={d} round={round} />}
      {signer && !reading && (
        <div className="round-buttons">
          {held && mine && !refused && (
            <button className="button secondary" data-testid="close-round" disabled={!!task} onClick={closeOrExplain}>Close round</button>
          )}
          {finishable && (
            <button
              className={`button ${inStrip || newGuest || round.state === "settled" ? "secondary" : ""}`} data-testid={round.rescueOpen ? "rescue-round" : "finish-round"} disabled={!!task}
              onClick={() => run(key, "Reading the round", (s) => finishRound(s, round.id))}
            >
              {round.rescueOpen ? "Rescue this round" : round.state === "settled" ? "Pay out this round" : status?.action === "retry" ? "Try to settle it again" : "Finish this round"}
            </button>
          )}
          {round.state === "open" && mine && !(held && refused) && <TakeBack round={round} />}
        </div>
      )}
      {signer && !reading && finishable && !inStrip && !task && <AsksToFinish round={round} unpaid={unpaid} />}
      {!inStrip && !reading && <Progress of={key} />}
    </>
  );
}
