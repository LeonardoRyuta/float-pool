// What the page says after a transaction is what the chain moved, never what was typed. A private transfer above the balance
// succeeds and moves zero: two visitors on one guest wallet meet that when the other one's transaction lands in between.
import { expect, isRpc, test, useTestKey } from "../fixtures";
import {
  addToPool, advance, as, d, dev, DOLLAR, emptyRound, giveBalance, joinAs, onLocalChain, openHistory, openRound, panelOf, pc, seatHouse, shot, tab, visitor,
} from "../local";
import { openAdd } from "../pages/add";
import { go } from "../pages/entry";
import { openRoundDetails } from "../pages/round";
import { openBalance } from "../pages/cash-out";
import { openWallet } from "../pages/wallet";
import type { Page } from "@playwright/test";
import { getAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

/** Lets somebody else use the same wallet after the page has looked at its balance and before its next transaction is signed. */
async function justBefore(page: Page, rival: () => Promise<unknown>) {
  let done: Promise<unknown> | undefined;
  await page.route(isRpc, async (route) => {
    if (route.request().postDataJSON()?.method === "eth_getTransactionCount") await (done ??= rival());
    await route.continue();
  });
}
const record = (page: Page, me: string, change?: string) =>
  page.evaluate(([key, json]) => {
    const old = JSON.parse(localStorage.getItem(key!) ?? "{}");
    if (json) localStorage.setItem(key!, JSON.stringify({ ...old, ...JSON.parse(json) }));
    return old;
  }, [`float.member.31337.${d.pool}.${me}`.toLowerCase(), change] as const);

test.describe("confirmed amounts", () => {
  onLocalChain();

  test("two sessions on one wallet: the payment that moves nothing is not shown as sent", async ({ page }) => {
    const key = generatePrivateKey();
    const account = privateKeyToAccount(key);
    await giveBalance(account, 100n);
    const me = await visitor(page, useTestKey, key);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("80");
    await justBefore(page, async () => (await as(account)).pay(dev(6).address, 90n * DOLLAR));
    await page.getByTestId("pay").click();
    await expect(page.locator("main")).toContainText("Nothing moved."); // the page's headline, then why
    await expect(page.getByTestId("action-error")).toContainText("The transaction went through, but it moved zero. This happens when the wallet holds less than the amount.");
    await expect(page.getByTestId("sent-amount")).toHaveCount(0);
    await expect(page.getByTestId("tx-line")).toContainText(/Transaction 0x\w{4}…\w{4} block [\d,]+/);
    await expect(page.locator("main")).not.toContainText(/Sent 80|Paid 80|80\.00 U to|You paid .*80\.00/);
    await openHistory(page);
    await expect(page.getByTestId("activity-row").first()).toContainText("Payment that moved nothing");
    await shot(page, "nothing-moved");
    const sent = (await record(page, me.address)).payments[0];
    expect(await (await as(account)).transferAmount(sent.hash)).toBe(0n);

    // And one that does move: the figure is the chain's. A payment whose amount was never read back says so, and can be checked.
    await page.unrouteAll({ behavior: "wait" });
    await tab(page, "pay");
    await page.getByTestId("back-to-form").click(); // the page still says how the last one ended
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("7");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toHaveText(/^You paid .+ 7\.00U$/);
    const { payments } = await record(page, me.address);
    await record(page, me.address, JSON.stringify({ payments: payments.map(({ moved: _, ...p }: { moved?: string }) => p) }));
    await page.reload();
    await openHistory(page);
    const check = page.getByTestId("check-payment").first();
    await check.click();
    await expect(page.getByText("Sent 7.00", { exact: true })).toBeVisible();
    await expect(page.getByTestId("check-payment")).toHaveCount(1);
  });

  test("a join and a cash-out that move nothing say so", async ({ page }) => {
    const key = generatePrivateKey();
    const account = privateKeyToAccount(key);
    await giveBalance(account, 100n); // 900 private dollars are left
    await seatHouse();
    await visitor(page, useTestKey, key);
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("300");
    await justBefore(page, async () => (await as(account)).cashOutRequest(700n * DOLLAR));
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("action-error")).toContainText("Nothing moved.");
    await expect(page.getByTestId("action-error")).toContainText(/Your seat in round \d+ is empty/);
    await expect(page.getByTestId("added")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("Your 300.00");

    await page.unrouteAll({ behavior: "wait" });
    await go(page, "#/cash-out");
    await page.getByTestId("show-balance").click(); // the page checks a cash-out against your own balance
    await page.getByTestId("cash-out-amount").fill("150");
    await justBefore(page, async () => (await as(account)).cashOutRequest(100n * DOLLAR));
    await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
    await expect(page.getByTestId("cash-out-amount")).toHaveValue("150");
    await page.getByTestId("cash-out-confirm").click();
    await expect(page.locator("main h1")).toHaveText("Nothing moved."); // the headline of /cash-out says it
    await expect(page.getByTestId("action-error")).toContainText("The transaction went through, but it moved zero.");
    await expect(page.getByTestId("cashed-out")).toHaveCount(0);
    await expect(page.getByTestId("unfinished")).toHaveCount(0);
    await emptyRound();
  });

  test("a cash-out whose page was closed right after sending is picked up, and no second one starts before", async ({ page }) => {
    const key = generatePrivateKey();
    const account = privateKeyToAccount(key);
    await giveBalance(account, 100n);
    const me = await visitor(page, useTestKey, key);
    const { sent } = await (await as(account)).cashOutRequest(30n * DOLLAR);
    await record(page, me.address, JSON.stringify({ unfinished: { kind: "cashOut", tx: sent.hash, dollarUnits: String(30n * DOLLAR) } }));
    await go(page, "#/cash-out");
    await page.reload();
    await expect(page.getByTestId("unfinished")).toContainText("Your cash-out may not be finished: you asked for 30.00 U.");
    // No second one: the page of an unfinished cash-out has no form at all.
    await expect(page.getByTestId("cash-out-amount")).toHaveCount(0);
    await expect(page.getByTestId("cash-out-confirm")).toHaveCount(0);
    await page.getByTestId("finish-exit").click();
    await expect(page.getByTestId("unfinished")).toHaveCount(0);
    const back = page.getByTestId("back-to-form");
    await back.click();
    await openBalance(page);
    await page.getByTestId("cash-out-amount").fill("20");
    await expect(page.getByTestId("cash-out-confirm")).toBeEnabled();
    await openWallet(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("30.00");
  });

  test("a round that was never settled stays on the page after newer ones, until it is rescued", async ({ page }) => {
    await emptyRound();
    await seatHouse();
    await visitor(page);
    await addToPool(page, "12.00");
    const { id } = await openRound();
    await (await as(dev(7))).close(); // and nobody settles it: Venus refuses, say
    for (let n = 0; n < 2; n++) {
      for (const i of [7, 8, 9]) await joinAs(dev(i), 10n);
      const other = await as(dev(7));
      const now = (await openRound()).id;
      await other.close();
      await other.settle(now, await other.decryptNet(now));
      for (const i of [7, 8, 9]) await other.claim(now, dev(i).address);
    }
    expect((await openRound()).id).toBe(id + 3);
    await openRoundDetails(page, id);
    await page.reload();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("closed");
    await advance(3_700);
    // Every other page says that it waits for a press, and leads to it.
    await openAdd(page);
    await expect(page.getByTestId("round-reminder")).toContainText(`${id}`, { timeout: 60_000 });
    await page.getByTestId("round-reminder").getByRole("link", { name: "See the round" }).click();
    await expect(page).toHaveURL(new RegExp(`#/round/${id}$`));
    await expect(page.getByTestId("rescue-round")).toHaveText("Rescue this round");
    await shot(page, "stuck-round");
    await page.getByTestId("rescue-round").click();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("rescued", { timeout: 60_000 });
    // Nothing of it is left to press, and no page asks for it any more.
    await go(page, "#/round");
    await expect(page.getByTestId("round-id")).not.toHaveText(`Round ${id}`);
    await expect(page.locator(`[data-testid="other-round"]`, { hasText: `Round ${id},` })).toHaveCount(0);
    await openAdd(page);
    await expect(page.getByTestId("round-reminder")).toHaveCount(0);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
  });

  test("a throwaway wallet comes back after another way in was used", async ({ page }) => {
    await page.goto("/#/app");
    await page.getByTestId("wallet-throwaway").click();
    const address = await page.getByTestId("signer-address").textContent();
    expect(getAddress(address!)).toBe(address);
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByTestId("wallet-throwaway")).toHaveText("Back to my throwaway wallet");
    await page.getByTestId("wallet-throwaway").click();
    await expect(page.getByTestId("signer-address")).toHaveText(address!);
  });
});
