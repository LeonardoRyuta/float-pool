// "How this works".
import type { Page } from "@playwright/test";

export const part = (page: Page, name: "public" | "rounds" | "read" | "wrong" | "network" | "check") => page.getByTestId(`how-${name}`);
/** How many window heights the page is. */
export const screens = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
/** Everything on it that comes from a read has had time to come. */
export const settled = async (page: Page) => {
  await page.getByTestId("live-numbers").waitFor({ state: "attached" }); // on a phone it is in a closed part
  await page.waitForLoadState("networkidle");
};
