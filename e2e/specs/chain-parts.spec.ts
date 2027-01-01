// What every page shows of the chain: the cover with address, network and last block, the steps of an action with hash and
// block, sealed amounts by their handle. Each of them only once it was read, and none of them an amount of money.
import { abis, readRound, type Address, type Hash } from "@float/core";
import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { as, d, dev, gas, giveBalance, HOUSE, onLocalChain, openRound, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { account, cover, foot, lastBlock, menu, sidewaysScroll, steps, viewer } from "../pages/frame";
import { fillPay } from "../pages/pay";

type Call = { method: string; params: any[]; answer?: any };
/** Every question the page asks the node from now on. The answer is filled in later than the page has it: poll for it. */
function questions(page: Page) {
  const asked: Call[] = [];
  page.on("response", async (r) => {
    if (r.request().method() !== "POST" || !isRpc(new URL(r.url()))) return;
    const { method, params } = r.request().postDataJSON();
    const call: Call = { method, params };
    asked.push(call);
    call.answer = (await r.json().catch(() => ({}))).result;
  });
  return asked;
}
/** Changes the node's answer to the receipt of the transactions this page sends. `null`: there is none yet. */
async function receipts(page: Page, change: (receipt: any) => any) {
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (body?.method !== "eth_getTransactionReceipt") return route.continue();
    // The page may be closed while an answer is on its way.
    try {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, result: change(answer.result) } });
    } catch { /* closed */ }
  });
}
const noMoney = async (page: Page) => {
  for (const part of [".topbar", ".menu", ".cover-foot", ".frame-foot", ".ui-steps", ".tx-line", ".handle"])
    await expect(page.locator(`${part} [data-money], ${part}[data-money]`), part).toHaveCount(0);
};
const read = (address: Address, name: string, args: unknown[]) => pc.readContract({ address, abi: abis.pool, functionName: name, args } as never) as Promise<any>;
/** A member with 100.00 in the pool, on the form that pays. */
async function payer(page: Page, own = false) {
  const key = generatePrivateKey();
  await giveBalance(privateKeyToAccount(key), 100n);
  let wallet: Awaited<ReturnType<typeof installInjectedWallet>> | undefined;
  const me = await visitor(page, own ? async (p, k) => void (wallet = await installInjectedWallet(p, k)) : useTestKey, key);
  await tab(page, "pay");
  await fillPay(page, dev(5).address, "10");
  return { me, wallet: wallet! };
}
/** The last transaction of a wallet, looked up on the chain: the newest block may be one without any. */
async function lastTxOf(address: Address): Promise<Hash> {
  const latest = await pc.getBlockNumber();
  for (let n = latest; n > latest - 40n; n--) {
    const { transactions } = await pc.getBlock({ blockNumber: n, includeTransactions: true });
    const own = transactions.filter((t) => t.from.toLowerCase() === address.toLowerCase()).at(-1);
    if (own) return own.hash;
  }
  throw new Error("no transaction of this wallet");
}
/** Polls for the receipt that get no answer. */
const HELD = 12;
/**
 * What a payment asked the node before it had a list of steps (ecf33c7), counted in the way of the test below. Since the panel
 * of /app is gone the payment is made on /pay, whose "You paid" reads the receipt once more, for the block and the handle.
 */
const BEFORE = { receipts: HELD + 3, transactions: 1, estimates: 1, sent: 1 };
const nonce = (address: Address) => pc.getTransactionCount({ address });

test.describe("on-chain parts", () => {
  test("last block read: a number the node gave, absent before its first answer, and it stays while the node is silent", async ({ page }) => {
    let mood: "wait" | "answer" | "fail" = "wait";
    const given: number[] = [];
    await page.route(isRpc, async (route) => {
      if (mood === "fail") return route.abort();
      if (route.request().postDataJSON()?.method !== "eth_blockNumber") return route.continue();
      while (mood === "wait") await new Promise((r) => setTimeout(r, 100));
      const answer = await route.fetch();
      given.push(Number((await answer.json()).result));
      return route.fulfill({ response: answer }).catch(() => {});
    });
    await page.goto("/#/limits");
    await expect(page.getByTestId("network-line")).toHaveText(LOCAL ? "Local mock chain, chain 31337" : "BSC testnet, chain 97");
    await page.waitForTimeout(1_000);
    await expect(page.getByTestId("last-block"), "nothing was answered yet").toHaveCount(0);
    mood = "answer";
    await expect(page.getByTestId("last-block")).toHaveText(/^last block read \d[\d,]*$/, { timeout: 60_000 });
    const shown = await lastBlock(page);
    expect(given).toContain(shown);
    mood = "fail";
    await expect(page.getByTestId("chain-down")).toBeVisible({ timeout: 60_000 });
    expect(given).toContain(await lastBlock(page));
  });
});

