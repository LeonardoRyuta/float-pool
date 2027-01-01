// The states that pass, on the pages that are filmed: a balance being opened, a step that runs, a block that is waited for. The node is
// slow and each state is held, so that it can be looked at; the page itself watches the corner of the camera in between as well.
import type { Page } from "@playwright/test";
import { dollarsToShares, exchangeRate, readRound } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, isRpc, LOCAL, test, useTestKey } from "../fixtures";
import { as, d, DOLLAR, emptyRound, gas, giveBalance, joinAs, onLocalChain, openRound, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { amount, confirm, openCashOut } from "../pages/cash-out";
import { cornerSeen, inCorner, sidewaysScroll, watchCorner } from "../pages/frame";
import { counts, openNetwork, standInForNym, strip } from "../pages/network";
import { openRoundPage, roundPage } from "../pages/round";

// CI has Chromium. `FLOAT_BROWSER=firefox` or `webkit` runs these in another one.
const browserName = (process.env.FLOAT_BROWSER ?? "chromium") as "chromium" | "firefox" | "webkit";
test.use({ browserName, ...(browserName !== "chromium" && { userAgent: undefined }) });

const SLOW_KEYS = 4;
const person = (label: string) => {
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  return { key, account, address: account.address, label };
};
type Person = ReturnType<typeof person>;

/** Signs in as `who` with a node that takes its time and a key network that takes seconds. `hold.receipts`: no block comes while it is true. `hold.slow`: it comes late. */
async function slowly(page: Page, who: Person, all: Person[]) {
  const hold = { receipts: false, slow: false };
  await watchCorner(page);
  await page.addInitScript((s) => sessionStorage.setItem("float.mockKeys", `slow:${s}`), SLOW_KEYS);
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    await new Promise((done) => setTimeout(done, hold.slow && body?.method === "eth_getTransactionReceipt" ? 3_000 : 150));
    if (hold.receipts && body?.method === "eth_getTransactionReceipt") return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: null } }).catch(() => {});
    await route.continue().catch(() => {});
  });
  await visitor(page, useTestKey, who.key, { labels: Object.fromEntries(all.map((p) => [p.address, { label: p.label, team: "test wallet" }])) });
  return hold;
}
/** This state, now: nothing in the corner, and nothing beyond the window. */
async function passing(page: Page, name: string) {
  expect(await inCorner(page), name).toEqual([]);
  expect(await sidewaysScroll(page), name).toBeLessThanOrEqual(0);
  // The film shows one screen: what comes last has to be on it.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${name}: one screen`).toBeLessThanOrEqual(1);
  await shot(page, `passing-${name}`);
}
/** Everything that was on this page since it was loaded. */
async function neverInCorner(page: Page) {
  await expect.poll(async () => (await cornerSeen(page)).looks, { message: "the page is watched", timeout: 60_000 }).toBeGreaterThan(50);
  const { hits } = await cornerSeen(page);
  expect(hits).toEqual([]);
}
const large = (page: Page) => page.locator("main .seal-large");
/** Where it stands once the page is laid out for the size of its window: the same in two frames that follow each other. */
const box = (page: Page) => large(page).evaluate(async (e) => {
  const now = () => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  let was = now();
  for (let still = 0; still < 3; ) {
    await frame();
    const is = now();
    still = `${is}` === `${was}` ? still + 1 : 0;
    was = is;
  }
  return was;
});
/** Presses "Show my balance": what is being opened stands exactly where "sealed" stood, at every width. Ends at 1920 x 1080. */
async function opens(page: Page, name: string) {
  const sizes = [[390, 844], [1440, 900], [1920, 1080]] as const;
  const sealed: number[][] = [];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    sealed.push(await box(page));
  }
  await page.getByTestId("show-balance").click();
  await expect(large(page)).toHaveAttribute("data-state", "decrypting");
  await passing(page, name);
  for (const [i, [width, height]] of sizes.entries()) {
    await page.setViewportSize({ width, height });
    await expect(large(page), "still being opened").toHaveAttribute("data-state", "decrypting");
    const now = await box(page);
    expect(Math.abs(now[0]! - sealed[i]![0]!), `${name}, ${width}: it begins where "sealed" did`).toBeLessThanOrEqual(1);
    expect(now[2]!, `${name}, ${width}: no wider than "sealed"`).toBeLessThanOrEqual(sealed[i]![2]! + 2);
    expect(Math.abs(now[3]! - now[1]! - (sealed[i]![3]! - sealed[i]![1]!)), `${name}, ${width}: as high`).toBeLessThanOrEqual(3);
    expect(await sidewaysScroll(page), `${name}, ${width}`).toBeLessThanOrEqual(0);
  }
}

