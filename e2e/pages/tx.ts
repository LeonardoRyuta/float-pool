// /tx/:hash, the page of one transaction.
import type { Locator, Page } from "@playwright/test";
import { expect } from "../fixtures";

export const card = (page: Page) => page.getByTestId("explorer-card");
export const closeCard = async (page: Page) => {
  await card(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).not.toHaveURL(/#\/tx\//);
};
/** Presses what opens it, and waits for the receipt. */
export async function readCard(page: Page, open: Locator, patience?: { timeout: number }) {
  await open.click();
  await expect(card(page).locator(".rows .row").first()).toBeVisible(patience);
}
/** The line that opens what else was asked: the contract that holds the amount, and others. */
export const others = (page: Page) => page.getByText("The contract that holds it, and the others we asked about");
