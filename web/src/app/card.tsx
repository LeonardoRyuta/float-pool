// openCard(hash) from anywhere shows the explorer card; `?tx=0x…` links straight to one, and `&who=1` has "Who can open
// this?" open in it.
import type { Deployment, Hash } from "@float/core";
import { createContext, useContext, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { ExplorerCard } from "../components/ExplorerCard";

const Context = createContext<(hash: Hash, who?: boolean) => void>(() => {});
export const useOpenCard = () => useContext(Context);

/** Set only by the e2e harness, which replays a simulated settlement receipt. The card says so when it is used. */
export function fixtureDeployment(): Deployment | null {
  try {
    return JSON.parse(sessionStorage.getItem("float.fixtureDeployment") ?? "null") as Deployment | null;
  } catch {
    return null;
  }
}

export function CardProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const hash = params.get("tx");
  const set = (value: string | null, who?: boolean) =>
    setParams((p) => {
      if (value) p.set("tx", value);
      else p.delete("tx");
      if (value && who) p.set("who", "1");
      else p.delete("who");
      return p;
    });
  return (
    <Context.Provider value={set}>
      {children}
      {hash && /^0x[0-9a-fA-F]{64}$/.test(hash) && <ExplorerCard hash={hash as Hash} who={params.has("who")} onClose={() => set(null)} />}
    </Context.Provider>
  );
}
