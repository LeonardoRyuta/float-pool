// The drawn parts of the look: the name of the product, its sign, the shape behind the word "sealed", and the rosette of a wallet.
import { memo } from "react";

/** A closed envelope. Decoration: the word beside it is the name. */
export const Mark = () => (
  <svg viewBox="0 0 28 20" aria-hidden="true">
    <path fill="none" stroke="currentColor" strokeWidth="2" d="M1 1h26v18H1zM1 1l13 10L27 1" />
  </svg>
);

export const Wordmark = () => <><Mark />Float</>;

/** The security envelope: its flap, and the window that would show what is inside. */
export const SealShape = () => (
  <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true">
    <path fill="currentColor" fillRule="evenodd" d="M.6 2h14.8L8 7ZM0 3.5l8 5.4 8-5.4V14H0ZM2 9.6v2.4h5.5V9.6Z" />
  </svg>
);

/** Two engraved rings whose shape follows from the address. Decoration, not a check: two wallets can look alike. */
export function rosettePath(address: string, small = false): string {
  const bytes = (address.slice(2).match(/../g) ?? []).map((pair) => parseInt(pair, 16));
  const pick = (salt: number) => bytes.reduce((sum, byte, i) => (sum * 31 + byte * (i + salt)) >>> 0, 7);
  let path = "";
  const ring = (radius: number, swing: number, waves: number, lines: number, twist: number) => {
    const points = small ? 72 : 180;
    for (let line = 0; line < lines; line++) {
      const shift = (line / lines) * 2 * Math.PI;
      for (let i = 0; i < points; i++) {
        const angle = (i / points) * 2 * Math.PI;
        const r = radius * (1 + swing * Math.sin(waves * angle + shift) + swing * 0.35 * Math.sin((waves + twist) * angle - shift));
        path += `${i ? "L" : "M"}${Math.round(440 + r * Math.cos(angle))} ${Math.round(440 + r * Math.sin(angle))}`;
      }
      path += "Z";
    }
  };
  const swing = 0.07 + (pick(1) % 24) / 100;
  const waves = 3 + (pick(2) % 10);
  const twist = 1 + (pick(3) % 4);
  if (small) ring(310, Math.max(swing, 0.12), waves, 3, twist);
  else {
    ring(300, swing, waves, 8, twist);
    ring(120 + (pick(4) % 60), 0.14 + (pick(5) % 22) / 100, 3 + (pick(6) % 6), 6, 1 + (pick(7) % 3));
  }
  return path;
}

/** `small`: beside a name in the rows of a round. */
export const Rosette = memo(function Rosette({ address, small }: { address: string; small?: boolean }) {
  return (
    <svg className={small ? "rosette rosette-small" : "rosette"} viewBox="0 0 880 880" aria-hidden="true">
      <path d={rosettePath(address, small)} />
    </svg>
  );
});
