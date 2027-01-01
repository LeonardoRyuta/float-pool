// What chooses and what sends never share a place: clicking on at the same point, after the page has answered, sends nothing.
import type { Locator, Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { as, dev, DOLLAR, gas, giveBalance, joinAs, onLocalChain, PAYER, pc, seatHouse, shot, visitor } from "../local";
import { expect, test, useTestKey } from "../fixtures";
import { confirm, openBalance, usePart } from "../pages/cash-out";
import { go } from "../pages/entry";
import { inCorner, sidewaysScroll } from "../pages/frame";
import { leaveAmount, openTakeOut, takeOut } from "../pages/take-out";

const SLOW = { timeout: 90_000 };
const WINDOWS = [[1920, 1080], [1440, 900], [390, 844]] as const;
type Box = { x: number; y: number; width: number; height: number };
/** In the page, not in the window: a click may scroll. */
const box = (it: Locator) => it.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; });
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const SENDS = ["leave-all", "leave-public-confirm", "cash-out-confirm", "pay", "add-to-pool", "take-back", "close-round"].map((id) => `[data-testid="${id}"]`).join();

/** The place of `choice`, and then of everything that sends, watched until the page has been still for a while. */
async function neverThere(page: Page, place: Box, when: string) {
  for (let i = 0; i < 12; i++) {
    for (const send of await page.locator(SENDS).all()) {
      const at = await box(send).catch(() => null);
      if (at) expect(overlap(place, at), `${when}: ${await send.textContent().catch(() => "")} ${JSON.stringify([place, at])}`).toBe(false);
    }
    await page.waitForTimeout(150);
  }
}
/** Clicks on at the same point, slowly enough for every button to be awake, at the left end, the middle and the right end. */
async function clickOn(page: Page, choice: () => Locator, again: () => Promise<void>) {
  for (const part of [0.06, 0.5, 0.94]) {
    await again();
    await choice().scrollIntoViewIfNeeded();
    const at = (await choice().boundingBox())!;
    for (let n = 0; n < 5; n++) {
      await page.mouse.click(at.x + at.width * part, at.y + at.height / 2);
      await page.waitForTimeout(900);
    }
  }
}
async function member(page: Page, prepare?: (me: ReturnType<typeof privateKeyToAccount>) => Promise<void>) {
  const key = generatePrivateKey();
  const me = privateKeyToAccount(key);
  await giveBalance(me, 100n);
  await seatHouse();
  await prepare?.(me);
  await visitor(page, useTestKey, key);
  return { me, sent: () => pc.getTransactionCount({ address: me.address }) };
}

