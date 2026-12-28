// Our own internet address never goes into a report whole. With FLOAT_SHOW_DIRECT=1 (the owner's yes) its first two parts
// are shown, so that a reader can see it is not the mixnet exit's; otherwise nothing of it is.
export function maskAddress(address: string): string {
  const v6 = address.includes(":");
  const parts = address.split(v6 ? ":" : ".");
  if (v6 ? parts.length < 3 : parts.length !== 4) throw new Error("not an internet address");
  return v6 ? `${parts[0]}:${parts[1]}:x:x` : `${parts[0]}.${parts[1]}.x.x`;
}
export const directRow = (address: string) =>
  process.env.FLOAT_SHOW_DIRECT === "1" ? `${maskAddress(address)} (ours, the rest hidden)` : "ours, not recorded";
