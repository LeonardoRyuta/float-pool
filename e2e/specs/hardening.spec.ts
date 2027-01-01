// What the app does when something around it fails: a plain sentence naming what failed and what to do, never a blank page.
// Local mock chain. The mock has no relayer, so "Zama does not answer" is played by leaving the page's requests about a
// decryption unanswered; on the testnet the same messages come from the relayer's silence.
import type { Page } from "@playwright/test";
import { abis, getDeployment, readRound, type Address } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installInjectedWallet, isRpc, useTestKey } from "../fixtures";
import { addToPool, as, d, dev, finish, gas, giveBalance, HOUSE, joinAs, noFalseClaims, onLocalChain, openRound, panelOf, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { openAdd } from "../pages/add";
import { go, signedIn } from "../pages/entry";
import { openRoundDetails, openRoundPage } from "../pages/round";
import { openHistory, openWallet } from "../pages/wallet";
import { expect, test } from "../fixtures";

const origin = isRpc;
const nonce = (address: Address) => pc.getTransactionCount({ address });
/** The page shows something, and nothing it threw went unhandled. */
async function alive(page: Page) {
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator("main")).toContainText(/\w+/);
}
/** Leaves the page's requests that mention any of these values unanswered until the returned function is called. */
async function silence(page: Page, about: string[]) {
  let on = true;
  const words = about.map((h) => h.replace(/^0x/, "").toLowerCase());
  await page.route(origin, (route) => {
    const body = (route.request().postData() ?? "").toLowerCase();
    return on && words.some((w) => body.includes(w)) ? route.abort() : route.continue();
  });
  return () => void (on = false);
}

