// What every form needs to know about the wallet in use, worked out in one place for the panel of /app and for the pages.
import { sharesToDollars, type Address, type Deployment, type RoundView } from "@float/core";
import { useRef } from "react";
import { shownDeployment } from "../../app/env";
import { usePool, usePublicFacts, useRound } from "../../app/queries";
import { useSigner, type Signer } from "../../app/signer";
import { useActivity } from "../../app/stores";
import { useCompany, useReplayFirst } from "../round/company";
import { isZero, useFigures } from "./figures";

export const WRAP = 1_000_000_000n; // every wallet makes the same 1,000 private, so that amount says nothing about the join

export type Forms = {
  d: Deployment;
  me: Address;
  signer: Signer;
  round?: RoundView;
  hasPool: boolean;
  hasDollars: boolean;
  /** A visitor who has just taken a guest wallet, so the forms come filled in. Decided once. */
  start: boolean;
  /** Another visitor has already put this wallet into the open round, so nothing asks to join it. */
  seated: boolean;
  /** Nothing made private yet, so adding to the pool starts at the faucet. */
  needsDollars: boolean;
  moreDollars: boolean;
  /** A join would only wait now, or an older round is to be finished before it: adding is not the main thing to do. */
  addLater: boolean;
  /** This wallet is in the open round. */
  waiting: boolean;
  /** The pool balance and the private dollars, once opened and current. */
  worth?: bigint;
  balance?: bigint;
};

/** Null until the wallet's public facts are read. */
export function useForms(): Forms | null {
  const d = shownDeployment();
  const { signer } = useSigner();
  const facts = usePublicFacts(d, signer?.address).data;
  const pool = usePool(d).data;
  const { handles, figures, updating } = useFigures();
  const round = useRound(d, pool?.currentRound).data;
  const replayFirst = useReplayFirst(d);
  const company = useCompany(d);
  const sent = useActivity(signer?.address).length;
  const begun = useRef<{ me: Address; start: boolean; seated: boolean } | null>(null); // decided once: a form must not change under a result
  if (!d || !signer || !facts || !handles) return null;

  const me = signer.address;
  const waiting = !!round?.members.some((m) => m.toLowerCase() === me.toLowerCase());
  if (begun.current?.me !== me) {
    if (signer.kind === "guest" && !round) return null;
    begun.current = { me, start: signer.kind === "guest" && !signer.paid && sent === 0, seated: waiting };
  }
  const { start, seated } = begun.current;
  const hasPool = !isZero(handles.share);
  const rate = pool?.exchangeRate;
  return {
    d, me, signer, round, hasPool, start, seated, waiting,
    hasDollars: !isZero(handles.dollar),
    // Someone who was only ever paid may never need the faucet.
    needsDollars: facts.publicDollars < WRAP && facts.madePrivate === 0n,
    moreDollars: facts.publicDollars < WRAP && signer.kind !== "guest",
    addLater: replayFirst || (!!company?.unfinished && company.state !== "enough"),
    // While a newer balance is being decrypted the old figure must not refuse anything.
    worth: figures && rate && !updating ? sharesToDollars(figures.shareUnits, rate) : undefined,
    balance: figures && !updating ? figures.privateDollarUnits : undefined,
  };
}
