// openCard(hash) from anywhere leads to the page of that transaction; `who`: with "Who can open this?" open in it.
import type { Deployment, Hash } from "@float/core";
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { txPath } from "./paths";

/** Where the page of a transaction was opened from, for its button "Close". `back`: by a press, so one step back leads there. */
export type CameFrom = { from: string; back?: boolean };

export function useOpenCard(): (hash: Hash, who?: boolean) => void {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return useCallback((hash, who) => void navigate(txPath(hash, who), { state: { from: pathname + search, back: true } satisfies CameFrom }), [navigate, pathname, search]);
}

export function useCloseCard(): () => void {
  const navigate = useNavigate();
  const came = useLocation().state as CameFrom | null;
  return () => void (came?.back ? navigate(-1) : navigate(came?.from ?? "/", { replace: true }));
}

/** Set only by the e2e harness, which replays a simulated settlement receipt. The card says so when it is used. */
export function fixtureDeployment(): Deployment | null {
  try {
    return JSON.parse(sessionStorage.getItem("float.fixtureDeployment") ?? "null") as Deployment | null;
  } catch {
    return null;
  }
}
