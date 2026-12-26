import { useEffect, useRef } from "react";
import { runSelftest } from "../selftest";

export function Selftest() {
  const ref = useRef<HTMLElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void runSelftest(ref.current!);
  }, []);
  return <main className="selftest" ref={ref} />;
}
