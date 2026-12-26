// What the app does when something around it fails: a plain sentence naming what failed and what to do, never a blank page.
// Local mock chain. The mock has no relayer, so "Zama does not answer" is played by leaving the page's requests about a
// decryption unanswered; on the testnet the same messages come from the relayer's silence.
import type { Page } from "@playwright/test";
import { abis, readRound, type Address } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installInjectedWallet, RPC, useTestKey } from "../fixtures";
import { addToPool, as, d, dev, finish, gas, giveBalance, HOUSE, noFalseClaims, onLocalChain, openRound, panelOf, PAYER, pc, seatHouse, visitor } from "../local";
import { expect, test } from "../fixtures";

const origin = `${new URL(RPC).origin}/**`;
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

test.describe("hardening", () => {
  onLocalChain();

  test("no answer to a balance: the page says so, and trying again works", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    const handle = (await pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [privateKeyToAccount(key).address] })) as string;
    const answer = await silence(page, [handle]);
    await page.getByTestId("show-balance").click();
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
    await page.getByTestId("wallet-connect").click();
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

  test("zero balance: nothing to pay, leave or cash out with, and the page offers the first step", async ({ page }) => {
    const me = await visitor(page);
    await expect(page.getByTestId("get-test-dollars")).toBeVisible();
    for (const id of ["pay", "leave-all", "cash-out", "show-balance"]) await expect(page.getByTestId(id)).toHaveCount(0);
    // A pool balance that has gone to zero: the forms stay, and refuse in words.
    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    await seatHouse();
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await finish(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    const before = await nonce(me.address);
    await expect(page.getByTestId("leave-all")).toBeDisabled();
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
    await page.getByTestId("finish-round").first().waitFor();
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
    await page.getByTestId("finish-round").first().click();
    await expect(page.getByTestId("pending-state").filter({ hasText: "Working out the difference" })).toBeVisible();
    expect((await readRound(pc, d, id)).state).toBe("closed");
    const sent = await nonce(me.address);
    await page.reload();
    on = false;
    const button = panelOf(page, id).getByTestId("finish-round");
    await expect(button).toHaveText("Finish this round");
    await button.click();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await expect(panelOf(page, id).getByTestId("finish-round")).toHaveCount(0);
    expect(await nonce(me.address), "settle and three claims, no second close").toBe(sent + 4);
    expect((await openRound()).id).toBe(id + 1);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
  });

  test("double click on Pay sends one transaction", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    const before = await nonce(address);
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").dblclick();
    await expect(page.getByTestId("sent-amount")).toContainText("Sent 10.00 U");
    await page.waitForTimeout(2_000);
    expect(await nonce(address)).toBe(before + 1);
    await expect(page.getByTestId("my-payments").locator("li")).toHaveCount(1);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");
  });

  test("the RPC goes away and comes back: no blank page, a plain message, no lost money", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    const before = await nonce(address);
    await page.route(origin, (route) => route.abort());
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toBeVisible({ timeout: 90_000 });
    await alive(page);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    expect(await nonce(address)).toBe(before);
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toContainText("Sent 10.00 U");
    await expect(page.getByTestId("action-error")).toHaveCount(0);
  });

  test.fail("the RPC goes away: the message names what failed and what to do", async ({ page }) => {
    // Product bug, logged in .team/log.md: the page says "HTTP request failed." and stops there (`explain` in
    // web/src/features/actions/session.ts). Remove `.fail` once it names the connection and says to try again.
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.route(origin, (route) => route.abort());
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("action-error")).toContainText(/(chain|network|node|connection).*try again/is, { timeout: 3_000 });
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
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await expect(round.getByTestId("rescue-round"), "not before the deadline").toHaveCount(0);
    await pc.request({ method: "evm_increaseTime", params: [3_700] } as never);
    await pc.request({ method: "evm_mine", params: [] } as never);
    await expect(round.getByTestId("rescue-round")).toHaveText("Rescue this round");
    await round.getByTestId("rescue-round").click();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    expect(await Promise.all(HOUSE.map(held)), "the house wallets have their 60 and 40 back").toEqual([house[0]! + 60_000_000n, house[1]! + 40_000_000n]);
    expect((await readRound(pc, d, id)).rescued).toBe(true);
    await expect(page.getByTestId("activity-row").filter({ hasText: "Rescued" })).toHaveCount(3);
    expect(me.address).toBeTruthy();
    await noFalseClaims(page);
  });

  // The feature list also asks for this on the short-delay testnet pool ("rescue-demo"), with the page saying that it is
  // the short-delay demo deployment. The web app shows only the main deployment, so there is no page to test.
  test.fixme("rescue button: on the short-delay demo pool, which the page names as such", () => {});
});
