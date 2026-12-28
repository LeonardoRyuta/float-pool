// WP-21: everything a member can do, on the local mock chain (`pnpm local` running, VITE_FLOAT_CHAIN=local). The member
// under test is a fresh key and acts only through the page.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { abis, readRound } from "@float/core";
import { parseEther, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, test, useTestKey } from "../fixtures";
import {
  addToPool, as, d, dev, DOLLAR, emptyRound, finish, giveBalance, HOUSE, noFalseClaims, onLocalChain, openRound, ownRow, panelOf, PAYER, pc, seatHouse, shot, tab, openHistory, visitor,
} from "../local";

async function wholeWay(page: Page) {
  await page.getByTestId("get-test-dollars").waitFor();
  await seatHouse();
  await addToPool(page, "100.00");
  await finish(page);

  await page.getByTestId("show-balance").click();
  await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
  await expect(page.getByTestId("bal-private-dollars")).toHaveText("900.00");
  await expect(page.getByTestId("position-card")).toContainText("Put in: 100.00 U. Now: 100.00 U =");

  await tab(page, "pay");
  await page.getByTestId("pay-to").fill(dev(5).address);
  await page.getByTestId("pay-amount").fill("10");
  await page.getByTestId("pay").click();
  await expect(page.getByTestId("sent-amount")).toContainText("Sent 10.00");
  await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");

  await seatHouse();
  await tab(page, "leave");
  await page.getByTestId("leave-all").click();
  await expect(ownRow(page)).toContainText("Your 90.00 out");
  await finish(page);
  await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
  await expect(page.getByTestId("bal-private-dollars")).toHaveText("990.00");

  await expect(page.getByTestId("bal-public-dollars")).toHaveText("0.00");
  await page.getByTestId("cash-out").click();
  await page.getByTestId("cash-out-amount").fill("50");
  await expect(page.getByTestId("cash-out-warning")).toContainText("50.00 U arrive at your address");
  await page.getByTestId("cash-out-confirm").click();
  await expect(page.getByTestId("cashed-out")).toContainText("50.00 U");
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

  test("own pending: your row is opened, too much is refused before sending", async ({ page }) => {
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await expect(ownRow(page)).toContainText("Your 100.00");
    await expect(page.locator(".round").first().getByTestId("member-row").getByTestId("sealed-amount").filter({ hasText: "sealed" })).toHaveCount(2);
    await finish(page);

    const sent = () => pc.getTransactionCount({ address: me.address });
    const before = await sent();
    // First without having opened the balance: the check decrypts it.
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("150");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toContainText("Cannot pay 150.00: the pool balance is 100.00. Nothing was sent.");
    // Then with it open: the form refuses at once.
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("pay-refused")).toContainText("Your pool balance is 100.00");
    await expect(page.getByTestId("pay")).toBeDisabled();
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("900");
    await expect(page.getByTestId("whole-amount-warning")).toBeVisible();
    await page.getByTestId("add-to-pool-amount").fill("950");
    await expect(page.getByTestId("add-refused")).toContainText("You have 900.00 private dollars");
    expect(await sent()).toBe(before);

    await tab(page, "pay");
    await page.getByTestId("pay-amount").fill("10");
    for (const notAWallet of [d.pool, d.dollars, d.shares, d.vToken, d.underlying, zeroAddress]) {
      await page.getByTestId("pay-to").fill(dev(5).address);
      await expect(page.getByTestId("pay")).toBeEnabled();
      await tab(page, "pay");
      await page.getByTestId("pay-to").fill(notAWallet);
      await expect(page.locator(".actions")).toContainText("That is not a person's wallet");
      await expect(page.getByTestId("pay")).toBeDisabled();
    }
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toContainText("Sent 10.00");
  });

  test("cash out: the warning, both steps, and public dollars arrive", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    const me = await visitor(page, useTestKey, key);
    await page.getByTestId("cash-out").click();
    await page.getByTestId("cash-out-amount").fill("901");
    await expect(page.getByTestId("cash-out-refused")).toContainText("900.00 private dollars");
    await page.getByTestId("cash-out-amount").fill("30");
    await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see 30.00 U arrive at your address.");
    await expect(page.getByTestId("reveal-warning")).toHaveCount(0);
    await page.getByTestId("cash-out-confirm").click();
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
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer: 80.00 U");
    await expect(page.locator(".worked-out .about li").first()).toContainText("nothing yet");
    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(ownRow(page)).toContainText("Your 80.00 out");
    await finish(page);
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("80.00");

    await page.getByTestId("cash-out").click();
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
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("30.00");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("50.00");
    await expect(page.getByTestId("worked-out")).toContainText("paid at least 30.00");
  });

  test("public exit: a lone leaver needs nobody", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await emptyRound();
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");

    // Part of it straight from the pool balance.
    await tab(page, "leave");
    await page.getByTestId("leave-amount").fill("40");
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("leave-public-warning")).toContainText("you took out 40.00 U");
    await page.getByTestId("leave-public-confirm").click();
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("40.00");
    await expect(page.getByTestId("bal-pool")).toHaveText("60.00 U");

    // The rest from a round that nobody else joins: refused, then taken back.
    await expect(page.getByTestId("leave-public")).toBeVisible();
    await page.getByTestId("leave-amount").fill("");
    await page.getByTestId("leave-all").click();
    await expect(ownRow(page)).toContainText("Your 60.00 out");
    await page.getByTestId("close-round").click();
    const held = page.getByTestId("round-held");
    await expect(held).toContainText("Round held. 1 of 3 members. Closing now would publish your amount.");
    await expect(held).toContainText("alone it is public. Leaving still needs Zama's network and Venus.");
    await shot(page, "round-held", page.locator(".round").first());
    await held.getByTestId("take-back").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("60.00 U");
    await expect.poll(async () => (await openRound()).members.length).toBe(0);

    // And once more, this time leaving in public from the banner.
    await page.getByTestId("leave-all").click();
    await expect(ownRow(page)).toContainText("Your 60.00 out");
    await page.getByTestId("close-round").click();
    await held.getByTestId("leave-public").click();
    await expect(held.getByTestId("leave-public-warning")).toContainText("60.00 U");
    await held.getByTestId("leave-public-confirm").click();
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("100.00");
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(page.getByTestId("worked-out")).toContainText("left alone, in public, with 100.00");
    // QA2 N2: the block beside it must not call the same amount sealed without saying when it is not.
    await expect(page.getByTestId("outsider-hidden")).toContainText("Each member's amount, unless they leave alone or cash out");
    await expect.poll(async () => (await openRound()).members.length).toBe(0);
  });

  test("house truth: the page says what we can work out", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await expect(page.getByTestId("house-note")).toHaveText("2 house members (ours) are in this round.");
    await page.getByTestId("get-test-dollars").click();
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("1000");
    await expect(page.getByTestId("add-refused")).toContainText("Joining with all of it would show anyone your amount");
    await expect(page.getByTestId("add-to-pool")).toBeDisabled();
    await page.getByTestId("add-to-pool-amount").fill("250");
    await expect(page.getByTestId("large-amount-warning")).toBeVisible();
    await addToPool(page, "100.00");
    await expect(page.getByTestId("large-amount-warning")).toHaveCount(0);
    await expect(page.getByTestId("added")).toContainText("Your 100.00 is hidden from outsiders. We run the house wallets in this round");
    await expect(page.getByTestId("independent-members")).toHaveText("Members not known to be ours: 1 of 3");
    await expect(page.getByTestId("house-truth")).toContainText("When the round closes, its net becomes public");
    await expect(page.locator(".house > p").first()).toContainText("We can work out your amount.");
    await expect(page.getByTestId("house-truth")).toContainText("We know what our wallets moved, and can subtract it.");
    await expect(page.getByTestId("outsider-bound")).toHaveText("Anyone else will get a range, not the exact figure: your amount is between the net less 240.00 and the net less 80.00.");
    await noFalseClaims(page);
    await shot(page, "house-truth", page.locator(".round").first());
    await finish(page);
    // 200 net; the house put in 80 to 240 together.
    await expect(page.getByTestId("outsider-bound")).toHaveText("An outsider can place your amount between 0.00 and 120.00.");
    await noFalseClaims(page);
  });

  test("slow state: the message and the rescue time after two minutes, and a refresh resumes", async ({ page }) => {
    test.setTimeout(420_000);
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    const closed = await readRound(pc, d, id);
    // Hold the decryption back: every request the page makes about the two net handles goes unanswered.
    let hold = true;
    const nets = [closed.netSupplyHandle!, closed.netRedeemHandle!].map((h) => h.slice(2).toLowerCase());
    await page.route(isRpc, (route) => {
      const body = (route.request().postData() ?? "").toLowerCase();
      return hold && nets.some((h) => body.includes(h)) ? route.abort() : route.continue();
    });
    await page.getByTestId("finish-round").first().click();
    await expect(page.getByTestId("pending-state").filter({ hasText: "Working out the difference" })).toBeVisible();
    await expect(page.getByTestId("slow-state")).toHaveCount(0);
    await expect(page.getByTestId("slow-state")).toBeVisible({ timeout: 200_000 });
    const rescueAt = new Date(closed.deadline! * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    await expect(page.getByTestId("slow-state")).toContainText(`not settled by ${rescueAt}, anyone can press Rescue`);
    expect(Number((await pc.getBlock()).timestamp) - closed.closedAt!).toBeGreaterThanOrEqual(120);
    await shot(page, "slow-state", page.locator(".round").first());

    hold = false;
    await page.reload();
    await page.getByTestId("finish-round").first().click();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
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

  test("found tx: a payment and a settlement this wallet did not send", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 25n * DOLLAR);
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer: 25.00 U");
    await page.locator(".received").getByRole("button").click();
    const card = page.getByTestId("explorer-card");
    await expect(card).toContainText("Payment");
    await expect(card).toContainText("Payer");
    await expect(card.getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await card.getByRole("button", { name: "Close" }).click();
    // The round was closed and settled by the keeper stand-in, not from this page.
    await page.getByRole("button", { name: /Sent to Venus/ }).click();
    await expect(card.getByTestId("explorer-venus-row")).toContainText("Venus: 200.00 U supplied");
    await card.getByRole("button", { name: "Close" }).click();
    // Technical details: Zama's (mock) access control list is asked live.
    const settled = panelOf(page, (await openRound()).id - 1);
    await settled.locator("details.technical summary").click();
    await expect(page.getByTestId("seal-proof")).toContainText(/Join total 0x.*not publicly decryptable, readable only by the pool contract/);
    await expect(page.getByTestId("seal-proof")).toContainText("checked on chain at");
    await expect(settled.getByTestId("totals-note")).toContainText("that member can make that side's total public; it shows their own amount");
    await expect(page.getByTestId("delta-table").locator("tr")).toHaveCount(4);
  });

  test("moved versus seen: only for amounts we disclosed that match the chain", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const id = (await openRound()).id - 1;
    const disclose = (first: string) =>
      page.addInitScript((cast) => sessionStorage.setItem("float.cast", cast), JSON.stringify({
        labels: {},
        disclosed: { [`${d.pool}:${id}`]: { joins: { [HOUSE[0].address]: first, [HOUSE[1].address]: "40000000", [PAYER.address]: "100000000" }, exits: {} } },
      }));
    await disclose("60000000");
    await page.goto("/#/app");
    await expect(page.getByTestId("moved-vs-seen")).toContainText("200 in, 0 out, each person's amount sealed");
    await expect(page.getByTestId("moved-vs-seen").getByTestId("disclosed-label")).toBeVisible();
    await disclose("61000000");
    await page.reload();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await expect(page.getByTestId("moved-vs-seen")).toHaveCount(0);
  });

  test("390 px and capture: the forms fit", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.setViewportSize({ width: 390, height: 844 });
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, "phone");
  });
});
