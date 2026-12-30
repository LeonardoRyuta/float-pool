// Whose view a page shows: the name on its cover.
import type { Address } from "@float/core";
import { GUEST_ROLE, useCast } from "./cast";
import { useSigner } from "./signer";

/** `elsewhere`: a wallet is connected, on another network. `chainId`: which one. */
export type Viewer = { kind: "outsider" | "named" | "guest" | "own" | "elsewhere"; name: string; note?: string; address?: Address; chainId?: number };

/** Our label without the number of the cast, which stands in full on the wallet's page. */
const plain = (label: string) => label.replace(/ \(test cast \d+\)$/, "");

export function useViewer(): Viewer {
  const { signer, elsewhere } = useSigner();
  const { labels } = useCast();
  if (!signer && elsewhere) return { kind: "elsewhere", name: "Your wallet", note: `on another network (chain ${elsewhere.chainId})`, address: elsewhere.address, chainId: elsewhere.chainId };
  if (!signer) return { kind: "outsider", name: "Outsider", note: "no wallet" };
  const { address } = signer;
  const info = labels[address];
  if (signer.kind === "guest" || info?.role === GUEST_ROLE) return { kind: "guest", name: plain(info?.label ?? "Guest"), note: "its key is published", address };
  return info ? { kind: "named", name: plain(info.label), address } : { kind: "own", name: "You", address };
}
