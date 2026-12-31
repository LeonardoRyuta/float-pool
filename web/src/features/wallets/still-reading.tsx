// In private mode the answers come one by one over a minute or two, and until then parts of a page are thinner or not there at
// all. Only while the connection stands: before that, and when it stops, the strip under the top bar says what is wrong.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { and, missingParts } from "../../app/missing";
import { useRest } from "../../app/queries";
import { PRIVATE, useRouteState } from "../../app/route";
import { useSigner } from "../../app/signer";

/** The parts of this page that are not there yet, because a read behind them has never been answered. Empty: all there. */
function useMissing(): string {
  const queries = useQueryClient();
  const rest = useRest(); // until then the last reads have not even been asked for
  const subscribe = useCallback((changed: () => void) => queries.getQueryCache().subscribe(notifyManager.batchCalls(changed)), [queries]);
  return useSyncExternalStore(subscribe, () => {
    const all = queries.getQueryCache().getAll();
    // A page that shows nothing about how long rounds take does not say that it waits for that.
    const timed = all.some((q) => q.queryKey[0] === "round-times" && q.getObserversCount() > 0);
    return and(missingParts(all, rest || !timed));
  });
}

/** Once on a page: it goes when the last of them is in, and does not come back for whatever is read later. */
function Line() {
  const ready = useRouteState().phase === "ready";
  const missing = useMissing();
  const [time, setTime] = useState<{ from: number; now: number } | null>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!ready || done) return;
    // One answer leads to the next question: a gap of less than a second between them is not the end.
    if (!missing) {
      const over = setTimeout(() => setDone(true), 1_000);
      return () => clearTimeout(over);
    }
    setTime((t) => t ?? { from: Date.now(), now: Date.now() });
    const tick = setInterval(() => setTime((t) => t && { ...t, now: Date.now() }), 1_000);
    return () => clearInterval(tick);
  }, [ready, missing, done]);
  if (!ready || done || !time) return null;
  return (
    <p className="hint" data-testid="still-reading">
      Still reading through the mixnet: {Math.round((time.now - time.from) / 1000)} s.{missing && ` Not here yet: ${missing}.`}
    </p>
  );
}

/** Once for each wallet: a wallet has first reads of its own. */
export function StillReading() {
  const { signer } = useSigner();
  return PRIVATE ? <Line key={signer?.address ?? ""} /> : null;
}
