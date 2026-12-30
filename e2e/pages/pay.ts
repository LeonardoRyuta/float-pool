// The form that pays, on /app and on /pay.
import type { Page } from "@playwright/test";

/** Fills it in; the press is the caller's, who may want to time it. */
export async function fillPay(page: Page, to: string, amount: string) {
  await page.getByTestId("pay-to").fill(to);
  await page.getByTestId("pay-amount").fill(amount);
}
