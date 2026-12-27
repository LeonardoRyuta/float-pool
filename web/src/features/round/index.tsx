// Under each round: who can work out what, and what you can do about it. Take back, close (or be told why not), finish,
// and the slow-network message.
import { formatDollars, inferences, sharesToDollars, type Address, type Deployment, type RoundView } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { LEAVING_NEEDS } from "../../app/copy";
import { captureMode, pc } from "../../app/env";
import { usePool } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useOwnPending } from "../../app/stores";
import { Fold } from "../../components/Fold";
import { Asks, AsksToFinish } from "../actions/asks";
import { EVERY, houseOf, useRoundKinds } from "../actions/figures";
import { takeBack } from "../actions/money";
import { Progress } from "../actions/parts";
import { LeaveInPublic } from "../actions/reveal";
import { useRun, useTask } from "../actions/session";
import { useRoundTimes } from "../safety/times";
import { finishRound } from "./finish";
import { canFinish, useNext, useUnpaid } from "./next";
import "./round.css";

const same = (a?: string, b?: string) => !!a && a.toLowerCase() === b?.toLowerCase();
const SLOW_AFTER_S = 120;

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
  const because = `because we know what our ${seated === 1 ? "wallet" : "wallets"} moved`;
  // A guest wallet is ours as well, and so is everybody else with a name here.
  const kinds = known && round.members.filter((m) => house.includes(m)).map((m) => known.kinds[m]);
  const oneEach = kinds?.length === 2 && kinds.some((k) => k?.joined && !k.left) && kinds.some((k) => k?.left && !k.joined);
  const ours = oneEach && `One house wallet joined and one ${open ? "is leaving" : "left"}, both sealed; Venus ${open ? "will see" : round.state === "settled" ? "saw" : "sees"} only the net. `;
  const independent = others.filter((m) => !cast.labels[m]).length;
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
          : `We can work out ${others.length === 1 ? whose : "what everyone else moved together"}${ours ? ", because both are ours" : ""}.`}
      </p>
      <p data-testid="independent-members">
        Independent members: {independent} of {Math.max(needed, round.members.length)}
        {guest && ". Guest wallets do not count: they are ours and we hand their keys to visitors, so anyone with the key can open that amount."}
      </p>
      <Fold title="Why this matters">
        <p data-testid="house-truth">
          {seated === 1 ? "One of these members is a house wallet run by us." : `${seated === 2 ? "Two" : seated} of these members are house wallets run by us.`}
          {open && ` ${seated === 1 ? "It takes a seat" : "They take seats"} so that you need ${seated >= needed - 1 ? "no" : "fewer"} other people.`}{" "}
          {open ? "When the round closes, its net becomes public" : "The round is closed and its net is public"}: what went in less what
          went out, as one figure.{" "}
          {others.length > 1
            ? `We can work out from it what everyone else moved together, ${because}.`
            : others.length === 1
              ? `We can work out ${whose} from it, ${because}.`
              : `If nobody else joins, we can work out your amount from it, ${because}.`}
        </p>
        {bound && (
          <p data-testid="outsider-bound">
            {low !== undefined && high !== undefined
              ? `An outsider${guest ? " without the guest key" : ""} can place ${whose} between ${formatDollars(low)} and ${formatDollars(high)}.`
              : `Anyone else${guest ? " without the guest key" : ""} ${open ? "will get" : "gets"} a range, not the exact figure: ${whose} is ${bound.rule}.`}
          </p>        )}
        {bound && <p>That range is certain. Some amounts in it are likelier than others.</p>}
      </Fold>
    </div>
  );
}

