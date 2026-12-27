import { useEffect, useState } from "react";
import { PRIVATE, useRouteState } from "../app/route";
import { PATIENCE_MS, PRIVATE_PATIENCE_MS, waitingFor, type Waiting } from "./waiting";

/**
 * Why a figure is not there. `late`: time to show a recorded figure in its place, with `record` as the reason. In private
 * mode that is at once, because the first answers take many seconds. `failed`: the read has ended in an error.
 */
export function useWaiting(failed = false): Waiting & { late: boolean } {
  const { phase } = useRouteState();
  const asked = !PRIVATE || phase === "ready"; // before that the chain has not been asked anything
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const timer = setTimeout(() => setLate(true), PRIVATE ? PRIVATE_PATIENCE_MS : PATIENCE_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [asked]);
  return { ...waitingFor(PRIVATE ? phase : undefined, late || failed), late: PRIVATE || late };
}

/** Stands in for a figure read from the chain, and says so when no answer comes. The reads go on in the background. `inline`: inside a sentence. */
export function Reading({ inline }: { inline?: boolean }) {
  const { silent, ...words } = useWaiting();
  const text = inline ? words.inline : words.line;
  return silent ? <span className="silent" role="alert" data-testid="chain-silent">{text}</span> : <>{text}</>;
}

/** After a read that failed. `who` did not answer, unless the private connection was missing. */
export function NoAnswer({ who }: { who: string }) {
  const { phase } = useRouteState();
  return <>{PRIVATE && phase !== "ready" ? waitingFor(phase, true).line : `${who} did not answer.`}</>;
}
