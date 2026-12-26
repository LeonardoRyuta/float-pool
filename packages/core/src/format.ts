import type { Address, Hash } from "./types.js";

const EXPLORER = "https://testnet.bscscan.com";
export const txUrl = (hash: Hash): string => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (a: Address): string => `${EXPLORER}/address/${a}`;

/** Raw units of a token with 18 decimals (U) per dollar unit (6 decimals). */
export const RAW_PER_DOLLAR_UNIT = 10n ** 12n;
/** Raw vU (8 decimals) per share unit (6 decimals). */
export const RAW_PER_SHARE_UNIT = 100n;

// share units * 100 raw vU * rate / 1e18 = raw U; raw U / 1e12 = dollar units.
const SHARE_SCALE = 10n ** 28n;

/** `exchangeRate` is Venus's: raw U per raw vU, scaled 1e18. Rounds down. */
export function sharesToDollars(shareUnits: bigint, exchangeRate: bigint): bigint {
  return (shareUnits * exchangeRate) / SHARE_SCALE;
}

/** Rounds down. */
export function dollarsToShares(dollarUnits: bigint, exchangeRate: bigint): bigint {
  return (dollarUnits * SHARE_SCALE) / exchangeRate;
}

/** Two decimals, round half up: 119997600 -> "120.00". */
export function formatDollars(dollarUnits: bigint): string {
  const negative = dollarUnits < 0n;
  const cents = ((negative ? -dollarUnits : dollarUnits) + 5000n) / 10000n;
  return `${negative && cents > 0n ? "-" : ""}${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}
