// What a form offers after something went wrong: a step that was declined, refused or lost on the way, a page loaded again in
// the middle of it, a transaction replaced in the wallet, another tab. What is sent next is what stands on the screen, or nothing.
import type { Page } from "@playwright/test";
import { exchangeRate, sharesToDollars } from "@float/core";
import { createWalletClient, http, toFunctionSelector, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, RPC, test, useTestKey } from "../fixtures";
import { as, d, dev, DOLLAR, emptyRound, gas, giveBalance, joinAs, onLocalChain, openRound, PAYER, pc, seatHouse, shot, visitor } from "../local";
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
  return { me, key, wallet: wallet! };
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

  /** Every form that moves money, up to the press that sends. */
  const FORMS = {
    "a payment": { path: "#/pay", button: "pay", guard: "pay-twice", prepare: async (page: Page) => (await page.getByTestId("pay-to").fill(dev(5).address), await page.getByTestId("pay-amount").fill("10")) },
    "a join": { path: "#/add", button: "add-to-pool", guard: "sent-before", prepare: (page: Page) => page.getByTestId("add-to-pool-amount").fill("10") },
    "a request to leave": { path: "#/take-out", button: "leave-all", guard: "sent-before", prepare: (page: Page) => leaveAmount(page).fill("10") },
    "an exit in public": { path: "#/take-out", button: "leave-public-confirm", guard: "sent-before", prepare: async (page: Page) => (await leaveAmount(page).fill("10"), await page.getByTestId("leave-public").click(), void (await untilReady(page))) },
    "a cash-out": { path: "#/cash-out", button: "cash-out-confirm", guard: "sent-before", prepare: async (page: Page) => (await openBalance(page), await page.getByTestId("cash-out-amount").fill("10")) },
  } as const;
  const MAYBE = /may have gone through/;
  /** Presses what sends, twice where a warning asks for it. */
  async function send(page: Page, button: string) {
    const it = page.getByTestId(button);
    await expect(it).toBeEnabled(SLOW);
    await page.waitForTimeout(800);
    await it.click();
    if (button !== "cash-out-confirm") return;
    await page.waitForTimeout(800); // long enough for a second press to count
    if (/^Yes/.test((await it.textContent({ timeout: 500 }).catch(() => "")) ?? "")) await it.click();
  }
  for (const [what, { path, button, guard, prepare }] of Object.entries(FORMS)) {
    test(`${what}, declined in the wallet: it is not said that it may have gone through`, async ({ page }) => {
      const { me, wallet } = await member(page, true);
      await go(page, path);
      await prepare(page);
      const before = await nonce(me);
      wallet.refuses = true;
      await send(page, button);
      await expect(page.getByTestId("action-error")).toHaveText("You declined it in your wallet. This step was not sent.", SLOW);
      await expect(page.locator("main")).not.toContainText(MAYBE);
      await page.reload();
      wallet.refuses = false;
      await prepare(page);
      await page.waitForTimeout(500);
      await expect(page.getByTestId(guard)).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(MAYBE);
      expect(await nonce(me)).toBe(before);
    });

    test(`${what}: marked as failed in its block, it is not said that it may have gone through; its answer lost, it is, in another tab as well`, async ({ page, context }) => {
      const { me, key } = await member(page);
      await go(page, path);
      await prepare(page);
      let on = true;
      await page.route(isRpc, async (route) => {
        if (!on || route.request().postDataJSON()?.method !== "eth_getTransactionReceipt") return route.fallback();
        const reply = await (await route.fetch()).json();
        await route.fulfill({ json: { ...reply, result: reply.result && { ...reply.result, status: "0x0", logs: [] } } });
      });
      await send(page, button);
      await expect(page.locator("main")).toContainText(/marked as failed/, SLOW);
      await expect(page.locator("main")).not.toContainText(MAYBE);
      await expect(page.getByTestId("finish-exit"), "there is nothing to finish").toHaveCount(0);
      await shot(page, `reverted-${button}`);
      await page.reload();
      const back = page.getByTestId("back-to-form");
      await expect(back.or(page.locator("main input")).first()).toBeVisible(SLOW);
      await page.waitForTimeout(500);
      if (await back.isVisible()) await back.click();
      await prepare(page);
      await page.waitForTimeout(500);
      await expect(page.getByTestId(guard)).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(MAYBE);
      on = false;
      const before = await nonce(me);
      const line = await lose(page);
      await send(page, button);
      await expect(page.getByTestId("action-error")).toContainText("The last step may have gone through all the same.", SLOW);
      expect(await nonce(me)).toBe(before + 1);
      line.on = false;
      const other = await context.newPage();
      await visitor(other, useTestKey, key);
      await go(other, path);
      await prepare(other);
      await expect(other.getByTestId(guard)).toContainText(MAYBE);
    });
  }

  for (const [what, says] of [["a cash-out", "cash-out"], ["an exit in public", "exit in public"]] as const)
    test(`${what}, loaded again while its first step waits, and the chain refused it: "Finish it" says so, and the form does not say more`, async ({ page }) => {
      const { path, button, prepare } = FORMS[what];
      const { me } = await member(page);
      await go(page, path);
      await prepare(page);
      const how = { status: "" };
      await page.route(isRpc, async (route) => {
        if (route.request().postDataJSON()?.method !== "eth_getTransactionReceipt") return route.fallback();
        const reply = await (await route.fetch()).json();
        await route.fulfill({ json: { ...reply, result: how.status && reply.result ? { ...reply.result, status: how.status, logs: [] } : null } });
      });
      const before = await nonce(me);
      await send(page, button);
      await expect.poll(() => nonce(me), SLOW).toBe(before + 1);
      await expect(page.getByTestId("since-sent").or(page.getByTestId("pending-state")).first()).toContainText(/since it was sent|Waiting for a block/, SLOW);
      await page.reload();
      how.status = "0x0";
      await page.getByTestId("finish-exit").click(SLOW);
      await expect(page.getByTestId("action-error")).toHaveText(`The chain refused the first step of your ${says}, so nothing moved. You can start again.`, SLOW);
      await expect(page.getByTestId("finish-exit")).toHaveCount(0);
      for (const again of [false, true]) {
        if (again) await page.reload();
        await prepare(page);
        await page.waitForTimeout(500);
        await expect(page.locator("main")).not.toContainText(MAYBE);
        if (!again) {
          await shot(page, `first-step-refused-${button}`);
          expect(await inCorner(page)).toEqual([]);
        }
      }
      expect(await nonce(me)).toBe(before + 1);
    });

  /** The node knows neither the transaction nor its receipt, as after "Speed up" in a wallet: it is there under another hash. */
  async function unknown(page: Page) {
    const hide = { on: true };
    for (const method of ["eth_getTransactionReceipt", "eth_getTransactionByHash"])
      await page.route(isRpc, async (route) => {
        const body = route.request().postDataJSON();
        if (!hide.on || body?.method !== method) return route.fallback();
        await route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: null } });
      });
    return hide;
  }
  for (const [what, path, prepare, button, guard, again] of [
    ["a payment", "#/pay", async (page: Page) => (await page.getByTestId("pay-to").fill(dev(5).address), await page.getByTestId("pay-amount").fill("10")), "pay", "pay-twice", "Yes, pay again"],
    ["a join", "#/add", (page: Page) => page.getByTestId("add-to-pool-amount").fill("10"), "add-to-pool", "sent-before", "Yes, add"],
    ["a request to leave", "#/take-out", (page: Page) => leaveAmount(page).fill("10"), "leave-all", "sent-before", "Yes, take out 10.00 in a round"],
  ] as const)
    for (const end of ["the receipt comes after all", "its owner goes ahead"] as const)
      test(`${what} that the chain does not know, loaded again, "Back to the form", the same once more: asked twice, until ${end}`, async ({ page }) => {
        const { me } = await member(page);
        await go(page, path);
        await prepare(page);
        await page.waitForTimeout(800);
        const before = await nonce(me);
        const hide = await unknown(page);
        await page.getByTestId(button).click();
        await expect.poll(() => nonce(me), SLOW).toBe(before + 1);
        await expect(page.getByTestId("since-sent").or(page.getByTestId("pending-state")).first()).toContainText(/since it was sent|Waiting for a block/, SLOW);
        await page.reload();
        await expect(page.locator("main")).toContainText("was not seen in a block so far.");
        await expect(page.getByTestId("not-seen")).toHaveText("If you changed it in your wallet, it may be in a block under another hash. Look at your balance before you send it again.");
        expect(await screens(page)).toBeLessThanOrEqual(1);
        expect(await inCorner(page)).toEqual([]);
        await shot(page, `not-seen-${button}`);
        await page.getByTestId("back-to-form").click();
        await expect(page.getByTestId(button)).toBeDisabled();
        await prepare(page);
        await expect(page.getByTestId(guard)).toContainText("may have gone through");
        await expect(page.getByTestId(guard)).toContainText("Look at your balance first.");
        await page.getByTestId(button).dblclick();
        await expect(page.getByTestId(button)).toHaveText(again);
        await expect(page.getByTestId(guard)).toContainText("Press once more to go ahead.");
        expect(await inCorner(page)).toEqual([]);
        await shot(page, `asked-twice-${button}`);
        await page.waitForTimeout(1_500);
        expect(await nonce(me), "one press only asks").toBe(before + 1);
        // Another page and back, or the page loaded again: still asked.
        await go(page, "#/network"); // not /app, which leads on by itself
        await go(page, path);
        await prepare(page);
        await expect(page.getByTestId(guard)).toBeVisible();
        if (end === "its owner goes ahead") {
          await page.getByTestId(button).click();
          await expect(page.getByTestId(button)).toHaveText(again);
          expect(await nonce(me)).toBe(before + 1);
          await page.waitForTimeout(800);
          await page.getByTestId(button).click();
          await expect.poll(() => nonce(me), SLOW).toBe(before + 2);
        } else {
          hide.on = false;
          await expect(page.getByTestId(guard)).toHaveCount(0, SLOW);
          await expect(page.getByTestId(button)).toBeVisible();
          await page.reload();
          await prepare(page);
          await expect(page.getByTestId(guard)).toHaveCount(0);
        }
      });

  for (const what of ["a join", "a request to leave"] as const)
    test(`${what} whose receipt comes late says nothing about a second one whose answer was lost`, async ({ page }) => {
      const { path, button, guard, prepare } = FORMS[what];
      const { me } = await member(page);
      await go(page, path);
      await prepare(page);
      const before = await nonce(me);
      const hide = await unknown(page);
      await send(page, button);
      await expect.poll(() => nonce(me), SLOW).toBe(before + 1);
      await expect(page.getByTestId("since-sent").or(page.getByTestId("pending-state")).first()).toContainText(/since it was sent|Waiting for a block/, SLOW);
      await page.reload();
      await page.getByTestId("back-to-form").click();
      await prepare(page);
      const line = await lose(page);
      await send(page, button);
      await page.waitForTimeout(800);
      await page.getByTestId(button).click();
      await expect.poll(() => nonce(me), SLOW).toBe(before + 2);
      await expect(page.getByTestId("action-error")).toContainText(MAYBE, SLOW);
      line.on = hide.on = false;
      await page.waitForTimeout(8_000); // the first one's receipt is read
      for (let n = 0; n < 2; n++) {
        await page.reload();
        await prepare(page);
        await expect(page.getByTestId(guard)).toContainText(MAYBE);
      }
    });

  test("another tab while a payment waits for its receipt: it knows whom, and not how much", async ({ page, context }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await visitor(page, useTestKey, key);
    await go(page, "#/pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    const hide = await unknown(page);
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("since-sent")).toBeVisible(SLOW);
    const other = await context.newPage();
    await visitor(other, useTestKey, key);
    await go(other, "#/pay");
    await other.getByTestId("pay-to").fill(dev(5).address);
    await expect(other.getByTestId("pay-twice")).toContainText("may have gone through");
    await expect(other.locator("main")).not.toContainText("10.00");
    hide.on = false;
    await expect(page.getByTestId("sent-amount")).toBeVisible(SLOW);
    await expect(other.getByTestId("pay-twice")).toHaveCount(0, SLOW);
  });

  /** "Finish it" looks for the first step for a minute, which passes here at once. */
  async function lookFor(page: Page) {
    await page.clock.install();
    await page.getByTestId("finish-exit").click(SLOW);
    await expect(page.getByText("Looking for the first step on the chain").first()).toBeVisible(SLOW);
    for (let n = 0; n < 4; n++) (await page.waitForTimeout(500), await page.clock.fastForward(20_000));
  }
  test("the first step of a cash-out is not found under its hash: it is not forgotten, and whoever puts it aside is asked twice", async ({ page }) => {
    const { me } = await member(page);
    await joinAs(me, 20n);
    await (await as(me)).withdrawPending();
    await go(page, "#/cash-out");
    await openBalance(page);
    const amount = page.getByTestId("cash-out-amount");
    await amount.fill("10");
    const before = await nonce(me);
    const hide = await unknown(page);
    await page.waitForTimeout(800);
    await page.getByTestId("cash-out-confirm").click();
    await expect.poll(() => nonce(me), SLOW).toBe(before + 1);
    await expect(page.getByTestId("since-sent")).toBeVisible(SLOW);
    await page.reload();
    await lookFor(page);
    await expect(page.getByTestId("action-error")).toContainText("This page does not find the first step on the chain.", SLOW);
    await expect(page.getByTestId("finish-exit"), "still there").toBeVisible();
    expect(await screens(page)).toBeLessThanOrEqual(1);
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "first-step-not-found");
    await page.reload();
    await expect(page.getByTestId("finish-exit"), "also after a reload").toBeVisible();
    await page.getByTestId("put-aside").click();
    await openBalance(page);
    await amount.fill("5");
    await expect(page.getByTestId("sent-before")).toBeVisible();
    await page.getByTestId("cash-out-confirm").click(SLOW);
    await expect(page.getByTestId("cash-out-confirm")).toHaveText(/^Yes, (show it and )?cash out$/);
    await page.waitForTimeout(1_500);
    expect(await nonce(me)).toBe(before + 1);
    hide.on = false;
  });

  test("the first step of a cash-out under another hash, as after a change in the wallet: with that hash it is finished", async ({ page }) => {
    const { me } = await member(page);
    await joinAs(me, 20n);
    const back = await (await as(me)).withdrawPending();
    const older = await (await as(me)).cashOutRequest(5n * DOLLAR); // and finished
    await (await as(me)).cashOutFinalize(older.requestId);
    await go(page, "#/cash-out");
    await openBalance(page);
    await page.getByTestId("cash-out-amount").fill("10");
    const before = await nonce(me);
    // The wallet gives a hash, and the chain never has a transaction under it: another one has its number.
    const swallowed = await answer(page, "eth_sendRawTransaction", () => ({ result: `0x${"ab".repeat(32)}` }));
    await send(page, "cash-out-confirm");
    await expect(page.getByTestId("since-sent").or(page.getByTestId("pending-state")).first()).toContainText(/since it was sent|Waiting for a block/, SLOW);
    await page.reload();
    await lookFor(page);
    await expect(page.getByTestId("action-error")).toContainText("with that one this page can go on", SLOW);
    swallowed.on = false;
    const { sent } = await (await as(me)).cashOutRequest(10n * DOLLAR);
    const field = page.getByTestId("other-hash");
    await field.fill("0x12");
    await expect(page.getByTestId("finish-exit")).toBeDisabled();
    expect((await pc.getTransaction({ hash: sent.hash })).nonce).toBe(before);
    for (const wrong of [back.hash, older.sent.hash]) {
      await field.fill(wrong);
      await page.getByTestId("finish-exit").click(SLOW);
      await expect(page.getByTestId("action-error")).toHaveText("That transaction did not take the place of the first step of this cash-out. Nothing was sent.", SLOW);
      await expect(page.getByTestId("unfinished"), "the one that waits is not forgotten").toContainText("you asked for 10.00 U");
    }
    await field.fill(sent.hash);
    await page.getByTestId("finish-exit").click(SLOW);
    await expect(page.getByTestId("cashed-out")).toContainText("10.00", SLOW);
  });

  test("the first step of a cash-out, found after all: it is finished", async ({ page }) => {
    const { me } = await member(page);
    await joinAs(me, 20n);
    await (await as(me)).withdrawPending();
    await go(page, "#/cash-out");
    await openBalance(page);
    await page.getByTestId("cash-out-amount").fill("10");
    const before = await nonce(me);
    const hide = await unknown(page);
    await page.waitForTimeout(800);
    await page.getByTestId("cash-out-confirm").click();
    await expect.poll(() => nonce(me), SLOW).toBe(before + 1);
    await expect(page.getByTestId("since-sent")).toBeVisible(SLOW);
    await page.reload();
    await lookFor(page);
    await expect(page.getByTestId("put-aside")).toBeVisible(SLOW);
    hide.on = false;
    await page.getByTestId("finish-exit").click(SLOW);
    await expect(page.getByTestId("cashed-out")).toBeVisible(SLOW);
    expect(await nonce(me)).toBe(before + 2);
  });

  const SLOW_KEYS = 6;
  const slowKeys = (page: Page) => page.addInitScript((s) => sessionStorage.setItem("float.mockKeys", `slow:${s}`), SLOW_KEYS);
  const ready = (page: Page) => page.getByTestId("leave-public-confirm").evaluate((e) => !(e as HTMLButtonElement).disabled && e.getAttribute("aria-disabled") !== "true");
  /** Looks at the confirmation until it can be pressed: what the page says at that moment, and that it took a while. */
  async function untilReady(page: Page) {
    const started = Date.now();
    while (!(await ready(page))) {
      expect(Date.now() - started).toBeLessThan(90_000);
      await page.waitForTimeout(50);
    }
    return { after: Date.now() - started, said: await page.getByTestId("leave-public-warning").innerText(), warned: await page.getByTestId("reveal-warning").count() };
  }
  test('"All of it", then "Leave now, in public", with the balance sealed: no confirmation before the figure and the warnings stand there', async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await gas(me.address);
    await giveBalance(PAYER, 100n);
    await (await as(PAYER)).pay(me.address, 80n * DOLLAR);
    await seatHouse();
    await slowKeys(page);
    await visitor(page, useTestKey, key);
    await openTakeOut(page);
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("leave-public-confirm")).toHaveText("Reading your balance…");
    await shot(page, "leave-public-reading");
    const { after, said, warned } = await untilReady(page);
    expect(after, "the key network took its time").toBeGreaterThan(2_000);
    expect(said).toMatch(/you took out (80\.00|79\.99) U\./);
    expect(warned, "it is what this wallet was last paid").toBe(1);
    await expect(page.getByTestId("leave-public-confirm")).toHaveText("Show it anyway and leave");
    expect(await inCorner(page)).toEqual([]);

    // Paid again before the page reads its balance once more: what was named goes, and not the new money.
    await (await as(PAYER)).pay(me.address, 7n * DOLLAR);
    await untilReady(page);
    const named = await page.evaluate(() => {
      const at = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const says = at("leave-public-warning").textContent!;
      at("leave-public-confirm").click(); // in the same moment
      return Number(/out ([\d.]+) U/.exec(says)![1]);
    });
    console.log(`      named in public: ${named}`);
    await expect(page.getByTestId("left-in-public")).toBeVisible(SLOW);
    const out = Number((await page.getByTestId("left-in-public").locator('[data-money="public"]').innerText()).replace(/[^\d.]/g, ""));
    expect(Math.abs(out - named), `${named} named, ${out} out`).toBeLessThan(0.02);
  });

  test("an exit in public from a held round, its amount sealed: no confirmation before the figure stands there", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await emptyRound();
    await (await as(me)).leave("all");
    await slowKeys(page);
    await visitor(page, useTestKey, key);
    await openRoundPage(page);
    const held = page.getByTestId("round-held");
    if (!(await held.isVisible())) await page.getByTestId("close-round").click();
    await held.getByTestId("leave-public").click(SLOW);
    await expect(held.getByTestId("leave-public-confirm")).toBeDisabled();
    // This amount is not asked for again by itself: the slow key network has refused, and the page says so.
    await expect(held.getByTestId("leave-public-unread")).toContainText("did not open your amount", SLOW);
    await expect(held.getByTestId("leave-public-confirm")).toHaveText("The amount is not open");
    await expect(held.getByTestId("leave-public-confirm")).toBeDisabled();
    await page.waitForTimeout(SLOW_KEYS * 1_000);
    await held.getByTestId("leave-public-unread").getByRole("button", { name: "Try again" }).click();
    const { said } = await untilReady(page);
    expect(said).toMatch(/you took out (100\.00|99\.99) U\./);
    await shot(page, "held-leave-public");
  });

  test("an exit in public from a held round, after the same wallet has changed what waits there: the button sends what it names, or nothing", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await emptyRound();
    const elsewhere = await as(me);
    const all = (await elsewhere.balances()).shareUnits;
    await elsewhere.leave(all / 2n);
    await visitor(page, useTestKey, key);
    await openRoundPage(page);
    const held = page.getByTestId("round-held");
    if (!(await held.isVisible())) await page.getByTestId("close-round").click();
    await held.getByTestId("leave-public").click(SLOW);
    expect((await untilReady(page)).said).toMatch(/you took out (50\.00|49\.99) U\./);
    // From here on the page hears nothing until it has been pressed.
    let hear = () => {};
    const quiet = new Promise<void>((done) => (hear = done));
    await page.route(isRpc, async (route) => (await quiet, route.fallback()));
    await elsewhere.withdrawPending();
    await elsewhere.leave(all / 4n);
    const before = await nonce(me);
    await expect(page.getByTestId("leave-public-warning")).toContainText(/(50\.00|49\.99) U/);
    await page.getByTestId("leave-public-confirm").click();
    await page.waitForTimeout(300);
    hear();
    await expect(held.getByTestId("action-error")).toHaveText("There is another amount waiting in the round than this page has shown: look at it again. Nothing was sent.", SLOW);
    await expect(held.getByTestId("leave-public-warning")).toContainText(/you took out (25\.00|24\.99) U\./, SLOW);
    expect(await nonce(me)).toBe(before);
    await page.waitForTimeout(800);
    await held.getByTestId("leave-public-confirm").click(SLOW);
    await expect.poll(() => nonce(me), SLOW).toBe(before + 4);
  });

  test('the answer to "Leave now, in public" lost: the amount is gone from the form as well', async ({ page }) => {
    const { me } = await member(page);
    await openTakeOut(page);
    await leaveAmount(page).fill("30");
    await page.getByTestId("leave-public").click();
    await untilReady(page);
    const before = await nonce(me);
    const line = await lose(page);
    await page.getByTestId("leave-public-confirm").click();
    await expect(page.getByTestId("action-error")).toContainText("The last step may have gone through all the same.", SLOW);
    line.on = false;
    expect(await nonce(me)).toBe(before + 1);
    await expect(leaveAmount(page)).toHaveValue("");
    await expect(takeOut(page)).toBeDisabled();
    await pressAgain(page);
    expect(await nonce(me)).toBe(before + 1);
  });

  // "while its blocks are slow": the node keeps the page waiting for the contents of a block while the one with the other
  // transaction and two more come. Who looks for it in each new block passes over it then, and waits for ever.
  for (const [how, slow] of [["cancelled", false], ["sped up", false], ["cancelled", true], ["sped up", true]] as const)
    test(`a payment ${how} in the wallet${slow ? " while its blocks are slow" : ""}: the page does not take one transaction for the other`, async ({ page }) => {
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
        const mine = () => pc.request({ method: "evm_mine", params: [] } as never);
        let letGo = () => {};
        if (slow) {
          const held = new Promise<void>((done) => (letGo = done));
          await page.route(isRpc, async (route) => {
            const body = route.request().postDataJSON();
            if (body?.method === "eth_getBlockByNumber" && body.params[1] === true) await held;
            await route.continue().catch(() => {});
          });
          await mine(); // without room for the payment
          await page.waitForTimeout(1_000);
        }
        const wc = createWalletClient({ account: me, chain: pc.chain, transport: http(RPC) });
        const fees = { maxFeePerGas: BigInt(first.maxFeePerGas ?? first.gasPrice) * 3n, maxPriorityFeePerGas: BigInt(first.maxPriorityFeePerGas ?? 1_000_000_000) * 3n, nonce: n };
        await blocks(room); // room again, and this one pays more
        const second = await wc.sendTransaction(how === "cancelled" ? ({ to: me.address, value: 0n, gas: 21_000n, ...fees } as never) : ({ to: first.to, data: first.input, gas: BigInt(first.gas), ...fees } as never));
        await mine();
        if (slow) for (const _ of [1, 2]) (await page.waitForTimeout(700), await mine());
        letGo();
        expect((await pc.getTransactionReceipt({ hash: second })).status, "the chain has the other one").toBe("success");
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
