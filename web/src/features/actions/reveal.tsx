// Money leaving the private side in public: say who will see what, and stop a member from giving a payment away.
import { formatDollars, revealRisk, sharesToDollars, type Hash, type RevealRisk } from "@float/core";
import { useEffect, useState } from "react";
import { shownDeployment } from "../../app/env";
import { usePool, usePublicFacts } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Asks, AsksToShow } from "./asks";
import { askForFigures, useFigures } from "./figures";
import { useRecord } from "./member";
import { leaveInPublic } from "./money";
import { Progress } from "./parts";
import { usePress } from "./press";
import { mayHaveGone, useRun, useTask } from "./session";
import { tracked } from "./unfinished";

/** What core finds, or that part of the check could not be made: a read that fails never means fewer warnings. */
export type Warning = Omit<RevealRisk, "kind"> & { kind: RevealRisk["kind"] | "unreadPayment" };
const UNREAD = {
  private: "This page could not read your last payment, so it cannot tell what this cash-out would show.",
  public: "This page could not read your last payment, so it cannot tell what leaving in public would show.",
};

/**
 * Core finds what an amount equals; these say it. Whoever reads the chain sees an amount that matches something, and can only
 * guess what it is, so nothing here says that they know.
 */
const MATCHES: Record<RevealRisk["kind"], (amount: string) => string> = {
  everythingYouWerePaid: (amount) => `You never made dollars private yourself, and anyone can read that. If you take out all of it, they read ${amount} as well, and can guess that it was paid to you.`,
  equalsIncomingPayment: (amount) => `${amount} matches what you were last paid. Whoever reads it in public can guess that it is the payment.`,
  equalsLastExit: (amount) => `${amount} matches what you last asked to leave the pool with. Whoever reads it in public can guess that.`,
  equalsYourJoin: (amount) => `${amount} matches what you last joined with. Whoever reads it in public can guess that.`,
};

/** `null` while the figures the check needs are still being decrypted. */
export function useRevealRisk(amount: bigint | null, from: "private" | "pool" | "round"): Warning[] | null {
  const { signer } = useSigner();
  const d = shownDeployment();
  const facts = usePublicFacts(d, signer?.address).data;
  const rate = usePool(d).data?.exchangeRate;
  const { figures, received, complete, handles } = useFigures();
  const mine = useRecord(d?.pool, signer?.address);
  if (!amount) return [];
  if (!complete || !figures || !facts || !rate) return null;
  const risks: Warning[] = revealRisk({
    amountDollarUnits: amount,
    privateDollarUnits: from === "private" ? figures.privateDollarUnits : sharesToDollars(figures.shareUnits, rate),
    madePrivate: facts.madePrivate,
    lastIncomingDollarUnits: received?.dollarValueUnits,
    // An exit still waiting in the round is the very money being moved, not something it would reveal.
    lastExitDollarUnits: from !== "round" && mine.lastExit ? BigInt(mine.lastExit) : undefined,
    lastJoinDollarUnits: mine.lastJoin ? BigInt(mine.lastJoin) : undefined,
  }).map((r) => ({ ...r, message: MATCHES[r.kind](formatDollars(amount)) }));
  // Complete, payments arrived, and still nothing to compare with: the newest could not be read.
  if (!handles?.received || received !== undefined) return risks;
  // No smaller amount is offered either: it could be the very payment that was not read.
  const unread: Warning = { kind: "unreadPayment", message: UNREAD[from === "private" ? "private" : "public"] };
  return [...risks.map(({ suggestDollarUnits: _, ...r }) => r), unread];
}

export function RevealWarning({ risks, onUse }: { risks: Warning[]; onUse?(dollarUnits: bigint): void }) {
  const part = risks[0]?.suggestDollarUnits;
  if (!risks.length) return null;
  return (
    <div className="reveal" role="alert" data-testid="reveal-warning">
      {risks.map((r) => <p key={r.kind}>{r.message}</p>)}
      {risks.some((r) => r.kind !== "unreadPayment") && (
        <p>
          Take out part instead.{" "}
          {part && onUse && <button type="button" className="quiet" onClick={() => onUse(part)}>Use {formatDollars(part)}</button>}
        </p>
      )}
    </div>
  );
}

/** One key for both places: taking it back empties the round, and with it goes the banner this may have started in. */
const ID = "leave-public";

/**
 * "Leave now, in public": no round and no other member. `amount` is what will become public, null while nothing is chosen,
 * or the amount waiting in the open round `fromRound`, null while it is sealed.
 */
export function LeaveInPublic({ amount, fromRound, disabled, quiet }: { amount: bigint | "all" | null; fromRound?: number; disabled?: boolean; quiet?: boolean }) {
  const run = useRun();
  const task = useTask();
  const { signer } = useSigner();
  const d = shownDeployment();
  const rate = usePool(d).data?.exchangeRate;
  const { figures, wanted } = useFigures();
  const [asking, setAsking] = useState(false);
  const earlier = !!useRecord(d?.pool, signer?.address).unfinished && !task;
  const whole = figures && rate ? sharesToDollars(figures.shareUnits, rate) : null;
  const shown = amount === "all" ? whole : amount;
  const risks = useRevealRisk(asking ? shown : null, fromRound === undefined ? "pool" : "round");
  useEffect(() => {
    if (asking && signer) askForFigures(signer.address);
  }, [asking, signer]);
  const nothing = fromRound === undefined && !amount;
  const off = !!task || earlier || risks === null || !!disabled || nothing;
  const confirm = usePress(asking && !off ? `${amount}|${risks!.map((r) => r.kind)}` : null, async () => {
    let lost = false;
    const left = await run(ID, "Reading your pool balance", async (s) => {
      let hash: Hash | null = null;
      const session = tracked(s, (sent) => (hash = sent));
      await leaveInPublic({ ...session, exit: { ...session.exit, redeem: async () => {
        const out = await session.exit.redeem();
        s.result({ units: String(out.dollarUnits), hash: hash ?? undefined });
        return out;
      } } }, fromRound === undefined ? { dollarUnits: amount! } : { fromRound }).catch((error: unknown) => {
        lost = s.sending() && mayHaveGone(error);
        throw error;
      });
    });
    if (left || lost) setAsking(false); // what may have gone through is not one press away from being sent again
  });

  return (
    <div className="leave-public">
      {!asking ? (
        <>
          <button type="button" className={quiet ? "quiet" : "button secondary"} data-testid="leave-public" disabled={disabled || nothing || !!task || earlier} onClick={() => setAsking(true)}>
            Leave now, in public
          </button>
          {!wanted && <AsksToShow />}
        </>
      ) : (
        <>
          <p className="warn" data-testid="leave-public-warning">
            {shown ? <>Anyone will be able to read that you took out {formatDollars(shown)} U.</> : <>Anyone will be able to read the amount.</>}{" "}
            It takes {fromRound === undefined ? "three" : "four"} transactions and no other member.
          </p>
          {risks && <RevealWarning risks={risks} />}
          <Asks tx={fromRound === undefined ? 3 : 4} opens={fromRound === undefined ? ["shares"] : ["shares", "pool"]} />
          <p className="buttons">
            <button {...confirm} className="button secondary" data-testid="leave-public-confirm" disabled={off}>
              {risks === null ? "Reading your balance…" : risks.length ? "Show it anyway and leave" : "Yes, leave in public"}
            </button>
            <button type="button" className="quiet" disabled={!!task} onClick={() => setAsking(false)}>Not now</button>
          </p>
        </>
      )}
      <Progress of={ID} />
    </div>
  );
}
