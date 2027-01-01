// How long every page is, for a visitor, a guest and a member whose money waits in a round; that none scrolls sideways on a phone;
// and that the keyboard reaches every button and shows where it is.
import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test } from "../fixtures";
import { addToPool, as, d, dev, DOLLAR, gas, giveBalance, onLocalChain, openRound, pc, seatHouse, shot, visitor } from "../local";
import { screens } from "../pages/cash-out";
import { ROUTES, sidewaysScroll } from "../pages/frame";

/** Pages for reading what is on record: they may be as long as that is. */
const LONG = ["/limits", "/network/details"]; // /replay is measured where there is something in it (replay.spec.ts)
const go = async (page: Page, path: string) => {
  await page.evaluate((p) => void (location.hash = `#${p}`), path);
  await expect(page.locator("main")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main .loading, main [aria-busy='true']")).toHaveCount(0);
};

/** At 1440 x 900 and at 1920 x 1080 at most 2.2 screens, and at 390 px no sideways scroll. */
async function measure(page: Page, who: string, routes: string[]) {
  const [long, wide]: string[][] = [[], []];
  const seen: string[] = [];
  for (const path of routes) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await go(page, path);
    for (const [width, height] of [[1920, 1080], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      const n = await screens(page);
      if (width === 1440) seen.push(`${path} ${n.toFixed(2)}`);
      if (n > 2.2 && !LONG.includes(path) && !path.endsWith("/details")) long!.push(`${path} at ${width}: ${n.toFixed(2)}`);
    }
    for (const [width, height] of [[1920, 1080], [1440, 900], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      if ((await sidewaysScroll(page)) > 0) wide!.push(`${path} at ${width}`);
      await shot(page, `page-${who}-${path.replace(/\W+/g, "-").replace(/^-|-$/g, "").replace(/0x\w+/, "payment") || "home"}-${width}`);
    }
  }
  console.log(`      ${who}, screens at 1440 x 900: ${seen.join(", ")}`);
  expect(long, `${who}: longer than 2.2 screens`).toEqual([]);
  expect(wide, `${who}: scrolls sideways`).toEqual([]);
}

/** Tab from the top until it comes round: every button, link, field and fold that can be used, each with an outline. */
async function byKeyboard(page: Page): Promise<string[]> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo(0, 0);
    const usable = [...document.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled), select, summary")].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.tabIndex >= 0);
    // Of a group of radio buttons the keyboard stops at one.
    (window as any).left = new Set(usable.filter((e) => !(e instanceof HTMLInputElement && e.type === "radio")));
  });
  const missed: string[] = [];
  const count = await page.evaluate(() => (window as any).left.size as number);
  for (let n = 0; n < count + 12; n++) {
    await page.keyboard.press("Tab");
    const wrong = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      if (!e || e === document.body) return null;
      (window as any).left.delete(e);
      const s = getComputedStyle(e);
      const field = e.matches("input") && s.borderTopColor === getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      return (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 3) || field || e.matches("input") ? null : `no focus to be seen: ${e.textContent!.trim().slice(0, 40)}`;
    });
    if (wrong) missed.push(wrong);
  }
  return [...missed, ...(await page.evaluate(() => [...((window as any).left as Set<HTMLElement>)].filter((e) => e.isConnected).map((e) => `not reached: ${e.textContent!.trim().slice(0, 40) || e.id}`)))];
}

test.describe("every page", () => {
  onLocalChain();
  test.setTimeout(500_000);

  test("without a wallet", async ({ page }) => {
    await seatHouse();
    const { id } = await openRound();
    await page.goto("/");
    await measure(page, "visitor", [...ROUTES, `/round/${id}`, `/round/${id}/details`]);
  });

  test("with a guest wallet, and by keyboard", async ({ page }) => {
    const privateKey = generatePrivateKey();
    const { address } = privateKeyToAccount(privateKey);
    await gas(address);
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address, privateKey, label: "Guest 1" }] }));
    await page.goto("/#/app");
    await page.getByRole("button", { name: "Use a guest wallet" }).click();
    await expect(page.getByTestId("account")).toBeVisible();
    await measure(page, "guest", ROUTES);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of ROUTES) {
      await go(page, path);
      expect(await byKeyboard(page), path).toEqual([]);
    }
  });

  test("a member with money waiting in the round, and a payment", async ({ page }) => {
    const me = await visitor(page);
    await giveBalance(dev(6), 100n);
    const { hash } = await (await as(dev(6))).pay(me.address, 20n * DOLLAR);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await measure(page, "member", [...ROUTES, `/round/${id}`, `/round/${id}/details`, `/tx/${hash}`]);
    expect((await pc.getTransactionReceipt({ hash })).to!.toLowerCase()).toBe(d.shares.toLowerCase());
  });
});
