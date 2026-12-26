import { useEffect, useState } from "react";

const PATIENCE_MS = 8_000;

/** Stands in for a figure read from the chain, and says so when no answer comes. The reads go on in the background. */
export function Reading({ text = "Reading the chain…" }: { text?: string }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  return late ? <span className="silent" role="alert" data-testid="chain-silent">The chain is not answering. Still trying.</span> : <>{text}</>;
}
