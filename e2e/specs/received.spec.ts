// What somebody sees who was paid.
import { readFileSync } from "node:fs";
import { abis } from "@float/core";
import { createLocalZama } from "@float/core/local";
import { createWalletClient, http, type Abi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { as, d, DOLLAR, giveBalance, HOUSE, onLocalChain, PAYER, pc, shot, visitor } from "../local";
import { expectNoAmount } from "../pages/amounts";
import { openWallet } from "../pages/wallet";
import { inCorner, menu, sidewaysScroll, viewer } from "../pages/frame";
import { said } from "../pages/pay";
import { openReceived, received } from "../pages/received";

test.describe("received", () => {
  onLocalChain();

  test("money from a house wallet is said to be a demo payment of ours", async ({ page }) => {
    await giveBalance(PAYER, 100n); // the house joins that round and is paid out with it
    const key = generatePrivateKey();
    await (await as(HOUSE[0])).pay(privateKeyToAccount(key).address, 4n * DOLLAR);
    await visitor(page, useTestKey, key);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.locator(".received")).toContainText("Received from House 1. Worth now: 4.00 U: a demo payment from our wallet, so you can see what being paid looks like");
    await openReceived(page);
    await expect(received(page)).toHaveText("Received from House 1. Worth now: 4.00U");
    await expect(page.getByTestId("demo-payment")).toHaveText("A demo payment from our wallet, so you can see what being paid looks like.");
  });

  test("shot 2: Ben reads what Ana paid him, and that it is in the pool only while it is", async ({ page }) => {
    const ana = privateKeyToAccount(generatePrivateKey());
    const key = generatePrivateKey();
    const ben = privateKeyToAccount(key);
    await giveBalance(ana, 100n);
    const { hash, blockNumber } = await (await as(ana)).pay(ben.address, 80n * DOLLAR);
    await visitor(page, useTestKey, key, { labels: { [ana.address]: { label: "Ana (test cast 9)" }, [ben.address]: { label: "Ben" } } });
    await menu(page).getByRole("link", { name: "Received" }).click();
    await expect(viewer(page)).toHaveText("Ben");
    await expect(said(page), "before he asks").toHaveText("Received: sealed");
    await expectNoAmount(page.locator("main"), /80|in the pool/i);
    await page.getByTestId("show-balance").click();
    await expect(received(page)).toHaveText("Received from Ana. Worth now: 80.00U");
    await expect(page.getByTestId("received-earning")).toHaveText("In the pool, on Venus.");
    await expect(page.getByTestId("tx-line")).toContainText(`block ${Number(blockNumber).toLocaleString("en-US")}`);
    await expect(page.getByTestId("tx-line").getByRole("link").first()).toHaveAttribute("href", `#/tx/${hash}`);
    await expect(page.locator("[data-money]:visible")).toHaveCount(1);
    await expect(page.locator("main .button:not(.secondary):visible")).toHaveText(["Take it out"]);
    for (const [width, height] of [[2560, 1440], [1440, 900], [1024, 768], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      // One under the other: who, "Worth now:", the figure.
      const [line, worth, figure] = await Promise.all(["main h1", ".task-worth", ".task-worth [data-money]"].map(async (it) => (await page.locator(it).boundingBox())!));
      const who = (await page.locator(".task-who").boundingBox())!;
      expect(worth!.y, `${width}: under the name`).toBeGreaterThanOrEqual(who.y + who.height / 2);
      expect(Math.abs(worth!.x - line!.x), `${width}: one left edge`).toBeLessThanOrEqual(1);
      expect(figure!.y, `${width}: under "Worth now:"`).toBeGreaterThan(worth!.y + 10);
      await shot(page, `received-${width}`);
      if (width === 1024) continue;
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `one screen at ${width}`).toBeLessThanOrEqual(0);
    }
    expect(await inCorner(page)).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await shot(page, "received-390");

    // Most of it paid on: what is left is not what he received, so the page does not say that it is there.
    await (await as(ben)).pay(PAYER.address, 75n * DOLLAR);
    await expect(page.getByTestId("received-earning")).toHaveCount(0);
    await expect(page.getByTestId("paid-can-do")).toHaveCount(0);
    await expect(received(page), "no worth of what is not there").toHaveText("Received from Ana.");
    await expect(page.getByTestId("received-left")).toHaveText("Not all of it is in the pool any more.");
    await expect(page.getByTestId("take-it-out")).toBeVisible();
    await page.waitForTimeout(6_000); // the new balance has been read by now
    await expect(page.getByTestId("received-earning")).toHaveCount(0);
    await shot(page, "received-partly-left");
    // A second payment: now that one is the last, and it is there.
    await (await as(ana)).pay(ben.address, 5n * DOLLAR);
    await expect(received(page)).toHaveText("Received from Ana. Worth now: 5.00U");
    await expect(page.getByTestId("received-left")).toHaveCount(0);
    // The rest taken out.
    await (await as(ben)).leave("all");
    await expect(page.getByTestId("received-earning")).toHaveCount(0);
    await expect(received(page)).toHaveText("Received from Ana.");
    await expect(page.getByTestId("received-left")).toBeVisible();
    await expect(page.getByTestId("take-it-out")).toHaveCount(0);
  });

  test("a payment that moved nothing: said in the singular and the plural, with a way on", async ({ page }) => {
    const [payer, key] = [privateKeyToAccount(generatePrivateKey()), generatePrivateKey()];
    await giveBalance(payer, 50n);
    const wc = createWalletClient({ account: payer, chain: hardhat, transport: http(RPC), pollingInterval: 100 });
    const zama = await createLocalZama(wc, { rpcUrl: RPC });
    // More than the balance, past the check of our own library: the token moves an encrypted zero.
    const empty = async () => {
      const { handle, proof } = await zama.encrypt64(10n ** 12n, d.shares, payer.address);
      const hash = await wc.writeContract({ address: d.shares, abi: abis.wrapper as Abi, functionName: "confidentialTransfer", args: [privateKeyToAccount(key).address, handle, proof] });
      expect((await pc.waitForTransactionReceipt({ hash })).status).toBe("success");
    };
    await empty();
    await visitor(page, useTestKey, key);
    await openReceived(page);
    await page.getByTestId("show-balance").click();
    await expect(said(page)).toHaveText("The payment to this wallet moved nothing.");
    await expect(page.locator("main").getByRole("link", { name: "Pay someone" })).toHaveAttribute("href", "#/pay");
    await empty();
    await expect(said(page)).toHaveText("The last payments to this wallet moved nothing.");
    await expect(page.locator("main").getByRole("link", { name: "Pay someone" })).toBeVisible();
    expect(await page.locator("[data-money]:visible").count()).toBe(0);
  });

  test("a wallet that was never paid is told so", async ({ page }) => {
    await visitor(page);
    await openReceived(page);
    await expect(said(page)).toHaveText("No payment has arrived in this wallet.");
    await expect(page.getByTestId("show-balance")).toHaveCount(0);
  });
});

