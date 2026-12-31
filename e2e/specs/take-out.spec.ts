// Leaving the pool, alone and in public.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test, useTestKey } from "../fixtures";
import { emptyRound, giveBalance, onLocalChain, openRound, ownRow, shot, tab, visitor } from "../local";
import { openOutside } from "../pages/outside";
import { openRoundPage } from "../pages/round";
import { openWallet } from "../pages/wallet";

test.describe("take out", () => {
  onLocalChain();

  test("public exit: a lone leaver needs nobody", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await emptyRound();
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");

    // Part of it straight from the pool balance.
    await tab(page, "leave");
    await page.getByTestId("leave-amount").fill("40");
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("leave-public-warning")).toContainText("you took out 40.00 U");
    await page.getByTestId("leave-public-confirm").click();
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await openWallet(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("40.00");
    await expect(page.getByTestId("bal-pool")).toHaveText("60.00 U");

    // The rest from a round that nobody else joins: refused, then taken back.
    await tab(page, "leave");
    await expect(page.getByTestId("leave-public")).toBeVisible();
    await page.getByTestId("leave-amount").fill("");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await openRoundPage(page);
    await expect(ownRow(page)).toContainText("60.00");
    await page.getByTestId("close-round").click();
    const held = page.getByTestId("round-held");
    await expect(held).toContainText("Round held. 1 of 3 members. Closing now would publish your amount.");
    await expect(held).toContainText("alone it is public. Leaving still needs Zama's network and Venus.");
    await shot(page, "round-held", page.getByTestId("round-page"));
    await held.getByTestId("take-back").click();
    await openWallet(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("60.00 U");
    await expect.poll(async () => (await openRound()).members.length).toBe(0);

    // And once more, this time leaving in public from the banner.
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await openRoundPage(page);
    await expect(ownRow(page)).toContainText("60.00");
    await page.getByTestId("close-round").click();
    await held.getByTestId("leave-public").click();
    await expect(held.getByTestId("leave-public-warning")).toContainText("60.00 U");
    await held.getByTestId("leave-public-confirm").click();
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await openWallet(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("100.00");
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await openOutside(page);
    await expect(page.getByTestId("worked-out")).toContainText("left alone, in public, with 100.00");
    // QA2 N2: the block beside it must not call the same amount sealed without saying when it is not.
    await expect(page.getByTestId("outsider-hidden")).toContainText("Each member's amount, unless they leave alone or cash out");
    await expect.poll(async () => (await openRound()).members.length).toBe(0);
  });
});
