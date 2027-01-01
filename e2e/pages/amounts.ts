// A test that says "this amount is nowhere on the page" must not be answered by a block, round, hash, address or clock time that
// happens to hold the same digits: block 3,461 is not a member's 461.
import type { Locator } from "@playwright/test";
import { expect } from "../fixtures";

/** Where a number ends that is no amount: no more digits, no cents, and no unit. "block 461.00" and "round 80 U" are amounts. */
const ENDS = String.raw`(?![.,]?\d|\s?U\b)`;
/** Exactly the forms in which the site writes a number that is no amount. */
const NOT_AMOUNTS = [
  /0x(?:[\da-f]{64}|[\da-f]{40}|[\da-f]{4}…[\da-f]{4})/gi, // hash or address, whole or short
  new RegExp(String.raw`\bblocks? (?:read )?(?:\d{1,3}(?:,\d{3})+|\d+)${ENDS}`, "gi"),
  new RegExp(String.raw`\bround \d+${ENDS}`, "gi"),
  new RegExp(String.raw`(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?${ENDS}`, "g"), // a time of day
];
export const amountsOnly = (text: string) =>
  NOT_AMOUNTS.reduce((rest, not) => rest.replace(not, " "), text)
    // The text of a whole region runs a label into the amount after it ("left30.00"), and the amount into its unit ("30U"), where
    // `\b` would find no number.
    .replace(/([a-z])(?=\d)|(\d)(?=U\b)/gi, "$1$2 ");

/** Nothing in the region reads as one of these amounts: all of its text, hidden parts too, as `not.toContainText` reads it. */
export const expectNoAmount = (region: Locator, amounts: RegExp) =>
  expect.poll(async () => amountsOnly((await region.textContent()) ?? "")).not.toMatch(amounts);
