// What a wallet holds: the figures, what they are made of, and the list of what it sent.
import { readFileSync } from "node:fs";
import { abis, disclosedKey } from "@float/core";
import type { Locator, Page } from "@playwright/test";
import { createWalletClient, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, RPC, test, useTestKey } from "../fixtures";
import { addToPool, as, d, DOLLAR, emptyRound, finish, gas, giveBalance, onLocalChain, openHistory, openRound, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { openPosition, openWallet } from "../pages/wallet";

const opacity = (page: Page, id: string) => page.getByTestId(id).evaluate((e) => {
  let o = 1;
  for (let x: Element | null = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
  return o;
});
const money = async (l: Locator) => parseFloat(await l.innerText());
const show = async (page: Page) => (await openWallet(page), await page.getByTestId("show-balance").click());

test.describe("wallet", () => {
  onLocalChain();

  test("while a new balance is opened the old one is dimmed and called old", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await (await as(PAYER)).pay(address, 80n * DOLLAR);
    await seatHouse();
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "slow:6"));
    await visitor(page, useTestKey, key);
    await show(page);
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await tab(page, "leave");
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await openWallet(page);
    await expect(page.getByTestId("bal-updating")).toContainText("Updating");
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    for (const id of ["bal-total", "bal-pool"]) expect(await opacity(page, id), id).toBeCloseTo(0.35, 2);
    await expect(page.locator(".balance")).toContainText("These are the figures from before the last change.");
    // The old figure still counts what now waits in the round, so the page must not say that it does not.
    await expect(page.getByTestId("bal-waiting")).toHaveCount(0);
    await shot(page, "updating", page.locator(".balance"));
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await expect(page.getByTestId("bal-waiting")).toBeVisible();
    await emptyRound();
  });

  test("interest: what is waited for is said until a cent is there, then the cent is shown", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await (await as(PAYER)).finishRound();
    await show(page);
    await openPosition(page);
    const card = page.getByTestId("position-card");
    await expect(card.getByTestId("interest-waiting")).toContainText("No interest to show yet.");
    await expect(card).not.toContainText("+0.00");
    // The mock market pays interest only when its rate is moved: by 0.5% here, and back again.
    const market = { address: d.vToken, abi: parseAbi(["function setExchangeRate(uint256)", "function exchangeRateStored() view returns (uint256)"]) } as const;
    const rate = await pc.readContract({ ...market, functionName: "exchangeRateStored" });
    const wc = createWalletClient({ account: PAYER, chain: hardhat, transport: http(RPC) });
    const move = async (to: bigint) => pc.waitForTransactionReceipt({ hash: await wc.writeContract({ ...market, functionName: "setExchangeRate", args: [to] }) });
    await move((rate * 1005n) / 1000n);
    try {
      await expect(card.getByTestId("interest")).toHaveText(/^Interest earned: \+0\.(49|50) U in less than a day\.$/);
      await expect(card.getByTestId("interest-waiting")).toHaveCount(0);
      await shot(page, "interest", page.locator(".balance"));
    } finally {
      await move(rate);
    }
  });

  test("the figure on top is everything the wallet holds hidden, before and after it leaves the pool, and says how it earns", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 80n * DOLLAR);
    await visitor(page, useTestKey, key);
    await show(page);
    const total = page.getByTestId("bal-total");
    await expect(total).toHaveText("80.00 U");
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer. Worth now: 80.00 U");
    const cover = () => page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().width);
    const wide = await cover();
    await page.evaluate(() => void (location.hash = "#/pay"));
    await expect(page.getByTestId("pay")).toBeVisible();
    expect(await cover(), "the cover is as wide as on Pay").toBe(wide);
    await page.evaluate(() => void (location.hash = "#/wallet"));
    // Paid, never joined: the page still says that it earns and where, and claims no interest figure.
    await expect(page.getByTestId("earning")).toContainText("a mock Venus market that pays no interest. On the real one it grows at Venus's rate.");
    await expect(page.locator(".balance")).not.toContainText("Interest:");
    await expect(page.getByTestId("rail-step-1"), "no first steps for somebody who was paid").toHaveCount(0);

    // A payment is off the total as soon as the page says "Sent", or the page says that it is catching up.
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(PAYER.address);
    await page.getByTestId("pay-amount").fill("30");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toBeVisible();
    await openWallet(page);
    const meanwhile = await page.locator(".balance").innerText(); // the new figure, or that it is being fetched; never the old total
    expect(meanwhile).toMatch(/50\.00 U|Updating|decrypting/);
    if (!meanwhile.includes("Updating")) expect(await total.allInnerTexts()).not.toContain("80.00 U");
    await expect(total).toHaveText("50.00 U");

    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await openWallet(page);
    await expect(page.getByTestId("bal-waiting")).toContainText(`Not counted here: what you have waiting in round ${(await openRound()).id}.`);
    await finish(page);
    await openWallet(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(total).toHaveText("50.00 U");
    await expect(page.getByTestId("bal-waiting")).toHaveCount(0);
    await expect(page.getByTestId("earning")).toHaveCount(0);

    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await openWallet(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(Math.round(100 * (await money(total)))).toBe(Math.round(100 * ((await money(page.getByTestId("bal-pool"))) + (await money(page.getByTestId("bal-private-dollars"))))));
    await expect(total).toHaveText("1050.00 U");
  });

  test("P0-1: money you were paid is never shown as interest", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 80n * DOLLAR);
    await visitor(page, useTestKey, key);
    await seatHouse();
    await addToPool(page, "10.00");
    await finish(page);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");
    await expect(page.getByTestId("position-mixed")).toContainText("How much of it is interest we cannot tell");
    await expect(page.locator(".balance")).not.toContainText("Interest:");
    await expect(page.locator(".balance")).not.toContainText("Put in");
    await shot(page, "p0-1", page.locator(".balance"));
  });

  test("P0-1: a join from outside this browser is not interest either, unless we disclosed it", async ({ page, browser, baseURL }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    const earlier = (await openRound()).id - 1;
    await visitor(page, useTestKey, key);
    await seatHouse();
    await addToPool(page, "50.00");
    await finish(page);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("150.00 U");
    await expect(page.getByTestId("position-mixed")).toBeAttached();
    await expect(page.locator(".balance")).not.toContainText("Put in");

    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await visitor(second, useTestKey, key, {
      disclosed: Object.fromEntries([[earlier, "100000000"], [earlier + 1, "50000000"]].map(([id, v]) => [disclosedKey(d.pool, Number(id)), { joins: { [address]: String(v) }, exits: {} }])),
    });
    await show(second);
    await expect(second.getByTestId("position-card")).toContainText("Put in: 150.00 U. Now: 150.00 U");
    await context.close();
  });

  test("my payments: the list and the CSV", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(PAYER.address);
    await page.getByTestId("pay-amount").fill("12.50");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toBeVisible();
    await openHistory(page);
    const list = page.getByTestId("my-payments");
    await expect(list).toContainText("Sent 12.50");
    await expect(list).toContainText("Payer");
    const waiting = page.waitForEvent("download");
    await page.getByTestId("download-csv").click();
    const file = readFileSync(await (await waiting).path(), "utf8");
    expect(file).toContain(`"Payer","${PAYER.address}","12.50","0x`);
    expect(file.trim().split("\r\n")).toHaveLength(2);
    await page.reload();
    await expect(list).toContainText("Sent 12.50");
  });

  test("the wallet in use: its name, whole address and kind, the key warning in full, Disconnect", async ({ page }) => {
    const privateKey = generatePrivateKey();
    const { address } = privateKeyToAccount(privateKey);
    await gas(address);
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address, privateKey, label: "Guest 1" }] }));
    await page.goto("/#/app");
    await page.getByTestId("wallet-guest").click();
    await expect(page).toHaveURL(/#\/add$/);
    await openWallet(page);
    await expect(page.locator("main h1")).toHaveText("Guest 1");
    await expect(page.getByTestId("signer-address")).toHaveText(address);
    await expect(page.locator("main .signer .tag")).toHaveText("shared guest wallet, not private");
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("0.00");
    const note = page.getByTestId("guest-note");
    await expect(note).toHaveText("This guest wallet's key is published on this site: anyone can open and spend it. Never send real funds.");
    for (const [width, height, tallest] of [[1366, 768, 30], [390, 844, 66]] as const) {
      await page.setViewportSize({ width, height });
      expect((await note.boundingBox())!.height, `the warning at ${width}`).toBeLessThan(tallest);
      expect(await note.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
    }
    await page.getByRole("main").or(page.locator("body")).first().getByRole("button", { name: "Disconnect" }).first().click();
    await expect(page.getByTestId("wallet-guest")).toBeVisible();
    await expect(page.getByTestId("signer-address")).toHaveCount(0);
  });

  test("a five-digit balance: nothing of it before it is opened, then both balances and their sum fit a phone", async ({ page }) => {
    const key = generatePrivateKey();
    const account = privateKeyToAccount(key);
    await gas(account.address);
    const wc = createWalletClient({ account, chain: hardhat, transport: http(RPC) });
    const send = async (hash: Promise<`0x${string}`>) => pc.waitForTransactionReceipt({ hash: await hash });
    const all = 12480n * 10n ** 18n;
    await send(wc.writeContract({ address: d.underlying, abi: abis.testDollar, functionName: "faucet", args: [all] }));
    await send(wc.writeContract({ address: d.underlying, abi: abis.erc20, functionName: "approve", args: [d.dollars, all] }));
    await send(wc.writeContract({ address: d.dollars, abi: abis.wrapper, functionName: "wrap", args: [account.address, all] }));
    await page.setViewportSize({ width: 390, height: 844 });
    await visitor(page, useTestKey, key);
    await openWallet(page);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    expect(await page.content()).not.toMatch(/12,?480/);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-total")).toHaveText("12480.00 U");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("12480.00");
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    for (const id of ["bal-total", "bal-private-dollars", "signer-address"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.x + box.width, `${id} inside the phone`).toBeLessThanOrEqual(390);
    }
    // One line each: a figure that wraps is as tall as two.
    expect(await page.getByTestId("bal-total").evaluate((e) => new Set([...e.getClientRects()].map((r) => Math.round(r.top))).size)).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await shot(page, "wallet-five-digits-390");
  });
});

