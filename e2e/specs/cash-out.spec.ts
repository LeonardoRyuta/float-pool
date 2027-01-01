// Cashing out: what is said before the press, and what arrives.
import { createWalletClient, http, parseEther, toFunctionSelector, type Address, type Hash, type Hex } from "viem";
import { abis, formatDollars, revealRisk } from "@float/core";
import { createLocalZama } from "@float/core/local";
import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, isRpc, RPC, test, useTestKey } from "../fixtures";
import { as, d, dev, DOLLAR, finish, gas, giveBalance, onLocalChain, openHistory, ownRow, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { amount, confirm, headlineHolds, openBalance, openCashOut, said, screens, usePart } from "../pages/cash-out";
import { cornerAfterScrolling } from "../pages/frame";
import { openRoundPage } from "../pages/round";
import { openWallet } from "../pages/wallet";
import { lookOutside, openOutside } from "../pages/outside";
import { openTakeOut, takeOut } from "../pages/take-out";

test.describe("cash out", () => {
  onLocalChain();

  test("cash out: the warning, both steps, and public dollars arrive", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    const me = await visitor(page, useTestKey, key);
    await openCashOut(page);
    await openBalance(page);
    await page.getByTestId("cash-out-amount").fill("901");
    await expect(page.getByTestId("cash-out-refused")).toContainText("900.00 private dollars");
    await page.getByTestId("cash-out-amount").fill("30");
    await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
    await expect(page.getByTestId("cash-out-amount")).toHaveValue("30");
    await expect(page.getByTestId("reveal-warning")).toHaveCount(0);
    await page.getByTestId("cash-out-confirm").click();
    await expect(page.getByTestId("cashed-out").locator('[data-money="public"]')).toHaveText("30.00");
    await openHistory(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("30.00");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("870.00");
    await expect(page.getByTestId("activity-row").filter({ hasText: /Asked to cash out|Cashed out/ })).toHaveCount(2);
    const out = (await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicOut", args: [me.address] })) as bigint;
    expect(out).toBe(parseEther("30"));
  });

  test("reveal guard: Ben is stopped from giving his pay away", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 80n * DOLLAR);
    const ben = await visitor(page, useTestKey, key);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer. Worth now: 80.00 U");
    await lookOutside(page, () => expect(page.locator(".worked-out .about li").first()).toContainText("nothing yet"));
    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible();
    await openRoundPage(page);
    await expect(ownRow(page)).toContainText("80.00");
    await expect(page.getByTestId("member-row").filter({ has: page.getByTestId("own-pending") }).getByTestId("moving")).toHaveText("taking out");
    await finish(page);
    await openWallet(page);
    await expect(page.getByTestId("received-amount"), "taken out").toHaveText("Received from Payer. Not all of it is in the pool any more.");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("80.00");

    await openCashOut(page);
    await openBalance(page);
    await page.getByTestId("cash-out-amount").fill("80");
    await expect(page.getByTestId("reveal-warning")).toHaveText("Cash out all of it and anyone can see this amount. It matches what you were last paid.");
    await shot(page, "reveal-warning");
    const before = await pc.getTransactionCount({ address: ben.address });
    await page.getByTestId("cash-out-confirm").click(); // the first click only arms it
    await expect(page.getByTestId("cash-out-confirm")).toHaveText("Yes, show it and cash out");
    expect(await pc.getTransactionCount({ address: ben.address })).toBe(before);

    await page.getByTestId("cash-out-amount").fill("30");
    await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
    await expect(page.getByTestId("reveal-warning")).toHaveCount(0);
    await page.getByTestId("cash-out-confirm").click();
    await expect(page.getByTestId("cashed-out")).toBeVisible();
    await openWallet(page);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("30.00");
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("50.00");
    await openOutside(page);
    await expect(page.getByTestId("worked-out")).toContainText("paid at least 30.00");
  });
});