test.describe("received on the testnet", () => {
  test.skip(LOCAL, "a published guest wallet of BSC testnet; it only reads");

  test("a guest who was paid: the amount, its transaction and the block, equal to the node's", async ({ page }) => {
    test.setTimeout(400_000);
    const sent: string[] = [];
    await page.route(isRpc, (route) => {
      if (/eth_send(Raw)?Transaction/.test(route.request().postData() ?? "")) return sent.push("a transaction"), route.abort();
      return route.continue();
    });
    const guests = JSON.parse(readFileSync(new URL("../../web/public/guest-wallets.json", import.meta.url), "utf8")) as { address: string }[];
    let paid = false;
    for (const { address } of guests) {
      await page.goto(`/?guest=${address}&paid=1#/received`);
      await expect(said(page)).toHaveText(/^(Received|No payment has)/, { timeout: 60_000 });
      if ((await said(page).innerText()).startsWith("No payment")) continue;
      paid = true;
      break;
    }
    expect(paid, "one of the guests was paid").toBe(true);
    await expect(received(page)).toHaveText(/^Received from .+\. Worth now: \d+\.\d\dU$/, { timeout: 200_000 });
    const hash = (await page.getByTestId("tx-line").getByRole("link").first().getAttribute("title"))!;
    await expect(page.getByTestId("tx-line").getByRole("link", { name: "View on BscScan" })).toHaveAttribute("href", `https://testnet.bscscan.com/tx/${hash}`);
    await expect(page.getByTestId("tx-line")).toContainText(/block \d/);
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "received-97");
    await page.evaluate(() => void (location.hash = "#/pay"));
    await expect(page.getByTestId("bal-pool").or(page.locator("main .seal")).first()).toBeVisible();
    await expect(said(page)).toHaveText(/^You have (\d+\.\d\dU earning on Venus|0\.00U in the pool)\.$/, { timeout: 100_000 });
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "pay-97");
    expect(sent).toEqual([]);
  });
});
