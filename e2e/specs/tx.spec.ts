// /tx/:hash, what a block explorer shows of one transaction.
import { openRoundDetails } from "../pages/round";
import { openWallet } from "../pages/wallet";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { abis } from "@float/core";
import { createWalletClient, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { as, d, DOLLAR, giveBalance, onLocalChain, openRound, panelOf, PAYER, pc, shot, visitor } from "../local";
import { inCorner } from "../pages/frame";
import { card, closeCard } from "../pages/tx";

const settle = JSON.parse(readFileSync(new URL("../../packages/core/test/fixtures/settle-receipt.json", import.meta.url), "utf8"));
const TX = `0x${"5e".repeat(32)}`;
/** Serves the recorded (simulated) settlement receipt for TX; every other call goes to the real RPC. */
async function stubSettlement(page: Page) {
  await page.addInitScript((d) => sessionStorage.setItem("float.fixtureDeployment", d), JSON.stringify(settle.deployment));
  const block = "0x8fa0000";
  const receipt = {
    transactionHash: TX, transactionIndex: "0x0", blockHash: `0x${"11".repeat(32)}`, blockNumber: block, status: "0x1", type: "0x0",
    from: settle.people.ana, to: settle.deployment.pool, contractAddress: null, logsBloom: `0x${"0".repeat(512)}`,
    gasUsed: "0x1", cumulativeGasUsed: "0x1", effectiveGasPrice: "0x1",
    logs: settle.logs.map((log: object, i: number) => ({
      ...log, logIndex: `0x${i.toString(16)}`, blockNumber: block, blockHash: `0x${"11".repeat(32)}`, transactionHash: TX,
      transactionIndex: "0x0", removed: false,
    })),
  };
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (body?.method === "eth_getTransactionReceipt" && body.params[0] === TX)
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: receipt } });
    return route.continue();
  });
}

test.describe("tx", () => {
  test("explorer card: a settlement is one Venus row and 3 internal moves", async ({ page }) => {
    await stubSettlement(page);
    await page.goto(`/#/app?tx=${TX}`);
    const card = page.getByTestId("explorer-card");
    await expect(card.getByTestId("explorer-venus-row")).toHaveCount(1);
    await expect(card.getByTestId("explorer-venus-row")).toContainText(/Venus: \d+\.\d{2} U supplied/);
    await expect(card.getByTestId("explorer-internal")).toHaveText("3 internal moves");
    await card.getByTestId("explorer-internal").click();
    await expect(card.locator(".rows-internal li")).toHaveCount(3);
    await expect(card).toContainText("not a real transaction");
    await page.screenshot({ path: test.info().outputPath("card.png") });
  });
});

test.describe("tx of a payment", () => {
  onLocalChain();

  test("a transaction that is no payment: its page leaves the camera's corner empty as well", async ({ page }) => {
    const address = privateKeyToAccount(generatePrivateKey()).address;
    const wallet = createWalletClient({ account: PAYER, chain: hardhat, transport: http(RPC) });
    const hash = await wallet.writeContract({ address: d.underlying, abi: abis.erc20, functionName: "approve", args: [address, 1n] });
    await pc.waitForTransactionReceipt({ hash });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/#/tx/${hash}`);
    await expect(page.locator(".card-foot")).toHaveText("Built from the receipt on the local mock chain. There is no block explorer for it.");
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "tx-no-payment");
  });

  test("found tx: a payment and a settlement this wallet did not send", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 25n * DOLLAR);
    await visitor(page, useTestKey, key);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer. Worth now: 25.00 U");
    await page.locator(".received").getByRole("button").click();
    await expect(card(page).getByRole("heading", { level: 1 })).toContainText("Payer paid 0x");
    await expect(card(page).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await closeCard(page);
    // The round was closed and settled by the keeper stand-in, not from this page.
    await openRoundDetails(page, (await openRound()).id - 1);
    await page.getByRole("button", { name: /Sent to Venus/ }).click();
    await expect(card(page).getByTestId("explorer-venus-row")).toContainText("Venus: 200.00 U supplied");
    await closeCard(page);
    // Technical details: Zama's (mock) access control list is asked live.
    const settled = panelOf(page, (await openRound()).id - 1);
    await expect(settled.locator("details.technical")).toHaveAttribute("open", ""); // the page of the details has it open
    await expect(page.getByTestId("seal-proof")).toContainText(/Join total 0x.*not publicly decryptable, readable only by the pool contract/);
    await expect(page.getByTestId("seal-proof")).toContainText("checked on chain at");
    await expect(settled.getByTestId("totals-note")).toContainText("that member can make that side's total public; it shows their own amount");
    await expect(page.getByTestId("delta-table").locator("tr")).toHaveCount(5);
  });
});

test.describe("tx on recorded runs", () => {
  test.skip(LOCAL, "run files are chain 97");

  test("390 px: the button that closes the explorer card is on one line, whatever the title", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route(isRpc, (route) => held.then(() => route.continue()).catch(() => {}));
    await page.goto("/#/how");
    const fits = async () => {
      const close = card(page).getByRole("button", { name: "Close", exact: true });
      expect(await close.evaluate((e) => { const text = document.createRange(); text.selectNodeContents(e); return text.getClientRects().length; })).toBe(1);
      expect(await card(page).evaluate((e) => e.scrollWidth - e.clientWidth), "no sideways scroll in the card").toBeLessThanOrEqual(0);
    };
    await page.getByTestId("plain-card").getByRole("button", { name: "What the explorer shows" }).click();
    await expect(card(page).getByRole("heading")).toHaveText("What the explorer shows"); // the long title, while the receipt is read
    await fits();
    await shot(page, "card-390");
    answer();
    await expect(card(page).locator(".rows .row").first()).toBeVisible();
    await fits();
  });
});
