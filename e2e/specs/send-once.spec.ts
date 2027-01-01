// One transaction for one confirmation, on every page that sends: a key held down, Enter pressed twice, a double click, and an
// answer that was lost on the way.
import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, isRpc, test, useTestKey } from "../fixtures";
import { addToPool, as, dev, emptyRound, giveBalance, onLocalChain, openRound, PAYER, pc, seatHouse, shot, visitor } from "../local";
import { screens } from "../pages/cash-out";
import { inCorner, sidewaysScroll } from "../pages/frame";
import { go } from "../pages/entry";
import { openRoundPage, roundPage } from "../pages/round";
import { leaveAmount, openTakeOut } from "../pages/take-out";

const nonce = (address: `0x${string}`) => pc.getTransactionCount({ address });
const FRIEND = dev(5).address;

/** Every way a hurried hand presses twice, on the button that sends. */
const HANDS: Record<string, (page: Page, id: string) => Promise<void>> = {
  "Enter held down": async (page, id) => {
    await expect(page.getByTestId(id)).toBeEnabled();
    await page.getByTestId(id).focus();
    for (let n = 0; n < 5; n++) (await page.keyboard.down("Enter"), await page.waitForTimeout(250));
    await page.keyboard.up("Enter");
  },
  "Enter twice": async (page, id) => {
    await expect(page.getByTestId(id)).toBeEnabled();
    await page.getByTestId(id).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
  },
  "a double click": (page, id) => page.getByTestId(id).dblclick(),
};
const enterInField = async (page: Page, id: string) => {
  for (let n = 0; n < 3; n++) (await page.getByTestId(id).press("Enter"), await page.waitForTimeout(300));
};
/** The node takes the transaction, and the page hears nothing. `lose.on` until it is set to false. */
async function loseAnswers(page: Page) {
  const lose = { on: true, taken: 0 };
  await page.route(isRpc, async (route) => {
    if (!lose.on || route.request().postDataJSON()?.method !== "eth_sendRawTransaction") return route.continue();
    if (!lose.taken++) await route.fetch();
    await route.abort();
  });
  return lose;
}

