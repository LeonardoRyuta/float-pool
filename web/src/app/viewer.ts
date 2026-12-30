// Whose view a page shows: the name at its top left.
import { short } from "../components/Who";
import { GUEST_ROLE, useCast } from "./cast";
import { useSigner } from "./signer";

export type Viewer = { kind: "outsider" | "named" | "guest" | "own"; name: string; note?: string };

/** Our label without the number of the cast, which stands in full on the wallet's page. */
const plain = (label: string) => label.replace(/ \(test cast \d+\)$/, "");

export function useViewer(): Viewer {
  const { signer } = useSigner();
  const { labels } = useCast();
  if (!signer) return { kind: "outsider", name: "Outsider", note: "no wallet" };
  const info = labels[signer.address];
  if (signer.kind === "guest" || info?.role === GUEST_ROLE) return { kind: "guest", name: plain(info?.label ?? "Guest"), note: "its key is published" };
  return info ? { kind: "named", name: plain(info.label) } : { kind: "own", name: "You", note: short(signer.address) };
}
