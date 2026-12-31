// /outside, what somebody without a wallet sees.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";

/** In the same tab, without loading the page again: what it has opened stays open. */
export async function openOutside(page: Page) {
  await page.evaluate(() => void (location.hash = "#/outside"));
  await expect(page.getByTestId("outsider-panel")).toBeVisible();
  const worked = page.getByTestId("worked-out-fold"); // what can be worked out is a click away
  if (!(await worked.evaluate((e) => (e as HTMLDetailsElement).open))) await worked.locator(":scope > summary").click();
}
/** A look from outside, then back to where the page was. */
export async function lookOutside(page: Page, look: () => Promise<unknown>) {
  const from = await page.evaluate(() => location.hash);
  await openOutside(page);
  await look();
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(from);
}
