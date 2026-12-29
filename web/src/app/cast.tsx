// Who is who. These names and amounts are ours, never chain data: recorded runs bundled with the site, the fixed
// wallets, the published guest wallets, and (for a freshly staged cast) sessionStorage["float.cast"].
import { castFromRuns, oursAmongOthers, positionFromRun, validateRun, type Address, type CastInfo, type EvidenceRun } from "@float/core";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getAddress } from "viem";
import casts from "../../../evidence/casts.json";
import fixedWallets from "../../../evidence/wallets.json";
import localHouse from "../../../tools/local-house.json";
import { captureMode, LOCAL, shownDeployment } from "./env";
import { useGuestWallets } from "./signer";

const files = import.meta.glob("../../../evidence/runs/*.json", { eager: true, import: "default" });
// A glob and not an import: taking the file away is how the guest wallets are switched off (docs/OPERATIONS.md).
export const guestFile = Object.values(import.meta.glob("../../public/guest-wallets.json", { eager: true, import: "default" })).flat() as { address: string }[];
const valid = Object.values(files).filter((run) => validateRun(run).length === 0) as EvidenceRun[];
const OUR_ADDRESSES = [
  ...[...fixedWallets, ...guestFile].map((w) => w.address),
  ...Object.keys(casts.labels),
  ...valid.flatMap((run) => run.wallets.filter((w) => w.ours).map((w) => w.address)),
];
/** A run file the site may show: it follows the schema, and no wallet it calls somebody else's is one of ours. */
export const usableRun = (run: unknown) => validateRun(run).length === 0 && oursAmongOthers(run as EvidenceRun, OUR_ADDRESSES).length === 0;
/** Recorded on BSC testnet, so the local mock build, which cannot check them against its chain, shows none. */
export const bundledRuns = LOCAL ? [] : valid.filter(usableRun);

/**
 * The netted round that the home page and the replay lead with. It has four members: in a round of three, a joiner who paid
 * the leaver can work out what the other joiner put in, so that is not the example to give.
 */
export const LEAD_RUN = "netted-07";
/** The lead run first, then the other netted ones. */
export const byLead = (a: { name: string }, b: { name: string }) => Number(b.name === LEAD_RUN) - Number(a.name === LEAD_RUN);

/** By address, not by label: every staged cast has an Ana, and only one of them is in a given run. */
export function recordedPosition(who: Address) {
  // Only for the wallets that never leave. The others have joined and left in several runs, and a run knows only its own steps.
  if (!fixedWallets.some((w) => w.persistent && w.address.toLowerCase() === who.toLowerCase())) return null;
  const pool = shownDeployment()?.pool.toLowerCase();
  for (const run of bundledRuns) {
    const label = run.wallets.find((w) => w.address.toLowerCase() === who.toLowerCase())?.label;
    const position = label && run.deployment.pool.toLowerCase() === pool ? positionFromRun(run, label) : null;
    if (position) return position;
  }
  return null;
}

/** Ours, but visitors choose what they do with it. */
export const GUEST_ROLE = "shared guest wallet";

const FIXED = ["plain", "plainben", "fay", "gus", "hal", "keeper", "house1", "house2"];

function buildCast(guests: { address: string; label?: string }[]): CastInfo {
  const cast = castFromRuns(bundledRuns);
  // Casts of earlier recordings and tests on BSC testnet: still members of the rounds a visitor sees, and still ours.
  if (!LOCAL) {
    Object.assign(cast.labels, (casts as CastInfo).labels);
    Object.assign(cast.disclosed, (casts as CastInfo).disclosed);
  }
  for (const w of fixedWallets as { name: string; label: string; address: string; team?: string; role?: string }[]) {
    if (!FIXED.includes(w.name)) continue;
    const info = { label: w.label, team: w.team, role: w.role };
    cast.labels[getAddress(w.address)] = info;
    // On the local mock chain the keeper runs the house from stand-in keys (tools/local-keys.mjs): just as much ours.
    const standIn = LOCAL && localHouse.find((h) => h.name === w.name);
    if (standIn) cast.labels[getAddress(standIn.address)] = info;
  }
  guests.forEach((g, i) => (cast.labels[getAddress(g.address)] = { label: g.label ?? `Guest ${i + 1}`, role: GUEST_ROLE }));
  try {
    const staged = JSON.parse(sessionStorage.getItem("float.cast") ?? "null") as Partial<CastInfo> | null;
    for (const [address, info] of Object.entries(staged?.labels ?? {})) cast.labels[getAddress(address)] = info;
    Object.assign(cast.disclosed, staged?.disclosed);
  } catch {
    // A broken staging entry only means unlabelled members.
  }
  return cast;
}

/** The wallets of the cast on camera, in lower case. Only for the recording layout: earlier casts are also called Ana and Ben. */
export function castOnCamera(): Set<string> | null {
  if (!captureMode()) return null;
  try {
    const staged = JSON.parse(sessionStorage.getItem("float.cast") ?? "null") as Partial<CastInfo> | null;
    const wallets = Object.keys(staged?.labels ?? {}).map((a) => a.toLowerCase());
    return wallets.length ? new Set(wallets) : null;
  } catch {
    return null;
  }
}

/** Whose wallets are on screen: `all` ours, `some` of them, or none of ours. */
type Ours = "all" | "some" | "none";
type CastApi = { cast: CastInfo; ours: Ours; seen(ours: boolean): () => void };
const Context = createContext<CastApi | null>(null);

export function CastProvider({ children }: { children: ReactNode }) {
  const guests = useGuestWallets();
  const cast = useMemo(() => buildCast(guests ?? []), [guests]);
  const [shown, setShown] = useState({ ours: 0, others: 0 });
  const seen = useMemo(() => (ours: boolean) => {
    const key = ours ? "ours" : "others";
    setShown((n) => ({ ...n, [key]: n[key] + 1 }));
    return () => setShown((n) => ({ ...n, [key]: n[key] - 1 }));
  }, []);
  const ours: Ours = shown.ours === 0 ? "none" : shown.others === 0 ? "all" : "some";
  return <Context.Provider value={{ cast, ours, seen }}>{children}</Context.Provider>;
}

export const useCast = () => useContext(Context)!.cast;
export const useOursOnScreen = () => useContext(Context)!.ours;

/** Call it wherever a wallet is shown, so the top bar never claims a stranger's. `undefined`: no wallet is shown. */
export function useSeen(ours: boolean | undefined) {
  const { seen } = useContext(Context)!;
  useEffect(() => (ours === undefined ? undefined : seen(ours)), [ours, seen]);
}

export function useLabel(address: Address) {
  const info = useCast().labels[getAddress(address)];
  useSeen(Boolean(info));
  return info;
}