test.describe("one transaction for one confirmation", () => {
  onLocalChain();
  test.setTimeout(400_000);

  test("Pay: held Enter, Enter twice and a double click pay once; Enter in a field sends nothing", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await visitor(page, useTestKey, key);
    for (const [name, press] of Object.entries(HANDS)) {
      await go(page, "#/pay");
      if (await page.getByTestId("pay-more").isVisible()) await page.getByTestId("pay-more").click();
      await page.getByTestId("pay-to").fill(FRIEND);
      await page.getByTestId("pay-amount").fill("5");
      const before = await nonce(me.address);
      await enterInField(page, "pay-amount");
      expect(await nonce(me.address), "Enter in a field").toBe(before);
      await press(page, "pay");
      await expect(page.getByTestId("sent-amount"), name).toContainText("5.00", { timeout: 90_000 });
      await page.waitForTimeout(1_500);
      expect(await nonce(me.address), name).toBe(before + 1);
    }
  });

  test("Pay: after an answer that was lost, the amount is gone, and a second payment to the same person asks once more and names the risk", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await visitor(page, useTestKey, key, { labels: { [FRIEND]: { label: "Ben", team: "test wallet" } } });
    await go(page, `#/pay`);
    const pay = page.getByTestId("pay");
    const lose = await loseAnswers(page);
    const before = await nonce(me.address);
    await page.getByTestId("pay-to").fill(FRIEND);
    await page.getByTestId("pay-amount").fill("10");
    await pay.click();
    await expect(page.getByTestId("action-error")).toContainText("The last step may have gone through all the same.", { timeout: 90_000 });
    expect(await nonce(me.address), "it did go through").toBe(before + 1);
    lose.on = false;
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await expect(page.getByTestId("pay-amount")).toHaveValue("");
    await expect(pay).toBeDisabled();
    const risk = page.getByTestId("pay-twice");
    await expect(risk).toHaveText("An earlier payment to Ben may have gone through. If it did, this one pays twice. Look at your balance first.");
    expect(await screens(page)).toBeLessThanOrEqual(1);
    expect(await inCorner(page)).toEqual([]);
    await shot(page, "pay-lost-answer");

    // Whoever loads the page again is told the same. A payment to somebody else is not a second one.
    await page.reload();
    await page.getByTestId("pay-to").fill(dev(6).address);
    await page.getByTestId("pay-amount").fill("10");
    await expect(pay).toHaveText("Pay");
    await expect(risk).toHaveCount(0);
    await page.getByTestId("pay-to").fill(FRIEND);
    await expect(risk).toBeVisible();
    await expect(pay).toHaveText("Pay anyway");

    // One press asks, however it is made; only the next one pays.
    for (const press of Object.values(HANDS)) {
      await page.getByTestId("pay-amount").fill("9");
      await page.getByTestId("pay-amount").fill("10"); // another amount is another question
      await press(page, "pay");
      await expect(pay).toHaveText("Yes, pay again");
      await expect(risk).toHaveText("An earlier payment to Ben may have gone through. If it did, this one pays twice. Press once more to go ahead. This cannot be undone.");
      await page.waitForTimeout(1_000);
      expect(await nonce(me.address)).toBe(before + 1);
    }
    await shot(page, "pay-lost-answer-armed");
    for (const [width, height] of [[390, 844], [1440, 900], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
      if (width > 900) expect(await screens(page), `one screen at ${width}`).toBeLessThanOrEqual(1);
    }
    expect(await inCorner(page)).toEqual([]);
    await pay.dblclick();
    await expect(page.getByTestId("sent-amount")).toContainText("You paid Ben 10.00", { timeout: 90_000 });
    expect(await nonce(me.address)).toBe(before + 2);
    // Its end was read, so the next one is an ordinary payment again.
    await page.getByTestId("pay-more").click();
    await page.getByTestId("pay-to").fill(FRIEND);
    await page.getByTestId("pay-amount").fill("1");
    await expect(pay).toHaveText("Pay");
    await expect(risk).toHaveCount(0);
  });

  test("Pay: everybody whose payment got no answer is remembered, in every tab, and forgotten once a payment to them went through", async ({ page, context }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await visitor(page, useTestKey, key);
    await go(page, "#/pay");
    const lose = await loseAnswers(page);
    const [a, b] = [dev(6).address, dev(7).address];
    const fill = async (p: Page, to: string) => (await p.getByTestId("pay-to").fill(to), await p.getByTestId("pay-amount").fill("3"));
    for (const to of [a, b]) {
      await fill(page, to);
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("action-error")).toBeVisible({ timeout: 90_000 });
      await expect(page.getByTestId("pay-twice")).toBeVisible();
    }
    lose.on = false;
    const other = await context.newPage();
    await visitor(other, useTestKey, key);
    await go(other, "#/pay");
    for (const p of [page, other])
      for (const to of [a, b]) {
        await fill(p, to);
        await expect(p.getByTestId("pay"), to).toHaveText("Pay anyway");
      }
    // Paid again on purpose, in the other tab: no question is left about that one, in either tab. The other stays.
    await other.getByTestId("pay").click();
    await expect(other.getByTestId("pay")).toHaveText("Yes, pay again");
    await other.getByTestId("pay").click();
    await expect(other.getByTestId("sent-amount")).toContainText("You paid", { timeout: 90_000 });
    await expect(page.getByTestId("pay")).toHaveText("Pay");
    await fill(page, a);
    await expect(page.getByTestId("pay")).toHaveText("Pay anyway");
  });

  test("Put money in: held Enter, Enter twice and a double click join once; Enter in the field sends nothing", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n); // so that a join is one transaction
    await visitor(page, useTestKey, key);
    await emptyRound();
    for (const [name, press] of Object.entries(HANDS)) {
      await go(page, "#/add");
      await page.getByTestId("add-to-pool-amount").fill("5");
      const before = await nonce(me.address);
      await enterInField(page, "add-to-pool-amount");
      expect(await nonce(me.address), "Enter in the field").toBe(before);
      await press(page, "add-to-pool");
      await expect(page.getByTestId("added"), name).toContainText("Your 5.00", { timeout: 90_000 });
      await page.waitForTimeout(1_500);
      expect(await nonce(me.address), name).toBe(before + 1);
    }
    await emptyRound();
  });

  test("Leave: held Enter, Enter twice and a double click ask for it once", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await visitor(page, useTestKey, key);
    for (const [name, press] of Object.entries(HANDS)) {
      await emptyRound();
      await openTakeOut(page);
      await leaveAmount(page).fill("5");
      const before = await nonce(me.address);
      await enterInField(page, "leave-amount");
      expect(await nonce(me.address), "Enter in the field").toBe(before);
      await press(page, "leave-all");
      await expect(page.getByTestId("leaving"), name).toBeVisible({ timeout: 90_000 });
      await page.waitForTimeout(1_500);
      expect(await nonce(me.address), name).toBe(before + 1);
      await page.reload();
    }
    await emptyRound();
  });

  test("Close the round: the same three hands close, settle and pay out once each", async ({ page }) => {
    const me = await visitor(page);
    for (const [name, press] of Object.entries(HANDS)) {
      await seatHouse();
      await addToPool(page, "50.00");
      const { id } = await openRound();
      await openRoundPage(page, id);
      const before = await nonce(me.address);
      await press(page, "close-round");
      await expect(roundPage(page).getByTestId("round-headline"), name).toContainText("paid out", { timeout: 120_000 });
      await page.waitForTimeout(1_500);
      expect(await nonce(me.address), `${name}: close, settle, three payouts`).toBe(before + 5);
    }
  });

  test("a press that failed is not repeated by a key still held down", async ({ page }) => {
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "50.00");
    const { id } = await openRound();
    await openRoundPage(page, id);
    let asked = 0;
    await page.route(isRpc, (route) => {
      if (!/eth_(sendRawTransaction|estimateGas)/.test(route.request().postData() ?? "")) return route.continue();
      asked++;
      const { id } = route.request().postDataJSON();
      return route.fulfill({ json: { jsonrpc: "2.0", id, error: { code: 3, message: "execution reverted" } } });
    });
    await expect(page.getByTestId("close-round")).toBeEnabled();
    await page.getByTestId("close-round").focus();
    await page.keyboard.down("Enter");
    await expect(roundPage(page).getByTestId("action-error")).toBeVisible({ timeout: 60_000 });
    const once = asked;
    for (let n = 0; n < 6; n++) (await page.waitForTimeout(300), await page.keyboard.down("Enter"));
    await page.keyboard.up("Enter");
    expect(asked, "no second try").toBe(once);
    expect((await openRound()).id).toBe(id);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await (await as(PAYER)).finishRound();
    expect(await nonce(me.address)).toBeGreaterThan(0);
  });

  test("a block that comes after the page has stopped waiting, in an action of several steps: that nothing followed is said", async ({ page }) => {
    await page.clock.install();
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "50.00");
    const { id } = await openRound();
    await openRoundPage(page, id);
    const mining = async (on: boolean) => {
      await pc.request({ method: "evm_setAutomine", params: [on] } as never);
      await pc.request({ method: "evm_setIntervalMining", params: [on ? 1000 : 0] } as never); // as test/local.ts sets it
    };
    const pending = () => pc.getTransactionCount({ address: me.address, blockTag: "pending" });
    const before = await nonce(me.address);
    await mining(false); // the node has the transaction, and no block takes it
    try {
      await page.getByTestId("close-round").click();
      await expect.poll(pending, { message: "sent", timeout: 60_000 }).toBe(before + 1);
      await page.waitForTimeout(1_000);
      await page.clock.fastForward(181_000);
      await expect(roundPage(page).getByTestId("action-error")).toContainText("No confirmation of the last step", { timeout: 60_000 });
      await expect(page.getByTestId("stopped-waiting")).toHaveCount(0);
    } finally {
      await pc.request({ method: "evm_mine", params: [] } as never);
      await mining(true);
    }
    await expect(page.getByTestId("stopped-waiting")).toHaveText("This page had stopped waiting for it, and sent nothing after it.", { timeout: 60_000 });
    await expect(roundPage(page).getByTestId("action-error")).toHaveCount(0);
    expect(await nonce(me.address), "the close, and no settlement").toBe(before + 1);
    await shot(page, "round-late-block");
    await page.getByTestId("finish-round").click();
    await expect(roundPage(page).getByTestId("round-headline")).toContainText("paid out", { timeout: 120_000 });
  });
});
