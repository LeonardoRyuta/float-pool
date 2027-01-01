// Putting money in: the faucet, the join, and what is said when it does not go through.
import { abis } from "@float/core";
import type { Page } from "@playwright/test";
import { type AbiFunction, toFunctionSelector } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, test, useTestKey } from "../fixtures";
import { addToPool, dev, emptyRound, finish, gas, giveBalance, noFalseClaims, onLocalChain, openRound, pc, seatHouse, shot, tab, visitor } from "../local";
import { go } from "../pages/entry";
import { openRoundDetails } from "../pages/round";

test.describe("add", () => {
  onLocalChain();

  test("a bare refusal of the contract is said in words, not in its bytes", async ({ page }) => {
    const wrap = toFunctionSelector(abis.wrapper.find((x) => x.type === "function" && x.name === "wrap") as AbiFunction);
    await visitor(page);
    await seatHouse();
    // What a second tab gets when the first has just used the same dollars: ERC20InsufficientBalance of the token below.
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      const call = body?.params?.[0];
      if (!["eth_call", "eth_estimateGas"].includes(body?.method) || !(call?.data ?? call?.input)?.startsWith(wrap)) return route.continue();
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, error: { code: 3, message: "execution reverted", data: `0xe450d38c${"0".repeat(192)}` } } });
    });
    await page.getByTestId("get-test-dollars").click();
    await page.getByTestId("add-to-pool-amount").fill("100");
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("action-error")).toContainText("The contract refused this step, so it moved nothing.");
    await expect(page.getByTestId("action-error")).not.toContainText(/signature|0x|revert/);
    await emptyRound();
  });

  test("P2-1: a wallet short of gas is told so", async ({ page }) => {
    const me = await visitor(page);
    await pc.request({ method: "hardhat_setBalance", params: [me.address, "0x1"] } as never);
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("action-error")).toContainText("does not have enough test BNB for the fee");
  });

  test("QA2 N9: a wallet without gas gets a whole sentence", async ({ page }) => {
    await useTestKey(page, generatePrivateKey());
    await page.goto("/#/app");
    await expect(page).toHaveURL(/#\/add$/); // nothing in the pool, so the way in leads to putting money in
    await expect(page.getByTestId("no-gas-note")).toHaveText("This wallet has no test BNB for gas. Use one of the funded test accounts of the local chain (docs/OPERATIONS.md).");
  });

  test("a guest wallet is not an independent member and its amount is not called hidden", async ({ page }) => {
    const privateKey = generatePrivateKey();
    const { address } = privateKeyToAccount(privateKey);
    await gas(address);
    await seatHouse();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address, privateKey, label: "Guest 1" }] }));
    await page.goto("/#/app");
    await page.getByTestId("wallet-guest").click();
    await expect(page.getByTestId("signer-address")).toHaveText(address);
    await expect(page).toHaveURL(/#\/add$/);
    // This one has no pool balance, so nothing to pay with: it opens on joining, and that begins with test dollars.
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("first-step")).toHaveText("Start here: join the open round with 100. Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back.");
    await go(page, "#/pay"); // and nothing to pay with yet
    await expect(page.locator("main").getByRole("link", { name: "Add to the pool" })).toBeVisible();
    await expect(page.getByTestId("pay")).toHaveCount(0);
    await addToPool(page, "100.00");
    await expect(page.getByTestId("added")).toContainText("this guest wallet is ours and we hand its key to visitors, so anyone with it can open the amount");
    await expect(page.getByTestId("added")).not.toContainText("hidden from outsiders");
    await expect(page.getByTestId("guest-note")).toHaveText("This guest wallet's key is published on this site: anyone can open and spend it. Never send real funds.");
    await openRoundDetails(page, (await openRound()).id);
    await expect(page.getByTestId("independent-members")).toContainText("Members not known to be ours: 0 of 3");
    await noFalseClaims(page);
    await finish(page);
  });

  test("house truth: the page says what we can work out", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    const { id } = await openRound();
    await openRoundDetails(page, id);
    await expect(page.getByTestId("house-note")).toHaveText("2 house members (ours) are in this round.");
    await tab(page, "add");
    await page.getByTestId("get-test-dollars").click();
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("1000");
    await expect(page.getByTestId("add-refused")).toContainText("Joining with all of it would show anyone your amount");
    await expect(page.getByTestId("add-to-pool")).toBeDisabled();
    await besideTheField(page, "refused");
    await page.getByTestId("add-to-pool-amount").fill("250");
    await expect(page.getByTestId("large-amount-warning")).toBeVisible();
    await besideTheField(page, "ready");
    await addToPool(page, "100.00");
    await expect(page.getByTestId("large-amount-warning")).toHaveCount(0);
    await expect(page.getByTestId("added")).toContainText("Your 100.00 is hidden from outsiders. We run the house wallets in this round");
    await openRoundDetails(page, id);
    await expect(page.getByTestId("independent-members")).toHaveText("Members not known to be ours: 1 of 3");
    await expect(page.getByTestId("house-truth")).toContainText("When the round closes, its net becomes public");
    await expect(page.locator(".house > p").first()).toContainText("We can work out your amount.");
    await expect(page.getByTestId("house-truth")).toContainText("We know what our wallets moved, and can subtract it.");
    await expect(page.getByTestId("outsider-bound")).toHaveText("Anyone else will get a range, not the exact figure: your amount is 80.00 to 240.00 U less than the round's net.");
    await noFalseClaims(page);
    await shot(page, "house-truth", page.locator(".round").first());
    await finish(page);
    await openRoundDetails(page, id);
    // 200 net; the house put in 80 to 240 together.
    await expect(page.getByTestId("outsider-bound")).toHaveText("An outsider can place your amount between 0.00 and 120.00.");
    await noFalseClaims(page);
  });
});

