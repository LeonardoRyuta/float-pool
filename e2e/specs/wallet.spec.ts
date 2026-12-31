// What a wallet holds: the figures, what they are made of, and the list of what it sent.
import { readFileSync } from "node:fs";
import { disclosedKey } from "@float/core";
import type { Locator, Page } from "@playwright/test";
import { createWalletClient, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, RPC, test, useTestKey } from "../fixtures";
import { addToPool, as, d, DOLLAR, emptyRound, finish, giveBalance, onLocalChain, openHistory, openRound, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";

const opacity = (page: Page, id: string) => page.getByTestId(id).evaluate((e) => {
  let o = 1;
  for (let x: Element | null = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
  return o;
});
const money = async (l: Locator) => parseFloat(await l.innerText());
const show = (page: Page) => page.getByTestId("show-balance").click();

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
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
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
    await page.getByTestId("show-balance").click();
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
    await page.getByTestId("show-balance").click();
    const total = page.getByTestId("bal-total");
    await expect(total).toHaveText("80.00 U");
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer. Worth now: 80.00 U");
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
    expect(await page.locator(".balance").innerText()).toMatch(/50\.00 U|Updating/);
    await expect(total).toHaveText("50.00 U");

    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("bal-waiting")).toContainText(`Not counted here: what you have waiting in round ${(await openRound()).id}.`);
    await finish(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(total).toHaveText("50.00 U");
    await expect(page.getByTestId("bal-waiting")).toHaveCount(0);
    await expect(page.getByTestId("earning")).toHaveCount(0);

    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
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
    const list = page.getByTestId("my-payments");
    await expect(list).toContainText("Sent 12.50");
    await expect(list).toContainText("Payer");
    await openHistory(page);
    const waiting = page.waitForEvent("download");
    await page.getByTestId("download-csv").click();
    const file = readFileSync(await (await waiting).path(), "utf8");
    expect(file).toContain(`"Payer","${PAYER.address}","12.50","0x`);
    expect(file.trim().split("\r\n")).toHaveLength(2);
    await page.reload();
    await expect(list).toContainText("Sent 12.50");
  });
});
