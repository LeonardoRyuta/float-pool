// The form that pays, on /app and on /pay, and what /pay shows while a payment runs and after it.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";

/** Fills it in; the press is the caller's, who may want to time it. */
export async function fillPay(page: Page, to: string, amount: string) {
  await page.getByTestId("pay-to").fill(to);
  await page.getByTestId("pay-amount").fill(amount);
}
/** In the same tab, without loading the page again: what it has opened stays open. */
export async function openPay(page: Page, to?: string) {
  await page.evaluate((hash) => void (location.hash = hash), `#/pay${to ? `?to=${to}` : ""}`);
  // The form of /app has the same test ids and is on the page a moment longer: what is typed into that one is lost.
  await expect(page.locator(".pay-form").getByTestId("pay")).toBeVisible();
  // Signing in may end on /pay already, and the form for an address takes the place of that one.
  if (to) await expect(page.getByTestId("pay-address")).toHaveText(to, { ignoreCase: true });
}
/** Its one sentence. */
export const said = (page: Page) => page.locator("main h1");
/** The balance as /pay names it, such as "120.00". */
export async function openOnPay(page: Page, patience?: { timeout: number }): Promise<string> {
  await page.getByTestId("show-balance").click();
  await expect(page.getByTestId("bal-pool")).toHaveText(/^\d+\.\d\dU$/, patience);
  return (await page.getByTestId("bal-pool").innerText()).replace("U", "");
}
