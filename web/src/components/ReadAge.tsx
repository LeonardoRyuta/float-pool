// How old the figures beside it are, in words that stay true when the node stops answering: the age is counted from the
// last answer, and a question that got none is said.
import { useEffect, useState } from "react";

type Read = { dataUpdatedAt: number; isError: boolean; failureCount: number; fetchStatus: string };

const since = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 120 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`;
};

/** `reads`: the queries the figures come from; the oldest answer counts. Nothing until each has one. */
export function useReadAge(...reads: Read[]): { ago: string; unanswered: boolean } | undefined {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (reads.some((r) => !r.dataUpdatedAt)) return undefined;
  return {
    ago: since(now - Math.min(...reads.map((r) => r.dataUpdatedAt))),
    unanswered: reads.some((r) => r.isError || r.failureCount > 0 || r.fetchStatus === "paused"),
  };
}

export const UNANSWERED = "The last time this page asked, no answer came.";
