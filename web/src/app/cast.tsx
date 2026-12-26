// Who is who. These names and amounts are ours, never chain data: recorded runs bundled with the site, the fixed
// wallets, the published guest wallets, and (for a freshly staged cast) sessionStorage["float.cast"].
import { castFromRuns, validateRun, type Address, type CastInfo, type EvidenceRun } from "@float/core";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getAddress } from "viem";
import fixedWallets from "../../../evidence/wallets.json";
import { useGuestWallets } from "./signer";

const files = import.meta.glob("../../../evidence/runs/*.json", { eager: true, import: "default" });
export const bundledRuns = Object.values(files).filter((run) => validateRun(run).length === 0) as EvidenceRun[];

const FIXED = ["plain", "plainben", "fay", "gus", "hal", "house1", "house2"];

function buildCast(guests: { address: string; label?: string }[]): CastInfo {
  const cast = castFromRuns(bundledRuns);
  for (const w of fixedWallets as { name: string; label: string; address: string; team?: string; role?: string }[])
    if (FIXED.includes(w.name)) cast.labels[getAddress(w.address)] = { label: w.label, team: w.team, role: w.role };
  guests.forEach((g, i) => (cast.labels[getAddress(g.address)] = { label: g.label ?? `Guest ${i + 1}`, role: "shared guest wallet" }));
  try {
    const staged = JSON.parse(sessionStorage.getItem("float.cast") ?? "null") as Partial<CastInfo> | null;
    for (const [address, info] of Object.entries(staged?.labels ?? {})) cast.labels[getAddress(address)] = info;
    Object.assign(cast.disclosed, staged?.disclosed);
  } catch {
    // A broken staging entry only means unlabelled members.
  }
  return cast;
}

type CastApi = { cast: CastInfo; oursOnScreen: boolean; seen(): () => void };
const Context = createContext<CastApi | null>(null);

export function CastProvider({ children }: { children: ReactNode }) {
  const guests = useGuestWallets();
  const cast = useMemo(() => buildCast(guests ?? []), [guests]);
  const [shown, setShown] = useState(0);
  const seen = useMemo(() => () => {
    setShown((n) => n + 1);
    return () => setShown((n) => n - 1);
  }, []);
  return <Context.Provider value={{ cast, oursOnScreen: shown > 0, seen }}>{children}</Context.Provider>;
}

export const useCast = () => useContext(Context)!.cast;
export const useOursOnScreen = () => useContext(Context)!.oursOnScreen;

export function useLabel(address: Address) {
  const { cast, seen } = useContext(Context)!;
  const info = cast.labels[getAddress(address)];
  const ours = Boolean(info);
  useEffect(() => (ours ? seen() : undefined), [ours, seen]);
  return info;
}