test.describe("states that pass", () => {
  onLocalChain();
  test.setTimeout(400_000);

  test("a payment: the balance opens, the steps run, and the payee opens it", async ({ page, browser, baseURL }) => {
    const [ana, ben] = [person("Ana"), person("Ben")];
    await giveBalance(ana.account, 240n);
    await gas(ben.address);
    const hold = await slowly(page, ana, [ana, ben]);
    await page.goto(`/#/pay?to=${ben.address}`);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    await passing(page, "pay-sealed");
    await opens(page, "pay-decrypting");
    await expect(page.getByTestId("bal-pool")).toHaveText("240.00U");
    await page.getByTestId("pay-amount").fill("80");
    hold.receipts = true;
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block", { timeout: 90_000 });
    await passing(page, "pay-waiting");
    hold.receipts = false;
    await expect(page.getByTestId("sent-amount")).toBeVisible({ timeout: 90_000 });
    await passing(page, "pay-sent");
    await expect(page.getByTestId("left")).toBeVisible({ timeout: 90_000 });
    const hash = await page.getByTestId("tx-line").getByRole("link").first().getAttribute("title");
    await neverInCorner(page);

    const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 } });
    const payee = await context.newPage();
    const late = await slowly(payee, ben, [ana, ben]);
    await payee.goto("/#/received");
    await expect(payee.getByTestId("show-balance")).toBeVisible();
    await opens(payee, "received-decrypting");
    await expect(payee.getByTestId("received-amount")).toContainText("80.00", { timeout: 60_000 });
    await passing(payee, "received-opened");
    late.slow = true;
    await payee.evaluate((h) => void (location.hash = `#/tx/${h}`), hash);
    await expect(payee.getByTestId("explorer-card")).toContainText("Reading the receipt");
    await passing(payee, "tx-reading");
    await expect(payee.getByTestId("who-can-open")).toBeVisible({ timeout: 60_000 });
    await payee.getByTestId("who-can-open").click();
    await passing(payee, "tx-asking");
    await expect(payee.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await neverInCorner(payee);
    await context.close();
  });

  test("a round: one's own amount opens, then it closes, settles and pays out", async ({ page }) => {
    const [ana, ben, cy, dee] = [person("Ana"), person("Ben"), person("Cy"), person("Dee")];
    for (const who of [ana, cy, dee]) await gas(who.address);
    await giveBalance(ben.account, 100n);
    await emptyRound();
    await joinAs(ana.account, 200n);
    await joinAs(cy.account, 60n);
    await joinAs(dee.account, 40n);
    await (await as(ben.account)).leave(dollarsToShares(80n * DOLLAR, await exchangeRate(pc, d.vToken)));
    const { id } = await openRound();
    await slowly(page, ben, [ana, ben, cy, dee]);
    let held: "closed" | "settled" | null = "closed";
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      if (!held || body?.method !== "eth_getTransactionReceipt" || (await readRound(pc, d, id)).state !== held) return route.fallback();
      await route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: null } }).catch(() => {});
    });
    await openRoundPage(page);
    await expect(page.getByTestId("handle")).toHaveCount(4);
    await passing(page, "round-sealed");
    await page.getByTestId("show-mine").click();
    await expect(page.locator('main [data-state="decrypting"]').first()).toBeVisible();
    await passing(page, "round-decrypting");
    // This page does not ask again by itself: the slow key network has refused, and the page says so.
    await expect(page.getByTestId("show-mine")).toHaveText("Try again", { timeout: 60_000 });
    await passing(page, "round-not-opened");
    await page.waitForTimeout(SLOW_KEYS * 1000);
    await page.getByTestId("show-mine").click();
    await expect(page.getByTestId("own-pending")).toHaveText("80.00", { timeout: 60_000 });
    await page.getByTestId("close-round").click();
    await expect.poll(async () => (await readRound(pc, d, id)).state, { timeout: 90_000 }).toBe("closed");
    await page.waitForTimeout(2_000);
    await passing(page, "round-closing");
    held = "settled";
    await expect(page.getByTestId("round-net")).toBeVisible({ timeout: 90_000 });
    await page.waitForTimeout(2_000);
    await passing(page, "round-payout-running");
    held = null;
    await expect(roundPage(page).getByTestId("round-headline")).toContainText("paid out", { timeout: 90_000 });
    await neverInCorner(page);
  });

  test("a cash-out: the balance opens, both steps run, and the rest is opened again", async ({ page }) => {
    const [ana, ben] = [person("Ana"), person("Ben")];
    await giveBalance(PAYER, 100n);
    await gas(ben.address);
    await (await as(PAYER)).pay(ben.address, 80n * DOLLAR);
    await emptyRound();
    await seatHouse();
    await (await as(ben.account)).leave("all");
    await (await as(PAYER)).finishRound();
    const hold = await slowly(page, ben, [ana, ben]);
    await openCashOut(page);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    await opens(page, "cash-out-decrypting");
    await expect(page.locator("main h1")).toContainText("80.00", { timeout: 60_000 });
    await amount(page).fill("30");
    await expect(confirm(page)).not.toHaveAttribute("aria-disabled", "true");
    await page.evaluate(() => sessionStorage.setItem("float.mockKeys", "slow:15")); // so that "being opened" outlasts a picture
    hold.receipts = true;
    await confirm(page).click();
    await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block", { timeout: 90_000 });
    await passing(page, "cash-out-first-step");
    hold.receipts = false;
    const links = page.getByTestId("step").filter({ has: page.getByRole("link") });
    await expect.poll(async () => { hold.receipts = (await links.count()) > 1; return hold.receipts || (await page.getByTestId("cashed-out").count()) > 0; }, { timeout: 90_000, intervals: [20] }).toBe(true);
    await passing(page, "cash-out-second-step");
    hold.receipts = false;
    await expect(page.getByTestId("being-opened")).toBeVisible({ timeout: 90_000 });
    await passing(page, "cash-out-being-opened");
    await expect(page.getByTestId("left-sealed")).toContainText("50.00", { timeout: 60_000 });
    await neverInCorner(page);
  });

  test("a first join: its three transactions, and the round finished from its page", async ({ page }) => {
    const cy = person("Cy");
    await emptyRound();
    await seatHouse();
    await slowly(page, cy, [cy]);
    await tab(page, "add");
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("1000.00", { timeout: 60_000 });
    await page.getByTestId("add-to-pool-amount").fill("60");
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("pending-state")).toBeVisible();
    await passing(page, "add-running");
    await expect(page.getByTestId("added")).toContainText("Your 60.00 ", { timeout: 120_000 });
    await passing(page, "add-done");
    const { id } = await openRound();
    await page.goto(`/#/round/${id}`);
    await page.getByTestId("close-round").click();
    await expect(roundPage(page).getByTestId("round-headline")).toContainText("paid out", { timeout: 120_000 });
    await neverInCorner(page);
  });
});

test("the private network, switched on from its page: its client loads, then it counts", async ({ page }) => {
  test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
  test.setTimeout(200_000);
  await watchCorner(page);
  await standInForNym(page);
  let connected = () => {};
  const held = new Promise<void>((done) => (connected = done));
  await page.route(/\/assets\/dist-[^/]+\.js$/, (route) => held.then(() => route.fallback()));
  await useTestKey(page, generatePrivateKey());
  await page.goto("/#/app");
  await openNetwork(page);
  await expect(page.getByTestId("network-node")).toHaveText("directly");
  await neverInCorner(page);
  await Promise.all([page.waitForEvent("load"), page.getByTestId("network-on").click()]);
  await expect(strip(page)).toHaveAttribute("data-phase", "loading");
  await page.waitForTimeout(2_000);
  await passing(page, "network-switching");
  connected();
  await expect(strip(page)).toHaveAttribute("data-phase", "ready", { timeout: 60_000 });
  await expect.poll(async () => (await counts(page)).node, { timeout: 60_000 }).toBeGreaterThan(0);
  await passing(page, "network-on");
  await neverInCorner(page);
});
