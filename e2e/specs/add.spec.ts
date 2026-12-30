// Putting money in: the faucet, the join, and what is said when it does not go through.
import { abis } from "@float/core";
import { type AbiFunction, toFunctionSelector } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, isRpc, test, useTestKey } from "../fixtures";
import { addToPool, emptyRound, finish, gas, noFalseClaims, onLocalChain, pc, seatHouse, shot, tab, visitor } from "../local";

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
    // This one has no pool balance, so nothing to pay with: it opens on joining, and that begins with test dollars.
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("first-step")).toHaveText("Start here: join the open round with 100. Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back.");
    await expect(page.getByTestId("tab-pay")).toHaveCount(0);
    await addToPool(page, "100.00");
    await expect(page.getByTestId("added")).toContainText("this guest wallet is ours and we hand its key to visitors, so anyone with it can open the amount");
    await expect(page.getByTestId("added")).not.toContainText("hidden from outsiders");
    await expect(page.getByTestId("independent-members")).toContainText("Members not known to be ours: 0 of 3");
    await expect(page.getByTestId("guest-note")).toHaveText("This guest wallet's key is published on this site: anyone can open and spend it. Never send real funds.");
    await noFalseClaims(page);
    await finish(page);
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
    await expect(page.getByTestId("outsider-bound")).toHaveText("Anyone else will get a range, not the exact figure: your amount is 80.00 to 240.00 U less than the round's net.");
    await noFalseClaims(page);
    await shot(page, "house-truth", page.locator(".round").first());
    await finish(page);
    // 200 net; the house put in 80 to 240 together.
    await expect(page.getByTestId("outsider-bound")).toHaveText("An outsider can place your amount between 0.00 and 120.00.");
    await noFalseClaims(page);
  });
});
