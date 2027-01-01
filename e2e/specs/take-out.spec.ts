// Leaving the pool, alone and in public.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, isRpc, test, useTestKey } from "../fixtures";
import { emptyRound, giveBalance, onLocalChain, openRound, ownRow, pc, seatHouse, shot, tab, visitor } from "../local";
import { headlineHolds, openBalance, said, screens } from "../pages/cash-out";
import { cornerAfterScrolling } from "../pages/frame";
import { openOutside } from "../pages/outside";
import { leaveAmount, openTakeOut, takeOut } from "../pages/take-out";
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
    await openWallet(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("40.00");
    await expect(page.getByTestId("bal-pool")).toHaveText("60.00 U");

    // The rest from a round that nobody else joins: refused, then taken back.
    await formAgain(page);
    await expect(page.getByTestId("leave-public")).toBeVisible();
    await page.getByTestId("leave-amount").fill("");
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await openRoundPage(page);
    await expect(ownRow(page)).toContainText("60.00");
    await expect(page.getByTestId("member-row").filter({ has: page.getByTestId("own-pending") }).getByTestId("moving")).toHaveText("taking out");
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
    await formAgain(page);
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await openRoundPage(page);
    await expect(ownRow(page)).toContainText("60.00");
    await expect(page.getByTestId("member-row").filter({ has: page.getByTestId("own-pending") }).getByTestId("moving")).toHaveText("taking out");
    await page.getByTestId("close-round").click();
    await held.getByTestId("leave-public").click();
    await expect(held.getByTestId("leave-public-warning")).toContainText("60.00 U");
    await held.getByTestId("leave-public-confirm").click();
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

/** Back to /take-out: its form, in place of what the last press there came to. */
async function formAgain(page: import("@playwright/test").Page) {
  await tab(page, "leave");
  const back = page.getByTestId("back-to-form");
  await expect(back.or(page.getByTestId("leave-all")).first()).toBeVisible();
  if (await back.isVisible()) await back.click();
}

/** A member with 100.00 in the pool, on /take-out with the balance opened. */
async function member(page: import("@playwright/test").Page) {
  const key = generatePrivateKey();
  await giveBalance(privateKeyToAccount(key), 100n);
  await emptyRound();
  await visitor(page, useTestKey, key);
  await openTakeOut(page);
  await openBalance(page);
  await expect(said(page)).toContainText("100.00U");
  return privateKeyToAccount(key).address;
}

test.describe("the page of /take-out", () => {
  onLocalChain();

  test("in a round: what alone would show stands before the press, a double click sends once, and the form comes back empty", async ({ page }) => {
    const me = await member(page);
    await expect(page.getByText("No need to wait for other members or us: alone it is public.")).toBeVisible();
    await expect(takeOut(page)).toHaveText("Take out in a round");
    await headlineHolds(page, "take-out");
    expect(await screens(page)).toBeLessThanOrEqual(1);
    expect(await cornerAfterScrolling(page)).toEqual([]);
    await shot(page, "take-out");
    await seatHouse();
    await leaveAmount(page).fill("40");
    const before = await pc.getTransactionCount({ address: me });
    await takeOut(page).dblclick();
    await expect(said(page)).toHaveText("You are in the round, sealed.", { timeout: 90_000 });
    await expect(page.getByTestId("leaving")).toContainText("Your private dollars arrive once it is settled.");
    await expect(page.getByTestId("tx-line")).toContainText(/block \d/);
    expect(await pc.getTransactionCount({ address: me })).toBe(before + 1);
    expect(await page.locator("[data-money]").count()).toBeLessThanOrEqual(3);
    await headlineHolds(page, "take-out-in-round");
    await shot(page, "take-out-in-round");
    await page.getByTestId("back-to-form").click();
    await expect(leaveAmount(page)).toHaveValue("");
  });

  test("no receipt before a reload: it is waiting, not a fresh form, and a late success says so", async ({ page }) => {
    const me = await member(page);
    await seatHouse();
    await page.route(isRpc, async (route) => {
      if (route.request().postDataJSON()?.method !== "eth_getTransactionReceipt") return route.continue();
      try {
        const answer = await (await route.fetch()).json();
        await route.fulfill({ json: { ...answer, result: null } });
      } catch { /* closed */ }
    });
    const before = await pc.getTransactionCount({ address: me });
    await page.getByTestId("leave-everything").click();
    await takeOut(page).click();
    await expect.poll(() => pc.getTransactionCount({ address: me })).toBe(before + 1);
    await expect(page.getByTestId("since-sent")).toBeVisible();
    await page.reload();
    await expect(said(page)).toHaveText("A request to leave was not seen in a block so far.");
    await expect(takeOut(page)).toHaveCount(0);
    await shot(page, "take-out-waiting");
    await page.unrouteAll();
    await expect(said(page)).toHaveText("Your request to leave is in a block", { timeout: 90_000 });
    await expect(page.getByText(/Its amount was not read\./)).toBeVisible();
    await page.getByTestId("back-to-form").click();
    await expect(leaveAmount(page)).toHaveValue("");
  });

  test("alone, in public: the warning before the press, three transactions, and what anyone can read", async ({ page }) => {
    const me = await member(page);
    await leaveAmount(page).fill("40");
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("leave-public-warning")).toContainText("Anyone will be able to read that you took out 40.00 U.");
    await shot(page, "take-out-public-warning");
    const before = await pc.getTransactionCount({ address: me });
    await page.getByTestId("leave-public-confirm").dblclick();
    await expect(said(page)).toHaveText("You left in public.", { timeout: 90_000 });
    await expect(page.getByTestId("left-in-public").locator('[data-money="public"]')).toHaveText(/^(39\.99|40\.00)$/);
    expect(await pc.getTransactionCount({ address: me })).toBe(before + 3);
    await headlineHolds(page, "take-out-left-in-public");
    await shot(page, "take-out-left-in-public");
  });

  test("Enter in the field leaves nothing, held or twice", async ({ page }) => {
    const me = await member(page);
    await seatHouse();
    await leaveAmount(page).fill("40");
    await expect(takeOut(page)).toBeEnabled();
    const before = await pc.getTransactionCount({ address: me });
    await leaveAmount(page).focus();
    await page.keyboard.down("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await leaveAmount(page).press("Enter");
    await leaveAmount(page).press("Enter");
    await page.waitForTimeout(2_000);
    expect(await pc.getTransactionCount({ address: me })).toBe(before);
    await expect(leaveAmount(page)).toHaveValue("40");
  });
});