/** Holds back receipts: `held` says of which transaction. The node has them; the page gets none. */
async function hold(page: Page, held: (hash: string) => boolean) {
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (body?.method !== "eth_getTransactionReceipt" || !held(body.params[0])) return route.continue();
    await route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: null } }).catch(() => {});
  });
}
const sentBy = (who: `0x${string}`) => pc.getTransactionCount({ address: who });
/** What this tab keeps about a transaction that has no receipt yet. */
/** As on Pay: the filled button stands beside the field, and its foot is the field's. */
async function besideTheField(page: Page, name: string) {
  for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    const button = page.getByTestId("add-to-pool");
    await expect(button).not.toHaveClass(/secondary/);
    const [a, b] = [(await page.getByTestId("add-to-pool-amount").boundingBox())!, (await button.boundingBox())!];
    expect(Math.abs(a.y + a.height - b.y - b.height), `${width}: one foot`).toBeLessThanOrEqual(1);
    expect(b.x - a.x - a.width, `${width}: beside it`).toBeLessThanOrEqual(90);
    await shot(page, `add-${name}-${width}`);
  }
}
const keptOf = (page: Page) => page.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.startsWith("float.adding.")).map(([, v]) => v as string));

test.describe("add: what was sent", () => {
  onLocalChain();

  /** A wallet that has made money private before, so that joining is one transaction. */
  async function member(page: Page) {
    const key = generatePrivateKey();
    const account = privateKeyToAccount(key);
    await giveBalance(account, 100n);
    await visitor(page, useTestKey, key);
    await go(page, "#/add");
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("");
    return account.address;
  }

  test("three transactions are three steps; a late receipt is waited for without a second button, and names the round", async ({ page }) => {
    await page.clock.install();
    const me = await visitor(page);
    await seatHouse();
    await page.getByTestId("get-test-dollars").click(); // one
    await expect(page.getByTestId("add-to-pool")).toBeVisible();
    const before = await sentBy(me.address);
    const seen: string[] = [];
    let late = false;
    // The third transaction of the press is the join.
    await hold(page, (hash) => (seen.includes(hash) || seen.push(hash), !late && seen.indexOf(hash) === 2));
    await page.getByTestId("add-to-pool-amount").fill("100");
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("step").filter({ has: page.getByRole("link") })).toHaveCount(3, { timeout: 60_000 });
    await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block");
    await page.clock.fastForward(181_000);
    await expect(page.locator("main")).toContainText("A transaction was not seen in a block so far.", { timeout: 60_000 });
    await expect(page.getByTestId("add-to-pool")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(/failed|Your join is/);
    await shot(page, "add-no-confirmation");
    late = true;
    await expect(page.locator("main")).toContainText(/Your join is in round \d+\./, { timeout: 60_000 });
    await expect(page.locator("main")).not.toContainText("100.00");
    await page.getByTestId("back-to-form").click();
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("");
    expect(await sentBy(me.address)).toBe(before + 3);
    expect(await keptOf(page)).toEqual([]);
  });

  test("a double press joins once; a reload while it waits keeps the hash and no amount", async ({ page }) => {
    const me = await member(page);
    const before = await sentBy(me);
    let late = false;
    await hold(page, () => !late);
    await page.getByTestId("add-to-pool-amount").fill("40");
    await page.getByTestId("add-to-pool").dblclick();
    await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block", { timeout: 60_000 });
    const kept = await keptOf(page);
    expect(kept, "one hash, nothing else").toEqual([expect.stringMatching(/^0x[0-9a-f]{64}$/)]);
    await page.reload();
    await expect(page.locator("main")).toContainText("A transaction was not seen in a block so far.");
    await expect(page.locator("main")).toContainText("It was sent before this page was loaded again.");
    await expect(page.getByTestId("add-to-pool")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("40.00");
    await expect(page.getByTestId("tx-line").getByRole("link").first()).toHaveAttribute("title", kept[0]!);
    await shot(page, "add-after-reload");
    late = true;
    await expect(page.locator("main")).toContainText(/Your join is in round \d+\./, { timeout: 60_000 });
    await expect(page.locator("main .ui-warn")).toContainText("Its amount was not read.");
    expect(await sentBy(me)).toBe(before + 1);
    await page.reload();
    await expect(page.getByTestId("add-to-pool"), "its receipt was read, so nothing waits").toBeVisible();
    await emptyRound();
  });

  test("Disconnect forgets the transaction that was waited for", async ({ page }) => {
    await member(page);
    await hold(page, () => true);
    await page.getByTestId("add-to-pool-amount").fill("40");
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block", { timeout: 60_000 });
    await page.reload();
    await expect(page.locator("main")).toContainText("A transaction was not seen in a block so far.");
    await page.getByRole("button", { name: "Disconnect" }).click();
    expect(await keptOf(page)).toEqual([]);
    await emptyRound();
  });

  for (const [path, amount, send, said] of [
    ["add", "add-to-pool-amount", "add-to-pool", "A transaction was not seen in a block so far."],
    ["pay", "pay-amount", "pay", /not seen in a block|No confirmation|not been read/],
  ] as const)
    test(`after Disconnect the same wallet finds the form on /${path}, not the transaction it waited for before a reload`, async ({ page }) => {
      const key = generatePrivateKey();
      await giveBalance(privateKeyToAccount(key), 100n);
      await visitor(page, async (p, k) => void (await p.addInitScript((own) => sessionStorage.setItem("float.throwaway", own), k)), key);
      await go(page, `#/${path}`);
      await hold(page, () => true);
      if (path === "pay") await page.getByTestId("pay-to").fill(dev(5).address);
      await page.getByTestId(amount).fill("10");
      await page.getByTestId(send).click();
      await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block", { timeout: 60_000 });
      await page.reload();
      await expect(page.locator("main")).toContainText(said);
      await expect(page.getByTestId(send)).toHaveCount(0);
      await page.getByRole("button", { name: "Disconnect" }).click();
      await page.getByTestId("wallet-throwaway").click(); // the same one, in the same tab, the page not loaded again
      await go(page, `#/${path}`);
      await expect(page.getByTestId(send)).toBeVisible({ timeout: 60_000 });
      await expect(page.locator("main")).not.toContainText(said);
      await emptyRound();
    });

  test("a join whose answer is lost: the amount is not left one press away", async ({ page }) => {
    await member(page);
    await page.route(isRpc, async (route) => {
      if (route.request().postDataJSON()?.method !== "eth_sendRawTransaction") return route.continue();
      await route.fetch(); // the node has it, the page hears nothing
      await route.abort();
    });
    await page.getByTestId("add-to-pool-amount").fill("21");
    await page.getByTestId("add-to-pool").click();
    await expect(page.locator("main")).toContainText("may have gone through", { timeout: 60_000 });
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("");
    await expect(page.getByTestId("add-to-pool")).toBeDisabled();
    await emptyRound();
  });

  test("declined after a first step was sent: the amount stays, and one more press does the rest", async ({ page }) => {
    const key = generatePrivateKey();
    await gas(privateKeyToAccount(key).address);
    await seatHouse();
    const asked = await installInjectedWallet(page, key);
    await page.goto("/#/add");
    await page.getByTestId("get-test-dollars").click(); // one
    await expect(page.getByTestId("add-to-pool")).toBeVisible();
    asked.refusesAfter = 2; // the first of the join's steps is accepted, the next declined
    await page.getByTestId("add-to-pool-amount").fill("55");
    await page.getByTestId("add-to-pool").click();
    await expect(page.locator("main")).toContainText("You declined it in your wallet. This step was not sent.", { timeout: 60_000 });
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("55");
    asked.refusesAfter = Infinity;
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("added")).toContainText("55.00", { timeout: 60_000 });
    expect(asked.transactions, "the faucet, approve, wrap, join: none twice").toBe(4);
    await emptyRound();
  });
});
