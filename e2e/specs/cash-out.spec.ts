// Cashing out: what is said before the press, and what arrives.
import { abis } from "@float/core";
import { parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test, useTestKey } from "../fixtures";
import { as, d, DOLLAR, finish, giveBalance, onLocalChain, openHistory, ownRow, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { go } from "../pages/entry";
import { openRoundPage } from "../pages/round";
import { openWallet } from "../pages/wallet";
import { lookOutside, openOutside } from "../pages/outside";

test.describe("cash out", () => {
  onLocalChain();

  test("cash out: the warning, both steps, and public dollars arrive", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    const me = await visitor(page, useTestKey, key);
    await go(page, "#/cash-out");
    await page.getByTestId("show-balance").click(); // the page checks a cash-out against your own balance
    await page.getByTestId("cash-out-amount").fill("901");
    await expect(page.getByTestId("cash-out-refused")).toContainText("900.00 private dollars");
    await page.getByTestId("cash-out-amount").fill("30");
    await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see 30.00 U arrive at your address.");
    await expect(page.getByTestId("reveal-warning")).toHaveCount(0);
    await page.getByTestId("cash-out-confirm").click();
    await expect(page.getByTestId("cashed-out")).toBeVisible();
    await openHistory(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("30.00");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("870.00");
    await expect(page.getByTestId("activity-row").filter({ hasText: /Asked to cash out|Cashed out/ })).toHaveCount(2);
    const out = (await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicOut", args: [me.address] })) as bigint;
    expect(out).toBe(parseEther("30"));
  });

  test("reveal guard: Ben is stopped from giving his pay away", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 80n * DOLLAR);
    const ben = await visitor(page, useTestKey, key);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer. Worth now: 80.00 U");
    await lookOutside(page, () => expect(page.locator(".worked-out .about li").first()).toContainText("nothing yet"));
    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await openRoundPage(page);
    await expect(ownRow(page)).toContainText("80.00");
    await finish(page);
    await openWallet(page);
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("80.00");

    await go(page, "#/cash-out");
    await page.getByTestId("cash-out-amount").fill("80");
    await expect(page.getByTestId("reveal-warning")).toContainText("everything here was paid to you");
    await shot(page, "reveal-warning", page.locator(".actions"));
    const before = await pc.getTransactionCount({ address: ben.address });
    await page.getByTestId("cash-out-confirm").click(); // the first click only arms it
    await expect(page.getByTestId("cash-out-confirm")).toHaveText("Yes, show it and cash out");
    expect(await pc.getTransactionCount({ address: ben.address })).toBe(before);

    await page.getByTestId("cash-out-amount").fill("30");
    await expect(page.getByTestId("cash-out-warning")).toContainText("30.00 U");
    await expect(page.getByTestId("reveal-warning")).toHaveCount(0);
    await page.getByTestId("cash-out-confirm").click();
    await expect(page.getByTestId("cashed-out")).toBeVisible();
    await openWallet(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("30.00");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("50.00");
    await openOutside(page);
    await expect(page.getByTestId("worked-out")).toContainText("paid at least 30.00");
  });
});
