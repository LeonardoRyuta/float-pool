// /round and the rounds on /app.
import type { Locator, Page } from "@playwright/test";
import { disclosedKey, type Address, type CastInfo } from "@float/core";
import { expect } from "../fixtures";

export const roundPanel = (page: Page, id: number) =>
  page.locator(".round", { has: page.locator('[data-testid="round-id"]', { hasText: new RegExp(`^Round ${id}$`) }) });

/** The page of a round. Its text is the headline, then what stands under it. */
export const roundPage = (page: Page) => page.getByTestId("round-page");
/** Without a number: the round that comes first for whoever looks. The wallet in use stays, because only the part after # changes. */
export async function openRoundPage(page: Page, id?: number) {
  await page.goto(id ? `/#/round/${id}` : "/#/round");
  await expect(roundPage(page)).toBeVisible({ timeout: 45_000 });
}
export const openRoundDetails = (page: Page, id: number) => page.goto(`/#/round/${id}/details`);

/** As if we had published these amounts (dollars): they join the staged names of this tab, which is loaded again. */
export async function disclose(page: Page, pool: Address, id: number, sides: { joins?: Record<Address, number>; exits?: Record<Address, number> }) {
  const units = (side: Record<Address, number> = {}) => Object.fromEntries(Object.entries(side).map(([who, dollars]) => [who, String(dollars * 1e6)]));
  await page.addInitScript(([key, more]) => {
    const cast = JSON.parse(sessionStorage.getItem("float.cast") ?? "{}") as Partial<CastInfo>;
    const now = cast.disclosed?.[key];
    const both = { joins: { ...now?.joins, ...more.joins }, exits: { ...now?.exits, ...more.exits } };
    sessionStorage.setItem("float.cast", JSON.stringify({ ...cast, disclosed: { ...cast.disclosed, [key]: both } }));
  }, [disclosedKey(pool, id), { joins: units(sides.joins), exits: units(sides.exits) }] as const);
  await page.reload();
}

export const memberRow = (page: Page, who: string) => page.locator(`[data-testid="member-row"][data-member="${who}"]`);
/** How far the page goes on below the window, in pixels. */
export const belowTheFold = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
export const fontSize = (l: Locator) => l.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
