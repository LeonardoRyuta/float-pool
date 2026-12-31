// /wallet: what the wallet holds, and behind a click what it is made of and what was sent.
import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";
import { go } from "./entry";

export const openWallet = (page: Page) => go(page, "#/wallet");

async function unfold(fold: Locator) {
  await expect(fold).toBeVisible();
  if (!(await fold.evaluate((e) => (e as HTMLDetailsElement).open))) await fold.locator(":scope > summary").click();
}
/** Put in, earned and how fast it grows: once the balance is open. */
export const openPosition = (page: Page) => unfold(page.locator(".balance details", { hasText: "Position and interest" }));
/** The list of what this browser sent, on the wallet page. */
export async function openHistory(page: Page) {
  await openWallet(page);
  await unfold(page.getByTestId("history"));
}
