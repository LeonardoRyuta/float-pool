import { useEffect, useRef } from "react";
import { runSelftest } from "../selftest";
import { Page } from "../ui";
import "./limits.css";

export function Selftest() {
  const ref = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void runSelftest(ref.current!);
  }, []);
  return <Page><div className="selftest" ref={ref} /></Page>;
}
