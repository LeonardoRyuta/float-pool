// What this wallet has waiting in a round, opened on demand.
import type { Address, Deployment, RoundView } from "@float/core";
import { useState } from "react";
import { handlesOf } from "../../app/queries";
import { setOwnPending, useOwnPending } from "../../app/stores";
import { useFloatActions } from "../../app/zama";
import { whyNotOpened } from "../actions/session";

/** This wallet's own amounts: sealed until it has opened them. */
export function useOwn(d: Deployment, round: RoundView, me: Address | undefined) {
  const getActions = useFloatActions();
  const amounts = useOwnPending(d.pool, round.id, me ?? d.pool);
  const [state, setState] = useState<"sealed" | "decrypting">("sealed");
  const [why, setWhy] = useState("");
  const open = async () => {
    setState("decrypting");
    setWhy("");
    try {
      const of = await handlesOf(d, round.id, me!);
      setOwnPending(d.pool, round.id, me!, await (await getActions())!.pendingAmounts(round.id), of);
    } catch (error) {
      setWhy(whyNotOpened(error, "your amount"));
    }
    setState("sealed");
  };
  return { amounts, state, why, open };
}