/** Closing now would open the amounts of too few people. Nobody is stuck: take it back, or leave alone in public. */
function Held({ d, round }: { d: Deployment; round: RoundView }) {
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

function TakeBack({ round }: { round: RoundView }) {
  const run = useRun();
  const task = useTask();
  return (
    <p className="buttons">
      <button className="button secondary" data-testid="take-back" disabled={!!task} onClick={() => run("take-back", "Sending", (s) => takeBack(s, round.id))}>
        Take it back
      </button>
      <Asks tx={1} />
      <Progress of="take-back" />
    </p>
  );
}

/** Seconds, by the chain's clock: a visitor's own may be wrong, and the round's times are the chain's. */
const useChainTime = () =>
  useQuery({ queryKey: ["chain-time"], refetchInterval: EVERY, queryFn: async () => Number((await pc.getBlock()).timestamp) }).data;

function Slow({ round }: { round: RoundView }) {
  const now = useChainTime();
  if (round.rescueOpen || !round.closedAt || !round.deadline || !now || now - round.closedAt < SLOW_AFTER_S) return null;
  const at = new Date(round.deadline * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <p className="warn" role="status" data-testid="slow-state">
      Zama's network is slow. Your money is safe. If this round is not settled by {at}, anyone can press Rescue and you get your exact
      amount back.
    </p>
  );
}

export function RoundControls({ deployment: d, round }: { deployment: Deployment; round: RoundView }) {
  const { signer } = useSigner();
  const run = useRun();
  const task = useTask();
  const pool = usePool(d).data;
  const times = useRoundTimes(d);
  const [refused, setRefused] = useState(false);
  const unpaid = useUnpaid(d, round);
  // The strip at the top already shows the button and its progress for your own round.
  const inStrip = useNext(d)?.round.id === round.id;
  const mine = round.members.some((m) => same(m, signer?.address));
  useEffect(() => setRefused(false), [round.id, mine]);
  const held = round.state === "open" && round.members.length < (pool?.minMembers ?? 3);
  const key = `round-${round.id}`;
  const usual = times?.count ? `${times.medianSeconds} s, the median of recent rounds` : undefined;

  const closeOrExplain = () =>
    run(key, "Asking the pool", async (s) => {
      const answer = await s.a.canClose();
      if (answer.ok) return finishRound(s, round.id, usual); // someone joined in the meantime
      setRefused(true);
    });
  // While we record, our keeper pays everyone out; the button would be up for the seconds it needs.
  const finishable = canFinish(round, pool?.minMembers ?? 3, unpaid) && !(captureMode() && round.state === "settled");

  return (
    <>
      {(round.state === "open" || mine) && <HouseTruth d={d} round={round} />}
      {round.state === "closed" && <Slow round={round} />}
      {round.rescued && (
        <p className="note" data-testid="rescued-note">
          This round was not settled in time and was rescued. If you join again, choose a different amount: this round's net stays
          public, and two nets that differ by one person show that person's amount.
        </p>
      )}
      {round.rescueOpen && !round.rescued && (
        <p className="warn">This round was not settled in time. Rescue returns every member's exact amount; it needs no decryption.</p>
      )}
      {held && refused && round.members.length > 0 && <Held d={d} round={round} />}
      {signer && (
        <div className="round-buttons">
          {held && round.members.length > 0 && !refused && (
            <button className="button secondary" data-testid="close-round" disabled={!!task} onClick={closeOrExplain}>Close round</button>
          )}
          {finishable && (
            <button
              className={`button ${inStrip || round.state === "settled" ? "secondary" : ""}`} data-testid={round.rescueOpen ? "rescue-round" : "finish-round"} disabled={!!task}
              onClick={() => run(key, "Reading the round", (s) => finishRound(s, round.id, usual))}
            >
              {round.rescueOpen ? "Rescue this round" : round.state === "settled" ? "Pay out this round" : "Finish this round"}
            </button>
          )}
          {round.state === "open" && mine && !(held && refused) && <TakeBack round={round} />}
        </div>
      )}
      {signer && finishable && !inStrip && !task && <AsksToFinish round={round} unpaid={unpaid} />}
      {!signer && finishable && <p className="hint">Anyone can finish this round. Choose a wallet to press the button.</p>}
      {!inStrip && <Progress of={key} />}
    </>
  );
}