const nonce = (address: Address) => pc.getTransactionCount({ address });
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
/** Changes the node's answer to the receipt of the transactions this page sends. `null`: there is none yet. */
async function receipts(page: Page, change: (receipt: any) => any) {
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (body?.method !== "eth_getTransactionReceipt") return route.continue();
    try {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, result: change(answer.result) } });
    } catch { /* closed */ }
  });
}
/** Private dollars in a wallet that never made any private itself: sent from one that did, so that the balance is exact. */
async function givePrivate(to: Address, units: bigint) {
  const from = dev(6);
  const wc = createWalletClient({ account: from, chain: hardhat, transport: http(RPC), pollingInterval: 100 });
  const zama = await createLocalZama(wc, { rpcUrl: RPC });
  const send = async (address: Address, abi: unknown, functionName: string, args: unknown[]) =>
    pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address, abi, functionName, args } as never) });
  await (await as(from)).getTestDollars();
  await send(d.underlying, abis.erc20, "approve", [d.dollars, parseEther("1000")]);
  await send(d.dollars, abis.wrapper, "wrap", [from.address, parseEther("1000")]);
  const sealed = (await zama.encrypt64(units, d.dollars, from.address)) as unknown as { handle: Hex; proof: Hex };
  await send(d.dollars, abis.wrapper, "confidentialTransfer", [to, sealed.handle, sealed.proof]);
}
/** The key held down: the first press and the repeats the keyboard makes of it. */
async function holdEnter(page: Page) {
  for (let n = 0; n < 4; n++) {
    await page.keyboard.down("Enter");
    await page.waitForTimeout(350); // past the moment a new warning needs, so that only the repeat itself can stop it
  }
  await page.keyboard.up("Enter");
}
/** A wallet that made 1,000.00 private and did nothing else: its balance follows from that public figure. */
async function wrappedOnly() {
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  await gas(account.address);
  await (await as(account)).getTestDollars();
  const wc = createWalletClient({ account, chain: hardhat, transport: http(RPC), pollingInterval: 100 });
  for (const [address, abi, functionName, args] of [
    [d.underlying, abis.erc20, "approve", [d.dollars, parseEther("1000")]],
    [d.dollars, abis.wrapper, "wrap", [account.address, parseEther("1000")]],
  ] as const) await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address, abi, functionName, args } as never) });
  return key;
}
/** A guest of the pool who was paid into private dollars, on /cash-out with the balance opened. */
async function paidOut(page: Page, units: bigint) {
  const key = generatePrivateKey();
  const { address } = privateKeyToAccount(key);
  await givePrivate(address, units);
  await visitor(page, useTestKey, key);
  await openCashOut(page);
  await openBalance(page);
  return address;
}

