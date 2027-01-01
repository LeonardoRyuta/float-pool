// What a form offers after something went wrong: a step that was declined, refused or lost on the way, a page loaded again in
// the middle of it, a transaction replaced in the wallet, another tab. What is sent next is what stands on the screen, or nothing.
import type { Page } from "@playwright/test";
import { exchangeRate, sharesToDollars } from "@float/core";
import { createWalletClient, http, toFunctionSelector, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, RPC, test, useTestKey } from "../fixtures";
import { as, d, dev, DOLLAR, emptyRound, giveBalance, joinAs, onLocalChain, openRound, pc, seatHouse, shot, visitor } from "../local";
import { openBalance, screens } from "../pages/cash-out";
import { go } from "../pages/entry";
import { inCorner } from "../pages/frame";
import { openRoundPage } from "../pages/round";
import { leaveAmount, openTakeOut, takeOut } from "../pages/take-out";

const nonce = (who: PrivateKeyAccount) => pc.getTransactionCount({ address: who.address });
const SLOW = { timeout: 90_000 };

/** A member with 100.00 in the pool and nothing in the open round. */
async function member(page: Page, own = false) {
  const key = generatePrivateKey();
  const me = privateKeyToAccount(key);
  await giveBalance(me, 100n);
  await seatHouse();
  let wallet: Awaited<ReturnType<typeof installInjectedWallet>> | undefined;
  await visitor(page, own ? async (p, k) => void (wallet = await installInjectedWallet(p, k)) : useTestKey, key);
  return { me, wallet: wallet! };
}
/** What this wallet has asked to take out of the open round, in dollars. */
async function asked(me: PrivateKeyAccount) {
  const { exitShareUnits } = await (await as(me)).pendingAmounts((await openRound()).id);
  return Number(sharesToDollars(exitShareUnits, await exchangeRate(pc, d.vToken))) / 1e6;
}
/** One press as soon as the button takes one; none if it does not within a few seconds. */
async function pressAgain(page: Page) {
  const button = takeOut(page);
  await page.waitForTimeout(1_500);
  const ready = (await button.isVisible()) && (await button.isEnabled());
  if (ready) await button.click();
  return ready;
}
/** Answers one question to the node in its place, as long as `on`. */
async function answer(page: Page, method: string, reply: (id: number) => object) {
  const at = { on: true };
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (!at.on || body?.method !== method) return route.fallback();
    await route.fulfill({ json: { jsonrpc: "2.0", id: body.id, ...reply(body.id) } });
  });
  return at;
}
/** The node takes the transaction; the page hears that the line broke, or nothing at all. */
async function lose(page: Page, how: "broken" | "silent" = "broken") {
  const at = { on: true, taken: 0 };
  await page.route(isRpc, async (route) => {
    if (!at.on || route.request().postDataJSON()?.method !== "eth_sendRawTransaction") return route.fallback();
    if (!at.taken++) await route.fetch();
    if (how === "broken") await route.abort();
  });
  return at;
}