const show = async (page: Page) => (await openWallet(page), await page.getByTestId("show-balance").click());
test.describe("hardening", () => {
  onLocalChain();

  test("no answer to a balance: the page says so, and trying again works", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    const handle = (await pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [privateKeyToAccount(key).address] })) as string;
    const answer = await silence(page, [handle]);
    await show(page);
    await expect(page.locator(".balance").getByRole("alert")).toContainText("Zama's network did not open your balance.", { timeout: 120_000 });
    await alive(page);
    answer();
    await page.locator(".balance").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U", { timeout: 60_000 });
  });

  test("wrong network: said by name, with a way on, and nothing can be sent", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await gas(address);
    await installInjectedWallet(page, key, "0x1");
    await page.goto("/#/app");
    await expect(page.getByRole("alert")).toContainText("Your wallet is on another network (chain 1).");
    await expect(page.getByTestId("add-to-pool")).toHaveCount(0);
    await expect(page.getByTestId("get-test-dollars")).toHaveCount(0);
    expect(await nonce(address)).toBe(0);
    await page.evaluate(() => ((window as any).floatSwitch = "accept"));
    await page.getByTestId("switch-network").click();
    await expect(page.getByTestId("signer-address")).toHaveText(address);
    await expect(page.getByTestId("get-test-dollars")).toBeVisible();
  });

  test("no test BNB: said before and after the click", async ({ page }) => {
    const me = await visitor(page);
    await pc.request({ method: "hardhat_setBalance", params: [me.address, "0x0"] } as never);
    await expect(page.getByTestId("no-gas-note")).toContainText("no test BNB for gas");
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("action-error")).toContainText("does not have enough test BNB for the fee. This step was not sent.");
    expect(await nonce(me.address)).toBe(0);
    await gas(me.address);
    await expect(page.getByTestId("no-gas-note")).toHaveCount(0);
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("1000.00");
  });

  test("a slow key network: the first add to the pool from an own wallet goes through at once", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "slow:8"));
    const me = await visitor(page, async (p, key) => void (await installInjectedWallet(p, key)));
    await seatHouse();
    await page.getByTestId("get-test-dollars").click();
    await page.getByTestId("add-to-pool-amount").fill("100");
    await page.getByTestId("add-to-pool").click();
    await expect(page.locator(".progress")).toContainText("not ready with it yet, asking again");
    await expect(page.getByTestId("added")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("action-error")).toHaveCount(0);
    expect(await nonce(me.address)).toBe(4); // dollars, approve, make private, join: nothing twice
    await openRoundDetails(page, (await openRound()).id);
    await expect(page.getByTestId("own-pending")).toContainText("Your 100.00 in");
    await finish(page);
  });

  test("a declined signature is not asked for again until the member presses the button", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    const asked = await installInjectedWallet(page, key);
    asked.declines = true;
    await page.goto("/#/app");
    await signedIn(page, privateKeyToAccount(key).address);
    await show(page);
    await expect(page.locator(".balance").getByRole("alert")).toContainText("You declined the signature that opens your own amounts.");
    const once = asked.signatures;
    await page.waitForTimeout(10_000);
    expect(asked.signatures).toBe(once);
    expect(once).toBe(1); // one for everything this wallet can open
    asked.declines = false;
    await page.locator(".balance").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
  });

  test("a fast computer clock is named, not the relayer's message", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "clock"));
    await visitor(page, useTestKey, key);
    await show(page);
    const alert = page.locator(".balance").getByRole("alert");
    await expect(alert).toContainText("Your computer's clock is fast, so Zama's network refuses to open your amounts. Set the clock to automatic time, then try again.");
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toContainText("Your computer's clock is fast");
    await expect(page.getByTestId("action-error")).toContainText("Nothing was sent.");
    await expect(page.locator("body")).not.toContainText("requestValidity");
  });

  test("zero balance: nothing to pay, leave or cash out with, and the page offers the first step", async ({ page }) => {
    const me = await visitor(page);
    await expect(page.getByTestId("get-test-dollars")).toBeVisible();
    // Nor on the pages of those tasks.
    for (const [path, id] of [["pay", "pay"], ["take-out", "leave-all"], ["cash-out", "cash-out-confirm"], ["wallet", "show-balance"]] as const) {
      await go(page, `#/${path}`);
      await expect(page.getByTestId("viewer")).toBeVisible();
      await expect(page.getByTestId(id), path).toHaveCount(0);
    }
    // A pool balance that has gone to zero: the forms stay, and refuse in words.
    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await finish(page);
    await openWallet(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    const before = await nonce(me.address);
    await tab(page, "leave");
    await page.getByTestId("back-to-form").click(); // from what the last leaving came to
    await expect(page.getByTestId("leave-all")).toBeDisabled();
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("1");
    await expect(page.getByTestId("pay-refused")).toContainText("Your pool balance is 0.00. Nothing was sent.");
    await expect(page.getByTestId("pay")).toBeDisabled();
    expect(await nonce(me.address)).toBe(before);
  });

  test("refresh while a round is being finished: it goes on from where the chain is", async ({ page }) => {
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    // Nothing is answered about the two net handles, which exist only once the round is closed: any request that reads
    // the access control or a decryption for them fails, so the page stops between closing and settling.
    await openRoundPage(page, id);
    let on = true;
    let nets: string[] = [];
    await page.route(origin, async (route) => {
      const body = (route.request().postData() ?? "").toLowerCase();
      if (on && !nets.length) {
        const r = await readRound(pc, d, id);
        if (r.state === "closed") nets = [r.netSupplyHandle!, r.netRedeemHandle!].map((h) => h.slice(2).toLowerCase());
      }
      return on && nets.some((h) => body.includes(h)) ? route.abort() : route.continue();
    });
    await page.getByTestId("close-round").click();
    await expect(page.getByTestId("pending-state").filter({ hasText: "Working out the difference" })).toBeVisible();
    expect((await readRound(pc, d, id)).state).toBe("closed");
    const sent = await nonce(me.address);
    await page.reload();
    on = false;
    const button = page.getByTestId("finish-round");
    await expect(button).toHaveText("Finish this round");
    await button.click();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await expect(button).toHaveCount(0);
    // The button is also away for the moment between "settled" and the answer who is still unpaid: the claims come after that.
    await expect.poll(() => nonce(me.address), { message: "settle and three claims" }).toBe(sent + 4);
    expect((await openRound()).id).toBe(id + 1);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(await nonce(me.address), "no second close, and nothing after the claims").toBe(sent + 4);
  });

  test("double click on Pay sends one transaction", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    const before = await nonce(address);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").dblclick();
    await expect(page.getByTestId("sent-amount")).toContainText(/^You paid .+ 10\.00U$/);
    await page.waitForTimeout(2_000);
    expect(await nonce(address)).toBe(before + 1);
    await openHistory(page);
    await expect(page.getByTestId("my-payments").locator("li")).toHaveCount(1);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");
  });

  test("the RPC goes away and comes back: no blank page, a plain message, no lost money", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    const before = await nonce(address);
    await page.route(origin, (route) => route.abort());
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toBeVisible({ timeout: 90_000 });
    await alive(page);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    expect(await nonce(address)).toBe(before);
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toContainText(/^You paid .+ 10\.00U$/);
    await expect(page.getByTestId("action-error")).toHaveCount(0);
  });

  test("the RPC goes away: the message names what failed and what to do", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    const before = await nonce(address);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await expect(page.getByTestId("chain-down")).toHaveCount(0);
    await page.route(origin, (route) => route.abort());
    await page.getByTestId("pay").click();
    const error = page.getByTestId("action-error");
    await expect(error).toBeVisible({ timeout: 90_000 });
    await expect(error).toHaveText("This page lost its connection to the local mock chain. Nothing was sent and your money has not moved. Try again in a moment.");
    const down = page.getByTestId("chain-down");
    await expect(down).toContainText("This page cannot reach the local mock chain");
    await expect(down).toContainText("Your money is not affected");
    await expect(page.locator("body")).not.toContainText("HTTP request failed");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.getByTestId("chain-retry").click();
    await expect(down).toHaveCount(0);
    expect(await nonce(address)).toBe(before);
  });

  test("the RPC goes away after a payment was handed over: the page does not say nothing was sent", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.clock.install();
    await visitor(page, useTestKey, key);
    const before = await nonce(address);
    let gone = false;
    await page.route(origin, (route) => {
      if (gone) return route.abort();
      gone = (route.request().postData() ?? "").includes("eth_sendRawTransaction");
      return route.continue();
    });
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("chain-down")).toBeVisible();
    await page.clock.fastForward(181_000); // the page waits three minutes for a confirmation
    const error = page.getByTestId("action-error");
    await expect(error).toBeVisible();
    await expect(error).toContainText("No confirmation of the last step came from the local mock chain. The last step may have gone through all the same. Check your balance");
    await expect(error).not.toContainText("Nothing was sent");
    expect(await nonce(address), "it did go through").toBe(before + 1);
  });

  test("rescue button: past the deadline anyone can press it, and every member gets the exact amount back", async ({ page }) => {
    // The main pool's one hour, with the mock chain's clock moved forward.
    const me = await visitor(page);
    await seatHouse();
    const held = async (who: typeof PAYER) => (await (await as(who)).balances()).privateDollarUnits;
    const house = await Promise.all(HOUSE.map(held));
    await addToPool(page, "12.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    await openRoundDetails(page, id);
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await openAdd(page);
    const now = page.locator('.rail [aria-current="step"]');
    await expect(now).toContainText("Finish the round");
    await expect(page.getByTestId("nothing-to-finish")).toHaveCount(0);
    await openRoundPage(page, id);
    await expect(page.getByTestId("rescue-round"), "not before the deadline").toHaveCount(0);
    await pc.request({ method: "evm_increaseTime", params: [3_700] } as never);
    await pc.request({ method: "evm_mine", params: [] } as never);
    await expect(page.getByTestId("rescue-round")).toHaveText("Rescue this round");
    await page.getByTestId("rescue-round").click();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    await openHistory(page);
    await show(page);
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    expect(await Promise.all(HOUSE.map(held)), "the house wallets have their 60 and 40 back").toEqual([house[0]! + 60_000_000n, house[1]! + 40_000_000n]);
    expect((await readRound(pc, d, id)).rescued).toBe(true);
    await expect(page.getByTestId("activity-row").filter({ hasText: "Rescued" })).toHaveCount(3);
    expect(me.address).toBeTruthy();
    // The three steps: nothing to finish in that round, also after a reload and with the next round ready for one more.
    const backAtJoining = async () => {
      await openAdd(page);
      await expect(page.getByTestId("nothing-to-finish")).toHaveText(`Round ${id} was rescued: nothing is left to finish in it.`);
      await expect(now).toContainText("Join a round");
    };
    await backAtJoining();
    await noFalseClaims(page);
    await shot(page, "w7b-rescued-1440");
    await seatHouse();
    await page.reload();
    await backAtJoining();
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, "w7b-rescued-390");
    await addToPool(page, "13.00");
    await expect(now).toContainText("Finish the round");
    await expect(page.getByTestId("nothing-to-finish")).toHaveCount(0);
    await (await as(PAYER)).finishRound(); // later specs count on an open round without members
  });

  test("rescue button: on the short-delay demo pool, which the page names as such", async ({ page }) => {
    const demo = getDeployment("rescue-demo", 31337);
    const me = await visitor(page);
    await page.goto("/#/limits");
    await page.getByTestId("rescue-demo-link").click();
    const note = page.getByTestId("rescue-demo-note");
    await expect(note).toContainText("The short-delay demo deployment");
    await expect(note).toContainText("a rescue deadline of two minutes instead of one hour");
    await expect(page.getByTestId("rescue-demo-badge")).toBeVisible();
    await go(page, "#/limits"); // the hash alone: ?pool stays
    await expect(page.getByTestId("if-fails")).toContainText("After two minutes anyone can rescue the round");
    await page.goBack();
    const id = Number(await pc.readContract({ address: demo.pool, abi: abis.pool, functionName: "currentRound" }));
    await joinAs(dev(5), 60n, demo);
    await joinAs(dev(6), 40n, demo);
    const held = async (who: typeof PAYER) => (await (await as(who, demo)).balances()).privateDollarUnits;
    const others = [dev(5), dev(6)];
    const before = await Promise.all(others.map(held));
    await addToPool(page, "12.00");
    await (await as(PAYER, demo)).close();
    await go(page, `#/round/${id}`); // the hash alone: ?pool stays
    const round = page.getByTestId("round-page");
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await expect(round.getByTestId("rescue-round"), "not before the deadline").toHaveCount(0);
    await pc.request({ method: "evm_increaseTime", params: [125] } as never);
    await pc.request({ method: "evm_mine", params: [] } as never);
    await expect(round.getByTestId("rescue-round")).toHaveText("Rescue this round");
    await round.getByTestId("rescue-round").click();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    const after = await readRound(pc, demo, id);
    expect(after.rescued).toBe(true);
    expect(after.deadline! - after.closedAt!).toBe(120);
    await show(page);
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    expect(await Promise.all(others.map(held)), "the other two have their 60 and 40 back").toEqual([before[0]! + 60_000_000n, before[1]! + 40_000_000n]);
    // The main pool is another pool: nothing of this one shows there.
    await note.getByRole("link", { name: "Go to the main pool" }).click();
    await openAdd(page);
    await expect(page.getByTestId("signer-address")).toHaveText(me.address);
    await expect(note).toHaveCount(0);
    await expect(page.getByTestId("rescue-demo-badge")).toHaveCount(0);
    await expect(page.getByTestId("get-test-dollars").or(page.getByTestId("add-to-pool")).first()).toBeVisible();
    await noFalseClaims(page);
  });
});