test.describe("what chooses and what sends", () => {
  onLocalChain();
  test.setTimeout(400_000);

  for (const shown of [true, false])
    test(`"All of it", with the balance ${shown ? "shown" : "sealed"}: the button that sends keeps its place and size, and clicking on only chooses`, async ({ page }) => {
      const { sent } = await member(page);
      await openTakeOut(page);
      if (shown) {
        await openBalance(page);
        await expect(page.getByTestId("bal-pool")).toBeVisible(SLOW);
      }
      const all = page.getByTestId("leave-everything");
      const none = async () => void ((await all.textContent()) === "Not all of it" && (await all.click(), await page.mouse.move(5, 5)));
      const before = await sent();
      for (const [width, height] of WINDOWS) {
        await page.setViewportSize({ width, height });
        await none();
        const [choice, send] = [await box(all), await box(takeOut(page))];
        await neverThere(page, choice, `${width}, nothing chosen`);
        await all.click();
        await expect(takeOut(page)).toHaveText(shown ? /^Take out all (100\.00|99\.99) in a round$/ : "Take out all of it in a round");
        expect(await box(takeOut(page)), `${width}: as it was`).toEqual(send);
        await neverThere(page, choice, `${width}, all of it`);
        await shot(page, `places-all-${shown ? "shown" : "sealed"}-${width}`);
        expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
        if (width === 1920) expect(await inCorner(page)).toEqual([]);
        await none();
        await leaveAmount(page).fill("30");
        expect(await box(takeOut(page)), `${width}: as it was`).toEqual(send);
        await leaveAmount(page).fill("");
        await clickOn(page, () => all, none);
        expect(await sent(), `${width}: nothing is sent`).toBe(before);
        await expect(page.getByTestId("leave-all")).toBeVisible();
      }
    });

  test('"Use 30.00" on /cash-out: "Cash out" never comes to its place, and clicking on only chooses', async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await gas(me.address);
    await giveBalance(PAYER, 100n);
    await (await as(PAYER)).pay(me.address, 80n * DOLLAR);
    await seatHouse();
    await (await as(me)).leave("all");
    await (await as(PAYER)).finishRound();
    await visitor(page, useTestKey, key);
    const sent = () => pc.getTransactionCount({ address: me.address });
    await go(page, "#/cash-out");
    await openBalance(page);
    await expect(page.locator("main [data-money]").first()).toBeVisible(SLOW);
    const field = page.getByTestId("cash-out-amount");
    const asks = async () => {
      await field.fill("80");
      await expect(usePart(page)).toBeVisible(SLOW);
      await page.mouse.move(5, 5);
    };
    const before = await sent();
    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      await asks();
      const choice = await box(usePart(page));
      await neverThere(page, choice, `${width}, warned`);
      await shot(page, `places-use-${width}`);
      if (width === 1920) expect(await inCorner(page)).toEqual([]);
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
      await usePart(page).click();
      await expect(usePart(page)).toHaveCount(0);
      await neverThere(page, choice, `${width}, a part of it`);
      await clickOn(page, () => usePart(page), asks);
      expect(await sent(), `${width}: nothing is sent`).toBe(before);
    }
  });

  test('"Leave now, in public" with the balance sealed: its confirmation never comes to its place, also once the balance is open', async ({ page }) => {
    const { sent } = await member(page);
    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      await openTakeOut(page);
      await page.reload(); // sealed again
      await openTakeOut(page);
      await page.getByTestId("leave-everything").click();
      const before = await sent();
      const leave = page.getByTestId("leave-public");
      const choice = await box(leave);
      const at = (await leave.boundingBox())!;
      await leave.click();
      await neverThere(page, choice, `${width}`);
      await expect(page.getByTestId("leave-public-confirm")).not.toHaveAttribute("aria-disabled", "true", SLOW);
      await neverThere(page, choice, `${width}, open`);
      await shot(page, `places-public-${width}`);
      for (let n = 0; n < 5; n++) (await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2), await page.waitForTimeout(900));
      expect(await sent(), `${width}: nothing is sent`).toBe(before);
    }
  });

  test('"Pay another guest wallet": "Pay" never comes to its place', async ({ page }) => {
    const [a, b] = [generatePrivateKey(), generatePrivateKey()];
    for (const key of [a, b]) await giveBalance(privateKeyToAccount(key), 100n); // the page takes either
    const sent = async () => Promise.all([a, b].map((key) => pc.getTransactionCount({ address: privateKeyToAccount(key).address })));
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [a, b].map((privateKey, i) => ({ address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${i + 1}` })) }));
    await page.goto("/#/app");
    await page.getByTestId("wallet-guest").click();
    const before = await sent();
    await go(page, "#/pay");
    const other = page.getByTestId("pay-another-guest");
    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      const again = async () => {
        await go(page, "#/pay");
        await page.getByTestId("pay-to").fill("");
        await page.getByTestId("pay-amount").fill("1");
        await page.mouse.move(5, 5);
      };
      await again();
      const choice = await box(other);
      await neverThere(page, choice, `${width}, nobody`);
      await other.click();
      await neverThere(page, choice, `${width}, the other guest`);
      await clickOn(page, () => other, again);
      expect(await sent(), `${width}: nothing is sent`).toEqual(before);
    }
  });

  for (const [path, field, prepare] of [
    ["#/take-out", "leave-amount", undefined],
    ["#/pay", "pay-amount", (page: Page) => page.getByTestId("pay-to").fill(dev(5).address)],
    ["#/cash-out", "cash-out-amount", undefined],
  ] as const)
    test(`"Show my balance" on ${path} with an amount typed: clicking on sends nothing`, async ({ page }) => {
      const { sent } = await member(page, async (me) => { await joinAs(me, 20n); await (await as(me)).withdrawPending(); });
      for (const [width, height] of WINDOWS) {
        await page.setViewportSize({ width, height });
        await go(page, path);
        await page.reload();
        await prepare?.(page);
        await page.getByTestId(field).fill("3");
        const before = await sent();
        const at = (await page.getByTestId("show-balance").boundingBox())!;
        for (let n = 0; n < 9; n++) (await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2), await page.waitForTimeout(900));
        expect(await sent(), `${width}: nothing is sent`).toBe(before);
      }
    });
});