test.describe("after a failure", () => {
  onLocalChain();
  test.setTimeout(400_000);

  test("take out a part, declined in the wallet: the next press asks for what is on the screen, or for nothing", async ({ page }) => {
    const { me, wallet } = await member(page, true);
    await openTakeOut(page);
    await leaveAmount(page).fill("30");
    wallet.refuses = true;
    await takeOut(page).click();
    await expect(page.getByTestId("action-error")).toHaveText("You declined it in your wallet. This step was not sent.", SLOW);
    wallet.refuses = false;
    await expect(leaveAmount(page)).toHaveValue("30");
    await expect(takeOut(page)).toHaveText("Take out 30.00 in a round");
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "take-out-declined");
    const before = await nonce(me);
    if (await pressAgain(page)) {
      await expect(page.getByTestId("leaving")).toBeVisible(SLOW);
      expect(await asked(me)).toBeCloseTo(30, 1);
      expect(await nonce(me)).toBe(before + 1);
    } else expect(await nonce(me)).toBe(before);
  });

  test("take out a part, refused before it is sent: the next press asks for what is on the screen, or for nothing", async ({ page }) => {
    const { me } = await member(page);
    await openTakeOut(page);
    await leaveAmount(page).fill("30");
    const refused = await answer(page, "eth_estimateGas", () => ({ error: { code: 3, message: "execution reverted", data: "0x" } }));
    await takeOut(page).click();
    await expect(page.getByTestId("action-error")).toBeVisible(SLOW);
    refused.on = false;
    if (await pressAgain(page)) {
      await expect(page.getByTestId("leaving")).toBeVisible(SLOW);
      expect(await asked(me)).toBeCloseTo(30, 1);
    }
  });

  test("take out a part, marked as failed in its block: back at the form, the next press sends nothing", async ({ page }) => {
    const { me } = await member(page);
    await openTakeOut(page);
    await leaveAmount(page).fill("30");
    let on = true;
    await page.route(isRpc, async (route) => {
      if (!on || route.request().postDataJSON()?.method !== "eth_getTransactionReceipt") return route.fallback();
      const reply = await (await route.fetch()).json();
      await route.fulfill({ json: { ...reply, result: reply.result && { ...reply.result, status: "0x0", logs: [] } } });
    });
    const before = await nonce(me);
    await takeOut(page).click();
    await page.getByTestId("back-to-form").click(SLOW);
    on = false;
    await expect(leaveAmount(page)).toHaveValue("");
    await expect(takeOut(page)).toBeDisabled();
    await pressAgain(page);
    await page.waitForTimeout(2_000);
    expect(await nonce(me)).toBe(before + 1);
  });

  test("take out everything: asked for by its own button, named on the one that sends, and asked for again after a decline", async ({ page }) => {
    const { me, wallet } = await member(page, true);
    await openTakeOut(page);
    await expect(takeOut(page)).toHaveText("Take out in a round");
    await expect(takeOut(page), "an empty field is no amount").toBeDisabled();
    await expect(page.getByTestId("leave-public")).toBeDisabled();
    const all = page.getByTestId("leave-everything");
    await all.click();
    await expect(takeOut(page)).toHaveText("Take out all of it in a round");
    await openBalance(page);
    await expect(takeOut(page)).toHaveText(/^Take out all (100\.00|99\.99) in a round$/);
    await expect(leaveAmount(page)).toHaveAttribute("placeholder", "everything");
    expect(await screens(page)).toBeLessThanOrEqual(1);
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "take-out-everything");
    await leaveAmount(page).fill("5");
    await expect(takeOut(page), "a typed amount takes its place").toHaveText("Take out 5.00 in a round");
    await leaveAmount(page).fill("");
    await expect(takeOut(page)).toBeDisabled();
    await all.click();
    wallet.refuses = true;
    await takeOut(page).click();
    await expect(page.getByTestId("action-error")).toBeVisible(SLOW);
    wallet.refuses = false;
    await expect(takeOut(page)).toBeDisabled();
    await all.click();
    await takeOut(page).click();
    await expect(page.getByTestId("leaving")).toBeVisible(SLOW);
    expect(await asked(me)).toBeCloseTo(100, 1);
  });

  test("take out a part, the answer lost: the next press sends nothing", async ({ page }) => {
    const { me } = await member(page);
    await openTakeOut(page);
    await leaveAmount(page).fill("30");
    const before = await nonce(me);
    const line = await lose(page);
    await takeOut(page).click();
    await expect(page.getByTestId("action-error")).toContainText("The last step may have gone through all the same.", SLOW);
    line.on = false;
    expect(await nonce(me), "it did go through").toBe(before + 1);
    await expect(leaveAmount(page)).toHaveValue("");
    await pressAgain(page);
    await page.waitForTimeout(3_000);
    expect(await nonce(me)).toBe(before + 1);
    expect(await asked(me)).toBeCloseTo(30, 1);
  });

  for (const [what, path, prepare, button] of [
    ["a payment", "#/pay", async (page: Page) => (await page.getByTestId("pay-to").fill(dev(5).address), await page.getByTestId("pay-amount").fill("10")), "pay"],
    ["a join", "#/add", (page: Page) => page.getByTestId("add-to-pool-amount").fill("10"), "add-to-pool"],
    ["a request to leave", "#/take-out", (page: Page) => leaveAmount(page).fill("10"), "leave-all"],
    ["a cash-out", "#/cash-out", (page: Page) => page.getByTestId("cash-out-amount").fill("10"), "cash-out-confirm"],
  ] as const)
    test(`${what}: loaded again before the node has answered, the page says that it may have gone through`, async ({ page }) => {
      const { me } = await member(page);
      await go(page, path);
      if (path === "#/cash-out") await openBalance(page);
      await prepare(page);
      await expect(page.getByTestId(button)).toBeEnabled();
      await page.waitForTimeout(800);
      const before = await nonce(me);
      const line = await lose(page, "silent");
      await page.getByTestId(button).click();
      await expect.poll(() => nonce(me), SLOW).toBe(before + 1);
      // Written down before the answer, not in the last moment of the page: a tab that crashes has none.
      expect(await page.evaluate(() => [...Object.keys(sessionStorage), ...Object.keys(localStorage)].filter((key) => /^float\.(lost|asked)\./.test(key)))).not.toEqual([]);
      await page.reload();
      line.on = false;
      await prepare(page);
      await expect(page.getByTestId(path === "#/pay" ? "pay-twice" : "sent-before")).toContainText("may have gone through");
      if (path !== "#/pay") await shot(page, `sent-before-${button}`);
      expect(await inCorner(page)).toEqual([]);
    });

  for (const how of ["cancelled", "sped up"] as const)
    test(`a payment ${how} in the wallet: the page does not take one transaction for the other`, async ({ page }) => {
      const { me, wallet } = await member(page, true);
      await go(page, "#/pay");
      await page.getByTestId("pay-to").fill(dev(5).address);
      await page.getByTestId("pay-amount").fill("10");
      const n = await nonce(me);
      // No block by itself: the chain of `pnpm local` makes one a second besides automine. And none with room for it, should somebody else make one.
      const every = (ms: number) => pc.request({ method: "evm_setIntervalMining", params: [ms] } as never);
      const room = (await pc.getBlock()).gasLimit;
      const blocks = (gas: bigint) => pc.request({ method: "evm_setBlockGasLimit", params: [toHex(gas)] } as never);
      await pc.request({ method: "evm_setAutomine", params: [false] } as never);
      await every(0);
      try {
        await page.getByTestId("pay").click();
        const waiting = async () => ((await pc.request({ method: "eth_getBlockByNumber", params: ["pending", true] } as never)) as any).transactions.find((t: any) => t.from === me.address.toLowerCase());
        let first: any;
        await expect.poll(async () => (first = await waiting()), SLOW).toBeTruthy();
        await blocks(30_000n);
        expect(wallet.transactions).toBe(1);
        await expect(page.getByTestId("since-sent")).toBeVisible(SLOW);
        await page.waitForTimeout(3_000); // the page has seen it waiting
        const wc = createWalletClient({ account: me, chain: pc.chain, transport: http(RPC) });
        const fees = { maxFeePerGas: BigInt(first.maxFeePerGas ?? first.gasPrice) * 3n, maxPriorityFeePerGas: BigInt(first.maxPriorityFeePerGas ?? 1_000_000_000) * 3n, nonce: n };
        await blocks(room); // room again, and this one pays more
        const second = await wc.sendTransaction(how === "cancelled" ? ({ to: me.address, value: 0n, gas: 21_000n, ...fees } as never) : ({ to: first.to, data: first.input, gas: BigInt(first.gas), ...fees } as never));
        await pc.request({ method: "evm_mine", params: [] } as never);
        await pc.request({ method: "evm_setAutomine", params: [true] } as never);
        await every(1_000);
        if (how === "cancelled") {
          await expect(page.getByTestId("action-error")).toContainText("in place of this one", SLOW);
          await shot(page, "pay-replaced");
          await expect(page.locator("main")).not.toContainText("You paid");
          await page.reload();
          await expect(page.getByTestId("pay-amount"), "nothing is waited for").toBeVisible();
          await expect(page.getByTestId("pay-twice")).toHaveCount(0);
        } else {
          await expect(page.getByTestId("sent-amount")).toContainText("10.00", SLOW);
          await expect(page.getByTestId("tx-line").getByRole("link").first()).toHaveAttribute("title", second);
          await expect(page.getByTestId("tx-line")).toContainText(/block \d/);
        }
      } finally {
        await blocks(room);
        await every(1_000);
        await pc.request({ method: "evm_setAutomine", params: [true] } as never);
      }
    });

  test("Disconnect, and the same wallet again in the same page: nothing of it is open", async ({ page }) => {
    await member(page, true);
    await go(page, "#/pay");
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText(/\d\.\d\d/, SLOW);
    await page.getByRole("button", { name: "Disconnect" }).click();
    await go(page, "#/app");
    await page.getByTestId("wallet-connect").click();
    await expect(page.getByTestId("viewer")).toBeVisible();
    await go(page, "#/pay");
    await expect(page.getByTestId("show-balance")).toBeVisible(SLOW);
    await expect(page.getByTestId("bal-pool")).toHaveCount(0);
  });

  test("a browser wallet on another network is left alone while another wallet is in use", async ({ page }) => {
    let asked = 0;
    await page.exposeFunction("floatAsked", (method: string) => void (method === "wallet_switchEthereumChain" && asked++));
    await page.addInitScript(() => {
      let inner: any;
      Object.defineProperty(window, "ethereum", { configurable: true, get: () => inner, set: (v) => {
        const request = v.request.bind(v);
        v.request = (a: any) => ((window as any).floatAsked(a.method), request(a));
        inner = v;
      } });
    });
    await installInjectedWallet(page, generatePrivateKey(), "0x1");
    await visitor(page);
    await page.waitForTimeout(3_000);
    await page.reload();
    await page.waitForTimeout(3_000);
    expect(asked).toBe(0);
  });

  test("the own amount in a round is the one that waits there, also after another tab has changed it", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await emptyRound();
    await joinAs(me, 30n);
    await visitor(page, useTestKey, key);
    await openRoundPage(page);
    await page.getByTestId("show-mine").click();
    await expect(page.getByTestId("round-headline")).toContainText("30.00", SLOW);
    const a = await as(me);
    await a.withdrawPending();
    await a.addToPool(20n * DOLLAR);
    await expect(page.getByTestId("round-page")).not.toContainText("30.00", { timeout: 30_000 });
  });

  test("a guest's join without a receipt in time: back at the form, the same amount is not one press away", async ({ page }) => {
    const privateKey = generatePrivateKey();
    const me = privateKeyToAccount(privateKey);
    await pc.request({ method: "hardhat_setBalance", params: [me.address, toHex(10n ** 18n)] } as never);
    await emptyRound();
    await joinAs(me, 900n); // and back: its dollars are private ones now
    await (await as(me)).withdrawPending();
    await seatHouse();
    await page.clock.install();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address: me.address, privateKey, label: "Guest 1" }] }));
    let held = false;
    await page.route(isRpc, async (route) => {
      if (!held || route.request().postDataJSON()?.method !== "eth_getTransactionReceipt") return route.fallback();
      const reply = await (await route.fetch()).json();
      await route.fulfill({ json: { ...reply, result: null } });
    });
    await page.goto("/#/app");
    await page.getByTestId("wallet-guest").click();
    await go(page, "#/add");
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("100");
    held = true;
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("pending-state")).toContainText("Waiting for a block", SLOW);
    await page.waitForTimeout(1_000);
    await page.clock.fastForward(181_000);
    await expect(page.getByTestId("action-error")).toBeVisible(SLOW);
    held = false;
    await page.getByTestId("back-to-form").click(SLOW);
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("");
    await expect(page.getByTestId("add-to-pool")).toBeDisabled();
  });

  test("all of the balance, while it earns: the button does not go to sleep at every read", async ({ page }) => {
    await member(page);
    const rate = toFunctionSelector("function exchangeRateCurrent()");
    const stored = toFunctionSelector("function exchangeRateStored()");
    let n = 0;
    await page.route(isRpc, async (route) => {
      const call = route.request().postDataJSON();
      if (call?.method !== "eth_call" || ![rate, stored].includes(call.params[0].data?.slice(0, 10))) return route.fallback();
      const reply = await (await route.fetch()).json();
      const now = BigInt(reply.result) - (BigInt(reply.result) * BigInt(++n % 9)) / 10_000_000n;
      await route.fulfill({ json: { ...reply, result: toHex(now, { size: 32 }) } });
    });
    await go(page, "#/pay");
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toBeVisible(SLOW);
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("100");
    await page.waitForTimeout(800);
    let asleep = 0;
    for (let i = 0; i < 150; i++) {
      if ((await page.getByTestId("pay").getAttribute("aria-disabled")) === "true") asleep++;
      await page.waitForTimeout(100);
    }
    expect(n, "the rate was read").toBeGreaterThan(2);
    expect(asleep).toBe(0);
  });
});
