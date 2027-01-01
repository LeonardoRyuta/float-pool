// openCard(hash) from anywhere leads to the page of that transaction; `who`: with "Who can open this?" open in it.
import type { Deployment, Hash } from "@float/core";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { txPath } from "./paths";

/** The page of a transaction was opened by a press on another page, so one step back leads there, and it has a button "Close". */
export const cameFrom = { back: true };

export function useOpenCard(): (hash: Hash, who?: boolean) => void {
  const navigate = useNavigate();
  return useCallback((hash, who) => void navigate(txPath(hash, who), { state: cameFrom }), [navigate]);
}

/** Undefined for whoever came by a link: nothing was open before it. */
export function useCloseCard(): (() => void) | undefined {
  const navigate = useNavigate();
  const came = useLocation().state as Partial<typeof cameFrom> | null;
  return came?.back ? () => void navigate(-1) : undefined;
}

/** Set only by the e2e harness, which replays a simulated settlement receipt. The card says so when it is used. */
export function fixtureDeployment(): Deployment | null {
  try {
    return JSON.parse(sessionStorage.getItem("float.fixtureDeployment") ?? "null") as Deployment | null;
  } catch {
    return null;
  }
}