test.describe("on-chain parts on the local chain", () => {
  onLocalChain();

  test("the cover: solid for a member, dashed for an outsider, on the entry page and for a wallet elsewhere, at three widths", async ({ page, browser, baseURL }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    const guests = [{ address: me.address, privateKey: key, label: "Guest 1" }];
    await gas(me.address);
    const line = (p: Page) => cover(p).evaluate((e) => getComputedStyle(e, "::before").borderRightStyle);
    const ground = (p: Page) => cover(p).evaluate((e) => getComputedStyle(e, "::before").backgroundColor);
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const away = await context.newPage();
    await installInjectedWallet(away, generatePrivateKey(), "0x1");
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    for (const [width, height] of [[1920, 1080], [1440, 900], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("/#/app");
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();
      for (const [path, name] of [["/app", "No wallet"], ["/outside", "Outsider"], ["/pay", "Outsider"]] as const) {
        await page.goto(`/#${path}`);
        await expect(viewer(page)).toHaveText(name);
        expect(await line(page), path).toBe("dashed");
        await expect(menu(page)).toHaveCount(0);
        await expect(page.getByTestId("own-wallet-link")).toHaveCount(0);
        await expect(page.locator(".cover-foot .rosette")).toHaveCount(0);
        await expect(page.getByTestId("connect-link")).toHaveCount(path === "/app" ? 0 : 1);
        await shot(page, `cover-${name.replace(" ", "-")}-${path.slice(1)}-${width}`);
      }
      await expect(page.getByTestId("connect-link")).toHaveText("Connect wallet");
      const empty = await ground(page);
      await page.goto("/#/");
      await expect(cover(page)).toHaveClass(/frame-front/);
      expect([await line(page), await ground(page) === empty], "the front is solid").toEqual(["none", false]);
      await shot(page, `cover-front-${width}`);

      await page.goto(`/?guest=${me.address}#/pay`);
      await expect(viewer(page)).toHaveText("Guest 1");
      // The front with a menu on it: nothing lies over anything.
      await page.goto("/#/");
      await expect(menu(page)).toBeVisible();
      const [above, below] = [(await menu(page).boundingBox())!, (await page.locator(".cover-foot").boundingBox())!];
      if (width > 900) expect(above.y + above.height, "the menu ends above the foot of the cover").toBeLessThanOrEqual(below.y);
      await shot(page, `cover-front-guest-${width}`);
      await page.goto("/#/pay");
      await expect(page.getByTestId("viewer-note")).toHaveText("its key is published");
      await expect(page.getByTestId("viewer-note")).toBeInViewport({ ratio: 1 });
      expect(await page.getByTestId("viewer-note").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(width === 1920 ? 20 : 16);
      expect([await line(page), await ground(page) === empty], "a member's is solid").toEqual(["none", false]);
      await expect(account(page)).toHaveAttribute("title", me.address);
      await expect(page.locator(".topbar").getByRole("button", { name: "Disconnect" })).toBeInViewport({ ratio: 1 });
      if (width > 900) {
        const right = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().right);
        expect(Math.round(right)).toBe(width === 1920 ? 470 : Math.round(1440 * 0.2448));
        await page.goto("/#/limits");
        await expect(cover(page)).toHaveClass(/frame-slim/);
        expect(await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().right)).toBeLessThan(right);
        await page.goto("/#/pay");
      }
      if (width < 900) expect(await page.getByTestId("last-block").innerText()).toMatch(/^block [\d,]+$/);
      await noMoney(page);
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
      await shot(page, `cover-guest-${width}`);

      await away.setViewportSize({ width, height });
      await away.goto("/#/pay");
      await expect(viewer(away)).toHaveText("Your wallet");
      expect(await line(away)).toBe("dashed");
      expect(await sidewaysScroll(away)).toBeLessThanOrEqual(0);
      await shot(away, `cover-elsewhere-${width}`);
    }
    await context.close();
  });

  test("the foot names the contracts, whole in the title, and links none of them on a chain that BscScan does not have", async ({ page }) => {
    await page.goto("/#/limits");
    const contracts = page.getByTestId("contracts");
    for (const [name, address] of [["Pool", d.pool], ["Venus market vU", d.vToken], ["Test dollar U", d.underlying]] as const)
      await expect(contracts).toContainText(`${name} ${address.slice(0, 6)}…${address.slice(-4)}`);
    await expect(foot(page).locator('a[href*="bscscan"]')).toHaveCount(0);
  });

  test("a wallet on another network: whose it is and where it is, one way back, and no form", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await installInjectedWallet(page, key, "0x38");
    await page.goto("/#/pay");
    await expect(viewer(page)).toHaveText("Your wallet");
    await expect(page.getByTestId("viewer-note")).toHaveText("on another network (chain 56)");
    await expect(account(page)).toHaveAttribute("title", address);
    await expect(page.getByTestId("elsewhere")).toContainText("Your wallet is on another network (chain 56). Approve the switch to");
    await expect(page.locator("body"), "it has a wallet").not.toContainText("no wallet");
    await expect(menu(page)).toHaveCount(0);
    await expect(page.getByTestId("pay")).toHaveCount(0);
    // Said on the pages that need a wallet; a page for reading has it on the cover only.
    await page.evaluate(() => void (location.hash = "#/limits"));
    await expect(viewer(page)).toHaveText("Your wallet");
    await expect(page.getByTestId("elsewhere")).toHaveCount(0);
    await page.evaluate(() => void (location.hash = "#/pay"));
    const go = page.getByTestId("switch-network");
    await go.click(); // refused
    await expect(page.getByTestId("switch-refused")).toHaveText("You declined in your wallet. Press Switch to the local mock chain to be asked again.");
    // Every page that needs a wallet: the sentence once, one button for it, and no second way to the same thing.
    for (const path of ["/app", "/pay", "/received", "/round", "/add", "/take-out", "/cash-out", "/wallet", "/reader"]) {
      await page.goto(`/#${path}`);
      await expect(page.getByText("Your wallet is on another network"), path).toHaveCount(1);
      await expect(page.getByTestId("switch-network"), path).toHaveCount(1);
      await expect(page.getByTestId("wallet-connect"), path).toHaveCount(0);
    }
    await go.click();
    await expect(page.getByTestId("switch-refused"), "/reader").toBeVisible();
    await page.goto("/#/pay");
    await page.evaluate(() => ((window as any).floatSwitch = "accept"));
    await go.click();
    await expect(viewer(page)).toHaveText("You");
    await expect(page.getByTestId("elsewhere")).toHaveCount(0);
    expect(await nonce(address)).toBe(0);
    // Out again, from the cover.
    const out = page.locator(".topbar").getByRole("button", { name: "Disconnect" });
    await out.click();
    await expect(viewer(page)).toHaveText("Outsider");
    // A refusal ends with the connection it was about: not said again to a wallet that has not been asked yet.
    await page.goto("/#/app");
    await page.reload(); // the wallet is on its other network again
    const connect = page.getByTestId("wallet-connect");
    await connect.click(); // a disconnect is remembered over a reload
    await go.click();
    await expect(page.getByTestId("switch-refused")).toBeVisible();
    await out.click();
    await connect.click();
    await expect(go).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId("switch-refused")).toHaveCount(0);
  });

  test("a payment: the wallet's hash before the receipt, the receipt's block after it, and no question about the payment more than before, polls without an answer included (the page's own reads, the cover's block among them, are not counted)", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "slow:6")); // reading back takes as long as on the testnet
    const { me } = await payer(page);
    await page.waitForTimeout(3_000);
    // Not a clock but a number of polls holds the receipt back, so that both builds are asked the same.
    let nulls = 0;
    await receipts(page, (receipt) => (nulls < HELD ? (nulls++, null) : receipt));
    const asked = questions(page);
    await page.getByTestId("pay").click();
    const list = steps(page);
    await expect(list.filter({ hasText: "Sent" })).toHaveCount(1, { timeout: 60_000 });
    const hash = await lastTxOf(me.address);
    await expect(list).toHaveText([/^Checking your pool balance\s*done$/, /^Encrypted on your device\s*done$/, new RegExp(`^Sent\\s*${hash.slice(0, 6)}…${hash.slice(-4)}\\s*$`)]);
    await expect(list.nth(2).getByRole("link")).toHaveAttribute("href", `#/tx/${hash}`);
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block");
    await expect(page.getByTestId("pay-steps"), "no block before the receipt").not.toContainText(/block \d/);
    await expect(page.getByTestId("pay-steps").locator(".handle"), "the browser's own handle is not the chain's").toHaveCount(0);
    await noMoney(page);
    await shot(page, "steps-waiting");
    const block = Number((await pc.getTransactionReceipt({ hash: hash })).blockNumber);
    await expect(list.nth(3)).toHaveText(new RegExp(`^In a block\\s*block ${block.toLocaleString("en-US")}\\s*$`));
    await expect(page.getByTestId("pending-state")).toContainText(/Reading/);
    await shot(page, "steps-mined");
    await expect(page.getByTestId("sent-amount")).toBeVisible({ timeout: 60_000 });
    await page.unrouteAll({ behavior: "wait" });
    expect(await nonce(me.address)).toBeGreaterThan(0);
    // Measured in the same way on the build before the step list (ecf33c7): see BEFORE.
    const about = asked.filter((c) => JSON.stringify(c.params ?? []).includes(hash));
    const count = (method: string) => asked.filter((c) => c.method === method).length;
    const now = { receipts: about.filter((c) => c.method === "eth_getTransactionReceipt").length, transactions: about.filter((c) => c.method === "eth_getTransactionByHash").length, estimates: count("eth_estimateGas"), sent: count("eth_sendRawTransaction") };
    console.log(`      asked about the payment: ${JSON.stringify(now)}`);
    expect(now).toEqual(BEFORE);
  });

  test("declined in the wallet: a transaction leaves the form as it was and no hash, and the step says so", async ({ page }) => {
    const { me, wallet } = await payer(page, true);
    const before = await nonce(me.address);
    wallet.refuses = true;
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toHaveText("You declined it in your wallet. This step was not sent.", { timeout: 60_000 });
    await expect(steps(page).last()).toHaveText(/^Confirm it in your wallet\s*declined$/);
    await expect(steps(page).last()).toHaveAttribute("data-state", "declined");
    await expect(page.locator(".progress a, .progress .tx-line")).toHaveCount(0);
    await expect(page.getByTestId("pay-amount")).toHaveValue("10");
    await expect(page.getByTestId("pay")).toBeEnabled();
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    expect(await nonce(me.address)).toBe(before);
    await shot(page, "steps-declined");
  });

  test("declined in the wallet: the signature that opens the balance leaves it sealed", async ({ page }) => {
    const { wallet } = await payer(page, true);
    wallet.declines = true;
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("not-opened")).toContainText("You declined the signature that opens your own amounts.");
    await expect(page.locator("main").getByTestId("sealed-amount").first()).toBeVisible();
    await expect(page.getByTestId("bal-pool")).toHaveCount(0);
  });

  test("declined in the wallet after a first step was sent: that one keeps its hash and block, and the rest is offered", async ({ page }) => {
    const { me, wallet } = await payer(page, true);
    await page.evaluate(() => void (location.hash = "#/cash-out"));
    await page.getByRole("button", { name: "Show my balance" }).first().click();
    await page.getByTestId("cash-out-amount").fill("30");
    await expect(page.getByTestId("cash-out-confirm")).toBeEnabled({ timeout: 60_000 });
    wallet.refusesAfter = wallet.transactions + 1;
    await page.getByTestId("cash-out-confirm").click();
    if (await page.getByText("Press once more to go ahead.").isVisible()) await page.getByTestId("cash-out-confirm").click();
    await expect(page.getByTestId("action-error")).toHaveText("You declined it in your wallet. This step was not sent.", { timeout: 60_000 });
    const list = steps(page);
    await expect(list.last()).toHaveText(/^Confirm it in your wallet\s*declined$/);
    const hash = await lastTxOf(me.address);
    const block = (await pc.getTransactionReceipt({ hash })).blockNumber;
    await expect(list.filter({ hasText: "Sent" })).toHaveCount(1);
    await expect(list.filter({ hasText: "Sent" }).getByRole("link")).toHaveAttribute("href", `#/tx/${hash}`);
    await expect(list.filter({ hasText: "In a block" })).toContainText(`block ${Number(block).toLocaleString("en-US")}`);
    await shot(page, "steps-second-declined");
    await page.evaluate(() => void (location.hash = "#/pay"));
    await expect(page.getByTestId("unfinished-reminder").or(page.getByTestId("unfinished")).first()).toContainText("Your cash-out may not be finished: you asked for 30.00 U.");
    expect((await pc.getTransaction({ hash })).from.toLowerCase()).toBe(me.address.toLowerCase());
  });

  test("failed on chain: the step, its hash and block, and no cause", async ({ page }) => {
    const { me } = await payer(page);
    // The mock node never hands out the hash of a transaction that fails, so its receipt is changed on the way to the page.
    await receipts(page, (receipt) => receipt && { ...receipt, status: "0x0", logs: [] });
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toBeVisible({ timeout: 60_000 });
    const hash = await lastTxOf(me.address);
    const { blockNumber, from } = await pc.getTransactionReceipt({ hash });
    expect(from.toLowerCase()).toBe(me.address.toLowerCase());
    const n = Number(blockNumber).toLocaleString("en-US");
    await expect(page.getByTestId("action-error")).toHaveText(`This transaction is in block ${n}, marked as failed. Nothing moved in it; its fee was paid.`);
    await expect(steps(page).last()).toHaveAttribute("data-state", "failed");
    await expect(steps(page).last()).toContainText(`block ${n}`);
    await expect(page.locator(`.progress a[title="${hash}"]`), "once at the step, once in the line").toHaveCount(2);
    await expect(steps(page).last().getByRole("link")).toHaveAttribute("href", `#/tx/${hash}`);
    await expect(page.getByTestId("tx-line")).toContainText(`block ${n}`);
    await expect(page.getByTestId("tx-line").getByText("View on BscScan"), "not there").toHaveCount(0);
    await expect(page.getByTestId("sent-amount")).toHaveCount(0);
    await shot(page, "steps-failed");
  });

  test("no confirmation yet: the step goes on waiting, is not called failed, and the block appears when the receipt comes", async ({ page }) => {
    await page.clock.install();
    const { me } = await payer(page);
    let late = false;
    await receipts(page, (receipt) => (late ? receipt : null));
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
    await page.clock.fastForward(181_000);
    await expect(page.getByTestId("action-error")).toContainText(/^No confirmation of the last step came from .*The last step may have gone through all the same\./, { timeout: 60_000 });
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block");
    await expect(page.locator(".progress")).not.toContainText(/failed|block \d/);
    const hash = await lastTxOf(me.address);
    await expect(page.getByTestId("tx-line").getByRole("link")).toHaveAttribute("href", `#/tx/${hash}`);
    await shot(page, "steps-no-confirmation");
    late = true;
    const n = Number((await pc.getTransactionReceipt({ hash })).blockNumber).toLocaleString("en-US");
    await expect(page.getByTestId("tx-line")).toContainText(`block ${n}`, { timeout: 60_000 });
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await expect(page.locator("main .ui-warn")).toHaveText(`It is in block ${n}. Its amount was not read.`);
    await expect(page.locator("main"), "it did go through").not.toContainText(/may have gone through|No confirmation/);
  });

  test("a receipt that comes late and says failed: the step is called failed, and nothing goes on saying that it may have gone through", async ({ page }) => {
    await page.clock.install();
    const { me } = await payer(page);
    let late = false;
    await receipts(page, (receipt) => (late ? receipt && { ...receipt, status: "0x0", logs: [] } : null));
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
    await page.clock.fastForward(181_000);
    await expect(page.getByTestId("action-error")).toContainText("No confirmation of the last step came", { timeout: 60_000 });
    late = true;
    const hash = await lastTxOf(me.address);
    const n = Number((await pc.getTransactionReceipt({ hash })).blockNumber).toLocaleString("en-US");
    await expect(page.getByTestId("action-error")).toHaveText(`This transaction is in block ${n}, marked as failed. Nothing moved in it; its fee was paid.`, { timeout: 60_000 });
    await expect(steps(page).last()).toHaveAttribute("data-state", "failed");
    await expect(steps(page).last()).toContainText(`block ${n}`);
    await expect(steps(page).last().getByRole("link")).toHaveAttribute("href", `#/tx/${hash}`);
    await expect(page.locator(".progress")).not.toContainText(/may have gone through|No confirmation/);
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await expect(page.locator(`.progress a[title="${hash}"]`)).toHaveCount(2);
    await shot(page, "steps-late-failed");
  });

  test("the handles that wait in a round are the pool's own, and none is left after the payout; asking again gives the node's block", async ({ page }) => {
    const leaver = privateKeyToAccount(generatePrivateKey());
    await giveBalance(leaver, 50n);
    await seatHouse();
    await (await as(leaver)).leave("all");
    const { id, members } = await openRound();
    await page.goto(`/#/selftest?round=${id}`);
    const rows = page.getByTestId("round-handles");
    await expect(rows).toHaveCount(members.length);
    const shown = async () => Object.fromEntries(await rows.evaluateAll((all) => all.map((e) => [(e as HTMLElement).dataset.member, [...e.querySelectorAll(".handle")].map((h) => h.getAttribute("title"))])));
    const onChain = async () => Object.fromEntries(await Promise.all(members.map(async (who) => [who, (await read(d.pool, "pendingOf", [BigInt(id), who])).filter((h: Hash) => BigInt(h) !== 0n)])));
    expect(await shown()).toEqual(await onChain());
    expect((await shown())[leaver.address], "putting in is another handle than taking out").toHaveLength(1);
    await expect(rows.first().locator(".handle")).toHaveText(/^ciphertext handle 0x[\da-f]{12}…$/);
    await noMoney(page);
    // The block: one question for each press, and the cover shows the same answer.
    const asked = questions(page);
    await page.getByTestId("ask-again").click();
    await expect(page.getByTestId("block-answered")).toBeVisible();
    const shownBlock = await page.getByTestId("block-answered").innerText();
    const given = () => asked.filter((c) => c.method === "eth_blockNumber" && c.answer).map((c) => `Block ${Number(c.answer).toLocaleString("en-US")} answered`);
    await expect.poll(given).toContain(shownBlock);
    // Both house wallets and the leaver are paid out.
    await (await as(PAYER)).finishRound();
    expect((await readRound(pc, d, id)).state).toBe("settled");
    await expect(rows.locator(".handle")).toHaveCount(0);
    await expect(rows).toHaveCount(members.length);
    expect(Object.values(await onChain()).flat()).toEqual([]);
    await expect(page.locator(".selftest li").first()).toContainText("none");
    await page.goto(`/#/selftest?round=${id + 1000}`);
    await expect(page.getByRole("heading", { name: `Round ${id + 1000} does not exist` })).toBeVisible();
    await expect(rows).toHaveCount(0);
    expect(members).toContain(HOUSE[0].address);
  });
});

test.describe("on-chain parts on the testnet", () => {
  test.skip(LOCAL, "BscScan does not have the mock chain");

  test("the cover's address and the contracts lead to BscScan, and the last block is the chain's", async ({ page }) => {
    const key = generatePrivateKey(); // empty: it only looks
    await useTestKey(page, key);
    await page.goto("/#/limits");
    const { address } = privateKeyToAccount(key);
    await expect(account(page)).toHaveAttribute("href", `https://testnet.bscscan.com/address/${address}`);
    await expect(page.getByTestId("contracts").getByRole("link")).toHaveCount(3);
    await expect(foot(page)).not.toContainText("BscScan links open outside the mixnet.");
    await expect(page.getByTestId("last-block")).toBeVisible({ timeout: 60_000 });
    const answer = await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' })).json();
    expect(Math.abs(Number(answer.result) - (await lastBlock(page)))).toBeLessThan(200);
    await noMoney(page);
  });
});