test.describe("the page of /cash-out", () => {
  onLocalChain();

  test("Ben was paid 80, takes it out in a round, types 80: one sentence, the offered part, both transactions, what arrived and what stays sealed", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key).address;
    await gas(me);
    await (await as(PAYER)).pay(me, 80n * DOLLAR);
    await visitor(page, useTestKey, key);
    await seatHouse();
    await openTakeOut(page);
    await page.getByTestId("leave-everything").click();
    await takeOut(page).click();
    await expect(page.getByTestId("leaving")).toBeVisible({ timeout: 90_000 });
    await (await as(PAYER)).finishRound();

    await openCashOut(page);
    // Sealed until its owner opens it: the figure is nowhere in the page, attributes and titles included.
    await expect(said(page)).toContainText("sealed");
    expect((await page.locator("body").innerHTML()).match(/[\s\S]{0,120}(?<![\d.])(80\.00|79\.99)[\s\S]{0,60}/g)).toBeNull(); // the head names the example of the cover picture
    await openBalance(page);
    await expect(said(page)).toHaveText(/^You have (80\.00|79\.99)U, sealed to others\.$/);
    await amount(page).fill("80");
    const warning = page.getByTestId("reveal-warning");
    await expect(warning).toHaveText("Cash out all of it and anyone can see this amount. It matches what you were last paid.");
    await expect(page.getByTestId("cash-out-warning")).toHaveCount(0);
    expect(await page.locator("[data-money]").count()).toBeLessThanOrEqual(3);

    // The figure on the button is the one core works out for the balance on the chain, not one written here.
    const balance = await (await as(privateKeyToAccount(key))).balances().then((b) => b.privateDollarUnits);
    const offered = revealRisk({ amountDollarUnits: balance, privateDollarUnits: balance, madePrivate: 0n, lastIncomingDollarUnits: 80n * DOLLAR, lastExitDollarUnits: 80n * DOLLAR })[0]!.suggestDollarUnits!;
    console.log(`      the balance is ${balance} units; offered: ${formatDollars(offered)}`);
    await expect(usePart(page)).toHaveText(`Use ${formatDollars(offered)}`);
    await expect(page.locator("main .button:not(.secondary)")).toHaveCount(1);
    await headlineHolds(page, "cash-out-warning");
    for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      expect(await screens(page), `${width}: one screen`).toBeLessThanOrEqual(1);
    }
    expect(await cornerAfterScrolling(page)).toEqual([]);
    await shot(page, "cash-out-warning");

    // Anyway: still a second press, and a double click is not that.
    const before = await nonce(me);
    await confirm(page).dblclick();
    await expect(confirm(page)).toHaveText("Yes, show it and cash out");
    await expect(page.getByText("Press once more to go ahead. This cannot be undone.")).toBeVisible();
    expect(await nonce(me)).toBe(before);
    for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      expect(await screens(page), `${width}: one screen, asked once more`).toBeLessThanOrEqual(1);
    }

    await usePart(page).click();
    await expect(amount(page)).toHaveValue(formatDollars(offered));
    await expect(warning).toHaveCount(0);
    await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
    await expect(page.getByText("Two transactions. The second one writes the amount on chain.")).toBeVisible();
    await confirm(page).dblclick(); // once

    const done = page.getByTestId("cashed-out");
    await expect(done).toContainText("public", { timeout: 90_000 });
    await expect(done.locator('[data-money="public"]')).toHaveText(formatDollars(offered));
    await expect(done).toContainText("sealed to others");
    await expect(done.locator('[data-money="mine"]')).toHaveText(formatDollars(balance - offered));
    expect(await nonce(me)).toBe(before + 2);
    const second = await lastTxOf(me);
    await expect(done.locator(`a[title="${second}"]`)).toHaveCount(1);
    await expect(page.getByTestId("tx-line")).toContainText(`block ${Number((await pc.getTransactionReceipt({ hash: second })).blockNumber).toLocaleString("en-US")}`);
    const handle = (await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [me] })) as string;
    await expect(done.getByTestId("handle")).toHaveAttribute("title", handle);
    expect((await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicOut", args: [me] })) as bigint).toBe(offered * 10n ** 12n);
    expect(await page.locator("[data-money]").count()).toBeLessThanOrEqual(3);
    await headlineHolds(page, "cashed-out");
    expect(await screens(page), "one screen").toBeLessThanOrEqual(1);
    expect(await cornerAfterScrolling(page)).toEqual([]);
    await shot(page, "cashed-out");

    await page.getByTestId("back-to-form").click();
    await expect(amount(page)).toHaveValue("");
    await expect(confirm(page)).toBeDisabled();
  });

  test("the offered part follows the balance: just under 80.00 and exactly 80.00 are not offered the same", async ({ page, browser, baseURL }) => {
    const offers: string[] = [];
    for (const units of [80n * DOLLAR - 1_600n, 80n * DOLLAR]) {
      const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 } });
      const tab = units === 80n * DOLLAR ? await context.newPage() : page;
      await paidOut(tab, units);
      await expect(said(tab)).toHaveText("You have 80.00U, sealed to others."); // both read the same
      await amount(tab).fill("80");
      const expected = revealRisk({ amountDollarUnits: units, privateDollarUnits: units, madePrivate: 0n })[0]!.suggestDollarUnits!;
      await expect(usePart(tab)).toHaveText(`Use ${formatDollars(expected)}`);
      offers.push(await usePart(tab).innerText());
      console.log(`      a balance of ${units} units: ${offers.at(-1)}`);
      await context.close();
    }
    expect(offers[0]).not.toBe(offers[1]);
  });

  test("a double click sends once; the steps of both transactions are on the page while it runs", async ({ page }) => {
    const me = await paidOut(page, 100n * DOLLAR);
    await amount(page).fill("20");
    await expect(confirm(page)).toBeEnabled();
    const before = await nonce(me);
    let held = true;
    await receipts(page, (receipt) => (held ? null : receipt));
    await confirm(page).dblclick();
    await expect(said(page)).toContainText("Cashing out 20.00");
    await expect(page.getByTestId("pending-state")).toContainText("Step 1 of 2. Waiting for a block");
    await expect(page.getByTestId("step").filter({ hasText: "Sent" })).toHaveCount(1);
    await expect(page.getByTestId("since-sent")).toBeVisible();
    await expect(amount(page)).toHaveCount(0);
    await shot(page, "cash-out-running");
    held = false;
    await expect(page.getByTestId("cashed-out")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("left-sealed")).toContainText("80.00");
    expect(await nonce(me)).toBe(before + 2);
  });

  test("the second transaction without a receipt: waiting, also after a reload with no amount kept, and a success of its own", async ({ page }) => {
    const me = await paidOut(page, 100n * DOLLAR);
    let held = false;
    let seen = 0;
    const first = new Set<string>();
    await receipts(page, (receipt) => {
      if (!receipt) return receipt;
      first.add(receipt.transactionHash);
      seen = first.size;
      return held || seen > 1 ? null : receipt;
    });
    await amount(page).fill("20");
    await confirm(page).click();
    await expect.poll(() => seen, { timeout: 90_000 }).toBe(2);
    const second = await lastTxOf(me);
    await page.reload();
    await expect(said(page)).toHaveText("A cash-out was not seen in a block so far.");
    await expect(page.getByTestId("finish-exit"), "it is not offered to send it again").toHaveCount(0);
    await expect(page.locator(`main a[title="${second}"]`)).toHaveCount(1);
    const kept = await page.evaluate(() => Object.entries(sessionStorage).find(([k]) => k.startsWith("float.sent."))![1]);
    expect(JSON.parse(kept)).toEqual({ hash: second, what: "cashOut", last: true });
    await shot(page, "cash-out-waiting");
    await page.unrouteAll();
    await expect(said(page)).toHaveText("Your cash-out is in a block", { timeout: 90_000 });
    await expect(page.getByText(/Its amount was not read\./)).toBeVisible();
    await shot(page, "cash-out-late");
    await page.getByTestId("back-to-form").click();
    await expect(amount(page)).toHaveValue("");
    await expect(page.getByTestId("unfinished")).toHaveCount(0);
    await page.evaluate(() => void (location.hash = "#/pay"));
    await expect(page.getByTestId("unfinished-reminder")).toHaveCount(0);
  });

  test("a first step alone is picked up from any page, finished there, and shows what arrived", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key).address;
    await gas(me);
    await givePrivate(me, 100n * DOLLAR);
    const sent = await (await as(privateKeyToAccount(key))).cashOutRequest(30n * DOLLAR);
    await visitor(page, useTestKey, key);
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k!, v!),
      [`float.member.31337.${d.pool}.${me}`.toLowerCase(), JSON.stringify({ unfinished: { kind: "cashOut", tx: sent.sent.hash, dollarUnits: String(30n * DOLLAR) } })] as const,
    );
    await page.reload();
    await page.evaluate(() => void (location.hash = "#/pay"));
    await page.getByTestId("unfinished-reminder").getByRole("link", { name: "Finish it" }).click();
    await expect(page.getByTestId("unfinished")).toContainText("Your cash-out may not be finished: you asked for 30.00 U.");
    await expect(amount(page), "no second one before this one").toHaveCount(0);
    await shot(page, "cash-out-unfinished");
    await page.getByTestId("finish-exit").click();
    await expect(page.getByTestId("cashed-out").locator('[data-money="public"]')).toHaveText("30.00", { timeout: 90_000 });
    await openBalance(page);
    await expect(page.getByTestId("left-sealed")).toContainText("70.00");
  });

  test("the second transaction failed: it says so, and nothing is claimed", async ({ page }) => {
    await paidOut(page, 100n * DOLLAR);
    const first = new Set<string>();
    await receipts(page, (receipt) => {
      if (!receipt) return receipt;
      first.add(receipt.transactionHash);
      return first.size > 1 && receipt.transactionHash === [...first][1] ? { ...receipt, status: "0x0", logs: [] } : receipt;
    });
    await amount(page).fill("20");
    await confirm(page).click();
    await expect(said(page)).toHaveText("The cash-out failed.", { timeout: 90_000 });
    await expect(page.locator("main")).toContainText("marked as failed. Nothing moved in it; its fee was paid.");
    await expect(page.getByTestId("cashed-out")).toHaveCount(0);
    await shot(page, "cash-out-failed");
  });

  test("Enter in the field sends nothing, held or twice; a press before the warning has stood, and a changed amount, start again", async ({ page }) => {
    const me = await paidOut(page, 100n * DOLLAR);
    const before = await nonce(me);
    for (const [typed, says] of [["100", "Cash out anyway"], ["20", "Cash out"]] as const) {
      await amount(page).fill(typed);
      await expect(confirm(page)).toHaveText(says);
      await expect(confirm(page)).toBeEnabled();
      await amount(page).focus();
      await holdEnter(page);
      await amount(page).press("Enter");
      await amount(page).press("Enter");
      await expect(confirm(page), "Enter in the field is no press of the button").toHaveText(says);
    }

    // Typed and pressed at once, before what it gives away has stood on the page: ignored.
    await page.evaluate(async () => {
      const field = document.querySelector<HTMLInputElement>('[data-testid="cash-out-amount"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "30");
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      document.querySelector<HTMLButtonElement>('[data-testid="cash-out-confirm"]')!.click();
    });
    await page.waitForTimeout(1_500);
    expect(await nonce(me)).toBe(before);

    // Armed, then another amount: not armed any more, also back on the first.
    await amount(page).fill("100");
    await confirm(page).click();
    await expect(confirm(page)).toHaveText("Yes, show it and cash out");
    await amount(page).fill("99");
    await amount(page).fill("100");
    await expect(confirm(page)).toHaveText("Cash out anyway");

    // Held on the button itself: it arms, and its repeats confirm nothing.
    await expect(confirm(page)).toBeEnabled();
    await confirm(page).focus();
    await holdEnter(page);
    await expect(confirm(page)).toHaveText("Yes, show it and cash out");
    await page.waitForTimeout(1_500);
    expect(await nonce(me)).toBe(before);

    // A second, separate press sends once: two transactions. From another page and back, so that nothing is armed.
    await openWallet(page);
    await openCashOut(page);
    await amount(page).fill("100");
    await confirm(page).click();
    await confirm(page).click();
    await expect(page.getByTestId("cashed-out")).toBeVisible({ timeout: 90_000 });
    expect(await nonce(me)).toBe(before + 2);
  });

  test("the offered part, taken by keyboard: the focus goes to the amount, and the next Tab is its button; a guest's balance is not called sealed to others", async ({ page }) => {
    await paidOut(page, 80n * DOLLAR);
    await amount(page).fill("80");
    await expect(usePart(page)).toBeVisible();
    await usePart(page).focus();
    await page.keyboard.press("Enter");
    await expect(amount(page)).toBeFocused();
    await expect(amount(page)).not.toHaveValue("80");
    await expect(page.locator("main")).toContainText("sealed to others");
    await page.keyboard.press("Tab");
    await expect(confirm(page)).toBeFocused();

    const privateKey = generatePrivateKey();
    const { address } = privateKeyToAccount(privateKey);
    await giveBalance(privateKeyToAccount(privateKey), 20n);
    const guest = await page.context().browser()!.newContext({ baseURL: new URL(page.url()).origin, serviceWorkers: "block" });
    const theirs = await guest.newPage();
    await theirs.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address, privateKey, label: "Guest 1" }] }));
    await theirs.goto(`/?guest=${address}#/cash-out`);
    await expect(theirs.getByTestId("viewer")).toHaveText("Guest 1");
    await openBalance(theirs);
    await expect(theirs.locator("main [data-money]").first()).toBeVisible({ timeout: 60_000 });
    await expect(theirs.locator("main"), "its key is published").not.toContainText("sealed to others");
    await guest.close();
  });

  test("a payment that cannot be read is said before the press, and asks for the second one", async ({ page }) => {
    const key = generatePrivateKey();
    const account = privateKeyToAccount(key);
    await giveBalance(PAYER, 100n);
    await giveBalance(account, 100n);
    await (await as(PAYER)).pay(account.address, 80n * DOLLAR);
    const receivedAt = toFunctionSelector("receivedAt(address,uint256)").slice(2);
    await page.route(isRpc, (route) => ((route.request().postData() ?? "").includes(receivedAt) ? route.abort("connectionreset") : route.fallback()));
    await visitor(page, useTestKey, key);
    await openCashOut(page);
    await openBalance(page);
    await amount(page).fill("80");
    await expect(page.getByTestId("reveal-warning")).toHaveText("This page could not read your last payment, so it cannot tell what this cash-out would show.", { timeout: 90_000 });
    await expect(usePart(page), "no smaller amount is called safe").toHaveCount(0);
    await expect(confirm(page)).toHaveText("Cash out anyway");
    const before = await nonce(account.address);
    await confirm(page).click();
    await expect(confirm(page)).toHaveText("Yes, show it and cash out");
    expect(await nonce(account.address)).toBe(before);
    await shot(page, "cash-out-unread-payment");

    await openTakeOut(page);
    await page.getByTestId("leave-amount").fill("40");
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("reveal-warning")).toHaveText("This page could not read your last payment, so it cannot tell what leaving in public would show.", { timeout: 90_000 });
    await expect(page.getByTestId("leave-public-confirm")).toHaveText("Show it anyway and leave");
  });

  test("nothing is called reading or sealed that is not; a finish that finds it done says so", async ({ page }) => {
    const key = await wrappedOnly();
    const me = privateKeyToAccount(key).address;
    await visitor(page, useTestKey, key);
    await openCashOut(page);
    await amount(page).fill("20");
    await expect(confirm(page)).toHaveText("Cash out");
    await openBalance(page);
    await expect(said(page)).toHaveText("You have 1000.00U in private dollars.");

    // Both steps taken, and this browser still holds the first as unfinished: the answer to the second never came.
    const wallet = await as(privateKeyToAccount(key));
    const { sent, requestId } = await wallet.cashOutRequest(30n * DOLLAR);
    await wallet.cashOutFinalize(requestId);
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k!, v!),
      [`float.member.31337.${d.pool}.${me}`.toLowerCase(), JSON.stringify({ unfinished: { kind: "cashOut", tx: sent.hash, dollarUnits: String(30n * DOLLAR) } })] as const,
    );
    await page.reload();
    await openCashOut(page).catch(() => {});
    const before = await nonce(me);
    await page.getByTestId("finish-exit").click();
    await expect(said(page)).toHaveText("That cash-out had already gone through.", { timeout: 90_000 });
    await expect(page.getByTestId("already-done")).toHaveText("Nothing was sent now.");
    expect(await nonce(me)).toBe(before);
  });
});
