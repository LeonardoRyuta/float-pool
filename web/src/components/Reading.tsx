import { useEffect, useState } from "react";

const PATIENCE_MS = 8_000;

/** True once the chain has not answered for a while. */
export function useLate() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  return late;
}

/** Stands in for a figure read from the chain, and says so when no answer comes. The reads go on in the background. `inline`: inside a sentence. */
export function Reading({ inline }: { inline?: boolean }) {
  const silent = inline ? "not known, because the chain is not answering" : "The chain is not answering. Still trying.";
  return useLate() ? <span className="silent" role="alert" data-testid="chain-silent">{silent}</span> : <>{inline ? "being read now" : "Reading the chain…"}</>;
}
