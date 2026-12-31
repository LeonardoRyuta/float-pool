// The drawn parts of the look: the name of the product, its sign, the ink behind the word "sealed", and the rosette of a wallet.
import { memo } from "react";

/** The name as outlines, its "o" inked in. The text is there for screen readers, search and tests. */
export const Wordmark = () => (
  <>
    <svg viewBox="0 0 178 52" aria-hidden="true">
      <path fill="currentColor" d="M28.5 19.9V29.6H12.2V19.9ZM45.9 1.9V21H32V13.1H19.2V36.8H26.3V48H1.3V36.8H5.3V13.1H1.3V1.9ZM62.8 37.1H66.1V48H45.4V37.1H49.1V11.5H45.4V0.6H62.8ZM85.8 48.8Q79.7 48.8 75.2 46.5Q70.8 44.3 68.3 40.3Q65.9 36.2 65.9 30.9Q65.9 25.5 68.3 21.4Q70.8 17.4 75.2 15.1Q79.7 12.9 85.8 12.9Q91.9 12.9 96.3 15.1Q100.8 17.4 103.2 21.4Q105.7 25.5 105.7 30.9Q105.7 36.2 103.2 40.3Q100.8 44.3 96.3 46.5Q91.9 48.8 85.8 48.8ZM133.5 48Q131.1 48 129.7 46.6Q128.4 45.3 128.4 42.7V36.7L129.2 35.5L128.7 32L128.4 30.4V27.4Q128.4 26 127.8 25.2Q127.2 24.4 126.2 24.1Q125.3 23.7 124 23.7Q122.3 23.7 121 24.4Q119.7 25.1 119.3 26.9L107.1 25.4Q107.6 21.6 109.6 18.7Q111.6 15.9 115.5 14.3Q119.4 12.7 125.5 12.7Q130.5 12.7 134.2 13.9Q137.9 15.1 140 17.9Q142 20.6 142 25.2V37H145.3V48ZM116.5 48.8Q111.1 48.8 108.5 46.3Q105.8 43.8 105.8 39.5Q105.8 34.8 109 32.5Q112.3 30.2 118.6 29.2L130 27.4V32.3L123.6 33.4Q121.7 33.7 120.9 34.5Q120 35.3 120 36.5Q120 37.7 120.9 38.4Q121.7 39.1 123.2 39.1Q124.6 39.1 125.9 38.3Q127.1 37.6 127.9 36.1Q128.7 34.5 128.7 32L130.1 39.1H128.1Q127.4 44.1 124.4 46.4Q121.3 48.8 116.5 48.8ZM162.7 34.2Q162.7 35.4 163.1 36Q163.5 36.6 164.2 36.6Q165 36.6 165.3 36Q165.7 35.4 165.7 34.2V31.2H177.1V34.2Q177.1 38.5 175.6 41.8Q174.2 45 171 46.8Q167.9 48.6 162.9 48.6Q158.1 48.6 155.1 46.8Q152 45 150.6 41.8Q149.1 38.5 149.1 34.2V24.7H144.2V13.7H149.1V4.2H162.7V13.7H177.1L177 24.7H162.7Z" />
    </svg>
    <span className="wordmark-text">Float</span>
  </>
);

/** A bank book with an F on its cover. Decoration: the word beside it is the name. */
export const Mark = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <path fill="var(--cover)" d="M6 2H52A8 8 0 0 1 60 10V54A8 8 0 0 1 52 62H6Z" />
    <path fill="var(--paper)" d="M6 2H13V62H6Z" />
    <path fill="var(--cover-ink)" d="M38.8 23.5V30.9H26.4V23.5ZM52.2 9.6V24.3H41.6V18.3H31.7V36.4H37.2V45H18V36.4H21.1V18.3H18V9.6Z" />
  </svg>
);

/** The ink over an amount. It fills whatever box holds the word, which is real text on top of it (ui.css, .seal-face svg). */
export const SealShape = () => (
  <svg viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
    <path fill="currentColor" d="M7 13C62 5 150 9 236 5S372 8 395 9C398 17 392 23 394 31S399 45 396 54 389 64 392 74 391 88 388 93C320 99 232 92 160 96S52 97 10 93C4 85 9 78 7 69S1 55 4 45 10 33 6 25 5 17 7 13Z" />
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
