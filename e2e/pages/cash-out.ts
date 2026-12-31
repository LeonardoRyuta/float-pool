// /cash-out, and what holds for its headline and /take-out's.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";
import { shot } from "../local";

/** In the same tab, without loading the page again: what it has opened stays open. */
export async function openCashOut(page: Page) {
  await page.evaluate(() => void (location.hash = "#/cash-out"));
  await expect(page.locator("main h1")).toContainText(/Cash|You have/);
}
export const said = (page: Page) => page.locator("main h1");
export const amount = (page: Page) => page.getByTestId("cash-out-amount");
export const confirm = (page: Page) => page.getByTestId("cash-out-confirm");
export const usePart = (page: Page) => page.getByRole("button", { name: /^Use \d/ });

/** Opens the balance, if the page still asks for that. */
export async function openBalance(page: Page) {
  const show = page.getByTestId("show-balance");
  await expect(show.or(page.locator("main [data-money]")).first()).toBeVisible();
  if (await show.isVisible()) await show.click();
}

/**
 * At 1920, 1440 and 390: no word and no figure of the headline is broken, the parts of the page do not lie on one another,
 * the headline stays left of the camera's corner, and nothing scrolls sideways. Ends at 1920 x 1080.
 * `phone`: the name of a picture to take at 390, when pictures are asked for.
 */
export async function headlineHolds(page: Page, phone?: string) {
  for (const [width, height] of [[1440, 900], [390, 844], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    const wrong = await page.evaluate(() => {
      const found: string[] = [];
      const h1 = document.querySelector("main h1")!;
      const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode())
        for (const word of node.textContent!.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          if (range.getClientRects().length > 1) found.push(`broken: ${word[0]}`);
        }
      for (const whole of h1.querySelectorAll(".ui-money, .seal")) if (whole.getClientRects().length > 1) found.push(`broken: ${whole.textContent}`);
      if (h1.scrollWidth > h1.clientWidth + 1) found.push("the headline is wider than its place");
      if (innerWidth === 1920 && h1.getBoundingClientRect().right > 1440) found.push("the headline reaches the corner");
      const parts = [...document.querySelectorAll("main > *")].filter((e) => e.getClientRects().length);
      parts.slice(1).forEach((part, i) => {
        if (part.getBoundingClientRect().top < parts[i]!.getBoundingClientRect().bottom - 1) found.push(`${part.className || part.tagName} lies on the part above it`);
      });
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push("sideways scroll");
      return found;
    });
    expect(wrong, `${width} x ${height}`).toEqual([]);
    if (phone && width === 390) await shot(page, `${phone}-390`);
  }
}

/** How many screens the page is long. */
export const screens = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
