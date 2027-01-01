// The whole way of a member through the page, on the local mock chain (`pnpm local` running, VITE_FLOAT_CHAIN=local). The
// member under test is a fresh key and acts only through the page. What one page does is in the file of that page.
import type { Locator, Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, installInjectedWallet, test } from "../fixtures";
import { addToPool, dev, finish, gas, onLocalChain, ownRow, PAYER, seatHouse, shot, tab, visitor } from "../local";
import { go } from "../pages/entry";
import { openRoundPage } from "../pages/round";
import { openPosition, openWallet } from "../pages/wallet";

async function wholeWay(page: Page) {
  await page.getByTestId("get-test-dollars").waitFor();
  await seatHouse();
  await addToPool(page, "100.00");
  await finish(page);

  await openWallet(page);
  await page.getByTestId("show-balance").click();
  await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
  await expect(page.getByTestId("bal-private-dollars")).toHaveText("900.00");
  await openPosition(page);
  await expect(page.getByTestId("position-card")).toContainText("Put in: 100.00 U. Now: 100.00 U =");

  await tab(page, "pay");
  await page.getByTestId("pay-to").fill(dev(5).address);
  await page.getByTestId("pay-amount").fill("10");
  await page.getByTestId("pay").click();
  await expect(page.getByTestId("sent-amount")).toContainText(/^You paid .+ 10\.00U$/);
  await openWallet(page);
  await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");

  await seatHouse();
  await tab(page, "leave");
  await page.getByTestId("leave-everything").click();
  await page.getByTestId("leave-all").click();
  await expect(page.getByTestId("leaving")).toBeVisible();
  await openRoundPage(page);
  await expect(ownRow(page)).toContainText("90.00");
  await finish(page);
  await openWallet(page);
  await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
  await expect(page.getByTestId("bal-private-dollars")).toHaveText("990.00");

  await expect(page.getByTestId("bal-public-dollars")).toHaveText("0.00");
  await go(page, "#/cash-out");
  await page.getByTestId("cash-out-amount").fill("50");
  await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
  await expect(page.getByTestId("cash-out-amount")).toHaveValue("50");
  await page.getByTestId("cash-out-confirm").click();
  await expect(page.getByTestId("cashed-out")).toContainText("50.00 U");
  await openWallet(page);
  await expect(page.getByTestId("bal-public-dollars")).toHaveText("50.00");
}

test.describe("actions", () => {
  onLocalChain();

  test("a fresh key goes the whole way with two house wallets and nobody else", async ({ page }) => {
    await visitor(page);
    await wholeWay(page);
    await shot(page, "whole-way");
  });

  test("the whole way through an injected wallet", async ({ page }) => {
    await visitor(page, async (p, key) => void (await installInjectedWallet(p, key)));
    await wholeWay(page);
  });

  test("the page says how often a member's own wallet will ask, and the wallet asks that often", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await gas(address);
    await seatHouse();
    const asked = await installInjectedWallet(page, key);
    await page.goto("/#/app");
    const total = () => asked.transactions + asked.signatures;
    const forms = page.locator("main");
    /** Reads the promise that is on screen, acts, and compares. */
    const kept = async (where: Locator, says: string, count: number, act: () => Promise<void>) => {
      await expect(where.getByTestId("asks").filter({ visible: true })).toHaveText(says);
      const before = total();
      await act();
      expect(total() - before, says).toBe(count);
    };
    await kept(forms, "Your wallet will ask once: 1 transaction.", 1, async () => {
      await page.getByTestId("get-test-dollars").click();
      await expect(page.getByTestId("add-to-pool-amount")).toBeVisible();
    });
    await page.getByTestId("add-to-pool-amount").fill("100");
    await kept(forms, "Your wallet will ask 4 times: 3 transactions, 1 signature (free) to open your own amounts.", 4, async () => {
      await shot(page, "asks");
      await page.getByTestId("add-to-pool").click();
      await expect(page.getByTestId("added")).toBeVisible();
    });
    await openRoundPage(page);
    // "Take it back" has a promise of its own below: this one stands first, under the button that closes.
    await expect(page.getByTestId("round-page").getByTestId("asks").first()).toHaveText("Your wallet will ask up to 5 times: 5 transactions.");
    const asks = total();
    await finish(page);
    expect(total() - asks, "closing, settling and paying out").toBe(5);
    // The one signature covers both balances and the amounts in the rounds: nothing is asked for here, and nothing announced.
    await expect(page.getByTestId("next-balance")).toBeVisible();
    await expect(page.getByTestId("asks").filter({ visible: true })).toHaveCount(0); // and the page of the round has no form to say its own
    const before = total();
    await page.getByTestId("next-balance").click();
    await expect(page).toHaveURL(/#\/wallet$/);
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(total() - before).toBe(0);
    await tab(page, "pay");
    await page.getByText("What your wallet will ask").click();
    await page.getByTestId("pay-to").fill(PAYER.address);
    await page.getByTestId("pay-amount").fill("10");
    await kept(forms, "Your wallet will ask once: 1 transaction.", 1, async () => {
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("sent-amount")).toBeVisible();
    });
    const paid = total();
    await openWallet(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");
    expect(total(), "nothing is asked for to see it").toBe(paid);
    await go(page, "#/cash-out");
    await page.getByTestId("cash-out-amount").fill("50");
    await page.getByText("More about cashing out").click(); // where /cash-out says it
    await kept(forms, "Your wallet will ask 2 times: 2 transactions.", 2, async () => {
      await page.getByTestId("cash-out-confirm").click();
      await expect(page.getByTestId("cashed-out")).toBeVisible();
    });
  });
});
