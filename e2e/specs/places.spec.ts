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
/** Every width from a small phone to a large screen, and 1920 and 1440 at 200% zoom. */
const SWEEP = [...Array.from({ length: 57 }, (_, i) => [320 + i * 40, 900]), [901, 900], [1024, 768], [1280, 720], [1366, 768], [1439, 900], [1441, 900], [960, 540], [720, 450]] as [number, number][];
const CHOOSES = ["use-part", "leave-everything", "show-balance", "leave-public", "pay-another-guest"].map((id) => `[data-testid="${id}"]`).join();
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
    for (let n = 0; n < 3; n++) {
      await page.mouse.click(at.x + at.width * part, at.y + at.height / 2);
      await page.waitForTimeout(700);
    }
  }
}
/** In each of these windows: what chooses and what sends is inside the page's width, nothing lies on it once scrolled to, and the two are apart. */
async function reachable(page: Page, must: string[]) {
  const wrong: string[] = [];
  for (const [width, height] of SWEEP) {
    await page.setViewportSize({ width, height });
    wrong.push(...(await page.evaluate(([choose, send, must]) => {
      const out: string[] = [];
      const seen = (ids: string) => [...document.querySelectorAll<HTMLElement>(ids)].filter((e) => e.checkVisibility());
      for (const id of must) if (!seen(`[data-testid="${id}"]`).length) out.push(`${id} is not there`);
      for (const e of [...seen(choose), ...seen(send)]) {
        const name = e.dataset.testid!;
        e.scrollIntoView({ block: "center" });
        const r = e.getBoundingClientRect();
        if (r.left < 0 || r.right > document.documentElement.clientWidth + 0.5) out.push(`${name} ends at ${r.right.toFixed()}`);
        if (e.scrollWidth > e.clientWidth + 1) out.push(`${name} is cut`);
        for (const part of [0.1, 0.5, 0.9]) {
          const top = document.elementFromPoint(r.left + r.width * part, r.top + r.height / 2);
          if (!top || !e.contains(top)) out.push(`${name} is covered at ${part}`);
        }
      }
      for (const a of seen(choose)) for (const b of seen(send)) {
        const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
        if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) out.push(`${a.dataset.testid} lies on ${b.dataset.testid}`);
      }
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push(`sideways scroll: ${[...document.querySelectorAll<HTMLElement>("main *")].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).slice(0, 3).map((e) => `${e.tagName}.${e.className} ${e.textContent!.slice(0, 40)}`).join(" | ")}`);
      return out;
    }, [CHOOSES, SENDS, must] as const)).map((what) => `${width} x ${height}: ${what}`));
  }
  expect(wrong).toEqual([]);
  await page.setViewportSize({ width: 1920, height: 1080 });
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
      await none();
      await all.click();
      await reachable(page, ["leave-everything", "leave-all", "leave-public"]);
      await page.getByTestId("leave-public").click();
      await reachable(page, ["leave-everything", "leave-all", "leave-public-confirm"]);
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
    await asks();
    await reachable(page, ["use-part", "cash-out-confirm"]);
    for (const [width, height] of [[1024, 768], [960, 540]] as const) (await page.setViewportSize({ width, height }), await shot(page, `places-use-${width}`));
    for (const [width, height] of [[1024, 768], ...WINDOWS] as const) {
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
      for (let n = 0; n < 3; n++) (await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2), await page.waitForTimeout(700));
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
        for (let n = 0; n < 4; n++) (await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2), await page.waitForTimeout(700));
        expect(await sent(), `${width}: nothing is sent`).toBe(before);
      }
    });
});
