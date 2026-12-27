import { addressUrl, type Address } from "@float/core";
import { useLabel } from "../app/cast";
import { LOCAL } from "../app/env";

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** A wallet: our label and team tag if it is one of ours, otherwise the short address, tagged "member" unless it has never been in a round. */
export function Who({ address, you, member = true }: { address: Address; you?: boolean; member?: boolean }) {
  const info = useLabel(address);
  return (
    <span className="who">
      {info && <strong>{info.label}</strong>}
      {LOCAL ? (
        <code>{short(address)}</code>
      ) : (
        <a href={addressUrl(address)} target="_blank" rel="noreferrer">
          <code>{short(address)}</code>
        </a>
      )}
      {you && <span className="tag tag-you">you</span>}
      {(info || member) && <span className="tag">{info?.team ?? (info ? "ours" : "member")}</span>}
    </span>
  );
}
