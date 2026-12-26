// Does a cash-out or a public exit give a payment away? Works on the signer's own decrypted figures; nothing is sent.
import { formatDollars } from "./format.js";

export type RevealRisk = {
  kind: "everythingYouWerePaid" | "equalsIncomingPayment" | "equalsLastExit" | "equalsYourJoin";
  message: string;
  /** A smaller amount that raises none of these warnings. */
  suggestDollarUnits?: bigint;
};

const DOLLAR = 1_000_000n;
const CENT = 10_000n;

/** Amounts a reader would take for the same: within a cent, or within 100 ppm (interest and the pool's buffer). */
const alike = (a: bigint, b: bigint) => {
  const off = a > b ? a - b : b - a;
  return off <= CENT || off * 10_000n <= b;
};

export function revealRisk(i: {
  amountDollarUnits: bigint;
  privateDollarUnits: bigint;
  /** Dollar units this wallet ever made private (public on chain). */
  madePrivate: bigint;
  lastIncomingDollarUnits?: bigint;
  lastExitDollarUnits?: bigint;
  lastJoinDollarUnits?: bigint;
}): RevealRisk[] {
  const amount = i.amountDollarUnits;
  if (amount <= 0n) return [];
  const known = [i.lastIncomingDollarUnits, i.lastExitDollarUnits, i.lastJoinDollarUnits].filter((x): x is bigint => !!x);
  const suggestDollarUnits = suggestPart(amount, known);
  const shown = formatDollars(amount);
  const risks: RevealRisk[] = [];
  const add = (kind: RevealRisk["kind"], message: string) =>
    risks.push({ kind, message, ...(suggestDollarUnits && { suggestDollarUnits }) });

  if (i.madePrivate === 0n && i.privateDollarUnits > 0n && (amount >= i.privateDollarUnits || alike(amount, i.privateDollarUnits)))
    add("everythingYouWerePaid", `You never made dollars private yourself, so everything here was paid to you. Cashing out all of it shows anyone that you were paid ${shown}.`);
  const equal = (known: bigint | undefined) => !!known && alike(amount, known);
  if (equal(i.lastIncomingDollarUnits))
    add("equalsIncomingPayment", `${shown} is what you were last paid. Taking out the same amount in public shows the payment.`);
  if (equal(i.lastExitDollarUnits))
    add("equalsLastExit", `${shown} is what you last left the pool with. Taking out the same amount in public shows it.`);
  if (equal(i.lastJoinDollarUnits))
    add("equalsYourJoin", `${shown} is what you last joined with. Taking out the same amount in public shows it.`);
  return risks;
}

/** Less than half, rounded down to tens, dollars or cents, and not another amount that would be recognised. */
function suggestPart(amount: bigint, known: bigint[]): bigint | undefined {
  for (const part of [2n, 3n, 4n, 5n])
    for (const step of [10n * DOLLAR, DOLLAR, CENT]) {
      const candidate = (amount / part / step) * step;
      if (candidate > 0n && !known.some((k) => alike(candidate, k))) return candidate;
    }
  return undefined;
}
