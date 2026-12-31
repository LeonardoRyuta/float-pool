// /take-out.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";

export async function openTakeOut(page: Page) {
  await page.evaluate(() => void (location.hash = "#/take-out"));
  await expect(page.getByTestId("leave-all")).toBeVisible();
}
export const leaveAmount = (page: Page) => page.getByTestId("leave-amount");
/** In a round, sealed. */
export const takeOut = (page: Page) => page.getByTestId("leave-all");
