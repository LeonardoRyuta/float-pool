// /received, what a wallet was paid last.
import type { Page } from "@playwright/test";

export async function openReceived(page: Page) {
  await page.evaluate(() => void (location.hash = "#/received"));
}
export const received = (page: Page) => page.getByTestId("received-amount");
