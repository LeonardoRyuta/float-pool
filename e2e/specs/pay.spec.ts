// Paying somebody: the form, what it refuses, and a guest who pays at once.
import type { Locator, Page } from "@playwright/test";
import { abis, sharesToDollars, exchangeRate, type Address, type Hash } from "@float/core";
import { parseEventLogs, zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, test, useTestKey } from "../fixtures";
import { addToPool, as, d, dev, DOLLAR, finish, gas, giveBalance, HOUSE, joinAs, onLocalChain, openRound, ownRow, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { cornerAfterScrolling, inCorner, menu, sidewaysScroll, steps, viewer } from "../pages/frame";
import { openOutside } from "../pages/outside";
import { fillPay, openOnPay, openPay, said } from "../pages/pay";
import { closeCard } from "../pages/tx";

/** Both forms, for as long as /app has one. */
const FORMS = [
  { on: "/app", form: ".actions", open: async (page: Page) => void (await page.evaluate(() => void (location.hash = "#/app")), await tab(page, "pay")) },
  { on: "/pay", form: ".pay-form", open: (page: Page) => openPay(page) },
];

test.describe("pay", () => {
  onLocalChain();

  test("own pending: your row is opened, too much is refused before sending", async ({ page }) => {
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await expect(ownRow(page)).toContainText("Your 100.00");
    await expect(page.locator(".round").first().getByTestId("member-row").getByTestId("sealed-amount").filter({ hasText: "sealed" })).toHaveCount(2);
    await finish(page);

    const sent = () => pc.getTransactionCount({ address: me.address });
    const before = await sent();
    // First without having opened the balance: the check decrypts it.
    for (const { open } of FORMS) {
      await open(page);
      await fillPay(page, dev(5).address, "150");
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("action-error")).toContainText("Cannot pay 150.00: the pool balance is 100.00. Nothing was sent.");
    }
    // Then with it open: the form refuses at once.
    await page.getByTestId("show-balance").click();
    for (const { open } of [...FORMS].reverse()) {
      await open(page);
      await fillPay(page, dev(5).address, "150");
      await expect(page.getByTestId("pay-refused")).toContainText("Your pool balance is 100.00");
      await expect(page.getByTestId("pay")).toBeDisabled();
    }
    await page.evaluate(() => void (location.hash = "#/app"));
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("900");
    await expect(page.getByTestId("whole-amount-warning")).toBeVisible();
    await page.getByTestId("add-to-pool-amount").fill("950");
    await expect(page.getByTestId("add-refused")).toContainText("You have 900.00 private dollars");
    expect(await sent()).toBe(before);

    for (const { open, form } of FORMS) {
      await open(page);
      await page.getByTestId("pay-amount").fill("10");
      for (const notAWallet of [d.pool, d.dollars, d.shares, d.vToken, d.underlying, zeroAddress]) {
        await page.getByTestId("pay-to").fill(dev(5).address);
        await expect(page.getByTestId("pay")).toBeEnabled();
        await page.getByTestId("pay-to").fill(notAWallet);
        await expect(page.locator(form)).toContainText("That is not a person's wallet");
        await expect(page.getByTestId("pay")).toBeDisabled();
      }
    }
    await FORMS[0]!.open(page);
    await fillPay(page, dev(5).address, "10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toContainText("Sent 10.00");
  });

  for (const { on, form, open } of FORMS)
  test(`P2-4, ${on}: an amount or address the form refuses is explained`, async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await open(page);
    for (const wrong of ["0", "-5", "abc", "1e3", "100.001", "1,000", ".5"]) {
      await page.getByTestId("pay-amount").fill(wrong);
      await expect(page.getByTestId("amount-hint"), wrong).toContainText("Type an amount above zero");
    }
    for (const long of ["1000000000", "99999999999999999999", "1000000000.50"]) {
      await page.getByTestId("pay-amount").fill(long);
      await expect(page.getByTestId("amount-hint"), long).toHaveText("This field takes at most nine digits before the point.");
      await expect(page.getByTestId("pay")).toBeDisabled();
    }
    await page.getByTestId("pay-amount").fill("5.5");
    await expect(page.getByTestId("amount-hint")).toHaveCount(0);
    const good = HOUSE[0].address;
    await page.getByTestId("pay-to").fill(good.replace(/[a-f]/, (c) => c.toUpperCase()));
    await expect(page.locator(form)).toContainText("This address has a typo");
    await page.getByTestId("pay-to").fill(good.slice(0, -1));
    await expect(page.locator(form)).toContainText("That is not a complete address");
    await page.getByTestId("pay-to").fill(good);
    await expect(page.getByTestId("pay")).toBeEnabled();
  });

  for (const { on, form } of FORMS)
  test(`${on}: a guest whose pool balance is empty: the form says why, and nothing is sent`, async ({ page }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    const account = privateKeyToAccount(guests[0]!.privateKey);
    await giveBalance(account, 50n);
    await (await as(account)).leave("all");
    for (const who of HOUSE) await joinAs(who, 40n);
    await (await as(PAYER)).finishRound();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto(`/?guest=${account.address}#${on}`);
    await expect(page.getByTestId("pay-first")).toHaveText("Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent.");
    const sent = await pc.getTransactionCount({ address: account.address });
    await page.getByTestId("pay").click();
    await expect(page.locator(form).getByTestId("action-error")).toHaveText("Cannot pay 10.00: the pool balance is 0.00. Nothing was sent.");
    expect(await pc.getTransactionCount({ address: account.address })).toBe(sent);
    await expect(page.getByTestId("paid-who")).toHaveCount(0);
  });

  test("a guest at 390 px: from the entry to a sent payment in three presses, and on to the person paid", async ({ page, context }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    for (const g of guests) await giveBalance(privateKeyToAccount(g.privateKey), 50n); // the wallet is drawn by lot
    await page.setViewportSize({ width: 390, height: 844 });
    await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto("/#/app");
    await page.getByTestId("wallet-guest").click(); // 1
    await menu(page).getByRole("link", { name: "Pay", exact: true }).click(); // 2
    await expect(page.getByTestId("viewer-note")).toHaveText("its key is published");
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await expect(page.getByTestId("pay"), "without scrolling").toBeInViewport({ ratio: 1 });
    const other = (await viewer(page).innerText()) === "Guest 1" ? guests[1]! : guests[0]!;
    await expect(page.getByTestId("pay-address"), "the whole address, without a pointer").toHaveText(other.address);
    await shot(page, "pay-guest-390");
    await page.getByTestId("pay").click(); // 3
    await expect(page.getByTestId("sent-amount")).toHaveText(/^You paid Guest [12] 10\.00U$/);
    await expect(page.getByTestId("paid-who")).toBeInViewport({ ratio: 1 });
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await expect(page.getByTestId("tx-line")).toContainText(/block \d/);
    await shot(page, "paid-guest-390");
    const [payee] = await Promise.all([context.waitForEvent("page"), page.getByTestId("see-as-payee").click()]);
    await payee.setViewportSize({ width: 390, height: 844 });
    await expect(payee.getByTestId("received-amount")).toHaveText(/^Received from Guest [12]\. Worth now: 10\.00U$/);
    expect(await sidewaysScroll(payee)).toBeLessThanOrEqual(0);
    await shot(payee, "received-guest-390");
  });

  test("a guest pays another guest and sees it as the person paid", async ({ page, context }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    await giveBalance(privateKeyToAccount(guests[0]!.privateKey), 50n);
    await gas(guests[1]!.address);
    await seatHouse();
    await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto(`/?guest=${guests[0]!.address}#/pay`);
    await expect(viewer(page)).toHaveText("Guest 1");
    // This wallet already holds money, and paying needs no round: the form for it is filled in.
    await expect(page.getByTestId("pay-first")).toBeVisible();
    await expect(page.getByTestId("pay-to")).toHaveValue("Guest 2");
    await expect(page.locator('.field code[title]')).toHaveAttribute("title", guests[1]!.address);
    await expect(page.getByTestId("pay-amount")).toHaveValue("10");
    // At the size of a small laptop the first step is in view, and it is the only main button.
    await page.setViewportSize({ width: 1366, height: 768 });
    const pay = (await page.getByTestId("pay").boundingBox())!;
    expect(pay.y + pay.height).toBeLessThanOrEqual(768);
    const main = page.locator("main .button:not(.secondary):visible");
    await expect(main).toHaveText(["Pay"]);
    await shot(page, "guest-first-step");
    // One press sends it, with no round involved.
    const { id, members } = await openRound();
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toHaveText("You paid Guest 2 10.00U");
    expect(await openRound()).toMatchObject({ id, members });
    // One more shows who can open it.
    await expect(main).toHaveText(["Who can open this?"]);
    await expect(page.getByTestId("paid-who")).toBeInViewport({ ratio: 1 });
    await page.getByTestId("paid-who").click();
    await expect(page).toHaveURL(/#\/tx\/0x[\da-f]{64}\?who=1$/);
    for (const g of guests) await expect(page.locator(`[data-testid=who-row][data-address="${g.address}" i]`).getByTestId("who-answer")).toHaveText("yes");
    await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await closeCard(page);
    // The person paid: their own page, with the amount and no button to find.
    await expect(page.getByTestId("sent-amount"), "the result is there again").toBeVisible();
    const [payee] = await Promise.all([context.waitForEvent("page"), page.getByTestId("see-as-payee").click()]);
    await expect(viewer(payee)).toHaveText("Guest 2");
    await expect(payee).toHaveURL(/#\/received$/);
    await expect(payee.getByTestId("received-amount")).toHaveText("Received from Guest 1. Worth now: 10.00U");
    await expect(payee.getByTestId("show-balance")).toHaveCount(0);
    await payee.getByText("What you can do with it").click();
    await expect(payee.getByTestId("paid-can-do")).toContainText("What you cash out, anyone can read.");
    await shot(payee, "payee-arrival");
    await expect(viewer(page), "the first tab stays who it was").toHaveText("Guest 1");
    // Another address can be typed, and one press brings the guest wallet back.
    await page.getByTestId("pay-more").click();
    await page.getByTestId("pay-to").fill("");
    await page.getByTestId("pay-another-guest").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("Guest 2");
    await expect(page.getByTestId("pay-another-guest")).toHaveCount(0);
  });

  test("on /app: a guest pays another guest and sees it as the person paid", async ({ page, context }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    await giveBalance(privateKeyToAccount(guests[0]!.privateKey), 50n);
    await gas(guests[1]!.address);
    await seatHouse();
    await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto(`/?guest=${guests[0]!.address}#/app`);
    await expect(page.getByTestId("signer-address")).toHaveText(guests[0]!.address);
    // This wallet already holds money, and paying needs no round: the form for it is filled in. Nothing to close in a round it is not in.
    await expect(page.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pay-first")).toBeVisible();
    await expect(page.getByTestId("pay-to")).toHaveValue(guests[1]!.address);
    await expect(page.locator(".field", { has: page.getByTestId("pay-to") })).toContainText("To: Guest 2");
    await expect(page.getByTestId("pay-amount")).toHaveValue("10");
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("100"); // one tab away
    await expect(page.locator(".rail")).toHaveCount(0);
    await expect(page.getByTestId("close-round")).toHaveCount(0);
    // design-15: at the size of a small laptop the first step is in view, and it is the only main button.
    await page.setViewportSize({ width: 1366, height: 768 });
    const pay = (await page.getByTestId("pay").boundingBox())!;
    expect(pay.y + pay.height).toBeLessThanOrEqual(768);
    const main = page.locator(".you .button:not(.secondary):visible");
    await expect(main).toHaveText(["Pay"]);
    await shot(page, "app-guest-first-step");
    // One press sends it, with no round involved.
    const { id, members } = await openRound();
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toHaveText("Sent 10.00 U to Guest 2");
    expect(await openRound()).toMatchObject({ id, members });
    // One more shows who can open it.
    await expect(main).toHaveText(["Who can open this?"]);
    await expect(page.getByTestId("paid-who")).toBeInViewport({ ratio: 1 });
    await page.getByTestId("paid-who").click();
    for (const g of guests) await expect(page.locator(`[data-testid=who-row][data-address="${g.address}" i]`).getByTestId("who-answer")).toHaveText("yes");
    await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await closeCard(page);
    // Another address can be typed, and one press brings the guest wallet back.
    await page.getByTestId("pay-to").fill("");
    await page.getByTestId("pay-another-guest").click();
    await expect(page.getByTestId("pay-to")).toHaveValue(guests[1]!.address);
    await expect(page.getByTestId("pay-another-guest")).toHaveCount(0);
    const [payee] = await Promise.all([context.waitForEvent("page"), page.getByTestId("see-as-payee").click()]);
    await expect(payee.getByTestId("signer-address")).toHaveText(guests[1]!.address);
    // No button to find, no first steps: what arrived comes first, then what to do with it.
    await expect(payee.getByTestId("received-reading").or(payee.getByTestId("received-amount")).first()).toBeVisible();
    await expect(payee.getByTestId("received-amount")).toHaveText("Received from Guest 1. Worth now: 10.00 U");
    await expect(payee.getByTestId("paid-can-do")).toContainText("What you cash out, anyone can read.");
    await expect(payee.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
    for (const id of ["rail-step-1", "first-step", "show-balance"]) await expect(payee.getByTestId(id), id).toHaveCount(0);
    expect((await payee.getByTestId("received-amount").boundingBox())!.y).toBeLessThan((await payee.getByTestId("bal-lead").boundingBox())!.y);
    await shot(payee, "app-payee-arrival");
    await expect(page.getByTestId("signer-address"), "the first tab stays who it was").toHaveText(guests[0]!.address);
  });

  for (const [width, height] of [[1366, 768], [390, 844]] as const)
    test(`a guest's sealed balance and next step share the first screen at ${width} x ${height}, and the strip covers no field`, async ({ page, browser, baseURL }) => {
      const phone = width < 900;
      const privateKey = generatePrivateKey();
      const { address } = privateKeyToAccount(privateKey);
      await giveBalance(privateKeyToAccount(privateKey), 100n);
      await seatHouse();
      await page.setViewportSize({ width, height });
      await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address, privateKey, label: "Guest 1" }] }));
      await page.goto("/#/app");
      await page.getByTestId("wallet-guest").click();
      await expect(page.getByTestId("signer-address")).toHaveText(address);
      const asOnTestnet = (page: Page) => page.addStyleTag({ content: '[data-testid="local-mock-badge"] { display: none !important; }' }); // only a local build has this line
      await asOnTestnet(page);

      /** Nothing scrolled. */
      const onFirstScreen = async (says: string, parts: Record<string, Locator>, on = page) => {
        const end = height;
        expect(await on.evaluate(() => scrollY)).toBe(0);
        for (const [name, part] of Object.entries(parts)) {
          const { y, height: h } = (await part.boundingBox())!;
          console.log(`      ${width} x ${height}, ${says}: ${name} at y ${Math.round(y)} to ${Math.round(y + h)} of ${Math.round(end)}`);
          expect(y, name).toBeGreaterThanOrEqual(0);
          expect(y + h, name).toBeLessThanOrEqual(end);
        }
        expect(await on.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "no sideways scroll").toBe(0);
      };
      const sealed = page.locator("#balance").getByTestId("sealed-amount");
      const show = page.getByTestId("show-balance");
      await expect(page.getByTestId("pay-first")).toBeVisible();
      await expect(show).toBeVisible();
      await expect(page.locator(".rail")).toHaveCount(0);
      expect((await page.getByTestId("guest-note").boundingBox())!.height, "one line, three on a phone").toBeLessThan(phone ? 66 : 30);
      expect(await page.getByTestId("guest-note").evaluate((e) => parseFloat(getComputedStyle(e).fontSize)), "readable").toBeGreaterThanOrEqual(16);
      await onFirstScreen("a guest not in the round", { sealed, "Show my balance": show, Pay: page.getByTestId("pay") });
      const noRoundFirst = async (on: Page) => {
        await expect(on.getByTestId("next-step")).toHaveCount(0);
        await expect(on.getByText("Start here: join")).toHaveCount(0);
        for (const button of await on.getByTestId("finish-round").all()) await expect(button).not.toBeInViewport();
      };
      await noRoundFirst(page);
      await shot(page, `w7-guest-new-${width}`);

      const other = generatePrivateKey();
      const guests = [{ address, privateKey, label: "Guest 1" }, { address: privateKeyToAccount(other).address, privateKey: other, label: "Guest 2" }];
      /** Another visitor, with the same wallet. */
      const visit = async () => {
        const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width, height } });
        const later = await context.newPage();
        await later.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
        await later.goto(`/?guest=${address}#/app`);
        await asOnTestnet(later);
        await expect(later.getByTestId("pay-first")).toBeVisible();
        return { context, later };
      };
      /** One press pays; the button to press next is then whole on the screen, with nothing over it and nobody scrolling. */
      const payAndSeeWho = async (on: Page, says: string) => {
        await on.getByTestId("pay").click();
        await expect(on.getByTestId("sent-amount")).toHaveText("Sent 10.00 U to Guest 2");
        const who = on.getByTestId("paid-who");
        await expect(who).toBeVisible();
        await on.waitForTimeout(1_500); // the balance and the rounds are read again
        const end = height;
        const { x, y, width: w, height: h } = (await who.boundingBox())!;
        console.log(`      ${width} x ${height}, ${says}, after paying: Who can open this? at y ${Math.round(y)} to ${Math.round(y + h)} of ${Math.round(end)}`);
        expect(y, says).toBeGreaterThanOrEqual(0);
        expect(y + h, says).toBeLessThanOrEqual(end);
        const corners = [[x + 8, y + 8], [x + w - 8, y + 8], [x + 8, y + h - 8], [x + w - 8, y + h - 8]];
        expect(await on.evaluate((points) => points.map(([px, py]) => document.elementFromPoint(px!, py!)?.closest("button")?.dataset.testid), corners), "nothing covers it").toEqual(Array(4).fill("paid-who"));
        await expect(on.getByTestId("sent-amount")).toBeInViewport({ ratio: 1 });
        await shot(on, `n2-after-pay-${says.includes("left") ? "in" : "out"}-${width}`);
        await on.mouse.click(x + w / 2, y + h / 2);
        await expect(on.getByTestId("who-can-open")).toHaveAttribute("aria-expanded", "true");
        await on.getByTestId("explorer-card").getByRole("button", { name: "Close", exact: true }).click();
      };
      const outside = await visit();
      await payAndSeeWho(outside.later, "a guest not in the round");
      await outside.context.close();

      await tab(page, "add");
      await page.getByTestId("add-to-pool").click();
      await expect(page.getByTestId("added")).toBeVisible();

      // The next visitor gets the same wallet, which this one has left in the round: the same first screen, and the button on the round's card.
      const { context, later } = await visit();
      await expect(later.getByTestId("finish-round")).toBeVisible();
      await onFirstScreen("a guest whom an earlier visitor left in the round", { sealed: later.locator("#balance").getByTestId("sealed-amount"), "Show my balance": later.getByTestId("show-balance"), Pay: later.getByTestId("pay") }, later);
      await noRoundFirst(later);
      await payAndSeeWho(later, "a guest whom an earlier visitor left in the round");
      await later.evaluate(() => scrollTo(0, 0));
      await expect(later.getByTestId("round-status").first()).toContainText("Once it closes, nobody can take their part back.");
      await shot(later, `n2-guest-left-in-${width}`);
      await context.close();
      await page.reload();
      await page.getByTestId("wallet-guest").or(page.getByTestId("signer-address")).first().waitFor();
      if (await page.getByTestId("wallet-guest").isVisible()) await page.getByTestId("wallet-guest").click();
      await asOnTestnet(page);
      const next = page.getByTestId("next-step");
      await expect(next).toContainText("Next: finish it.");
      await expect(show).toBeVisible();
      await openOutside(page);
      await expect(page.getByTestId("outsider-public").locator(".outside-wallets li", { has: page.locator(".tag-you") }), "their own line, and only that").toHaveCount(1);
      const contrast = await page.getByTestId("outsider-public").locator(".tag-you").evaluate((e) => {
        const light = (colour: string) => {
          const [r, g, b] = colour.match(/[\d.]+/g)!.map((v) => (+v / 255 <= 0.04045 ? +v / 255 / 12.92 : ((+v / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05;
        };
        const { color, backgroundColor } = getComputedStyle(e);
        const [x, y] = [light(color), light(backgroundColor)];
        return Math.max(x, y) / Math.min(x, y);
      });
      console.log(`      contrast of the outsider's "you" tag: ${contrast.toFixed(2)}`);
      expect(contrast, "the tag's words against its colour").toBeGreaterThanOrEqual(4.5);
      await page.goBack();
      await expect(show).toBeVisible();
      await onFirstScreen("a guest in the round", { "Finish this round": page.getByTestId("next-finish"), sealed, "Show my balance": show });
      await expect(next.locator(".next-detail"), "the whole sentence is there to read").toBeInViewport({ ratio: 1 });
      await shot(page, `w7-guest-in-${width}`);

      // At every scroll position, with each form open.
      for (const form of ["add", "pay", "leave"] as const) {
        await page.evaluate(() => scrollTo(0, 0));
        await tab(page, form);
        const seen = await page.evaluate(async () => {
          const seen = { stays: 0, tallest: 0, covered: [] as number[] };
          for (let y = 0; y < document.documentElement.scrollHeight - innerHeight; y += 15) {
            scrollTo(0, y);
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            const strip = document.querySelector(".next-stays")?.getBoundingClientRect();
            if (!strip) continue;
            seen.stays++;
            seen.tallest = Math.max(seen.tallest, strip.height);
            const under = [...document.querySelectorAll(".you .field input")].some((e) => {
              const r = e.getBoundingClientRect();
              return r.height > 0 && r.top < strip.bottom && r.bottom > strip.top;
            });
            if (under) seen.covered.push(y);
          }
          return seen;
        });
        console.log(`      ${width} x ${height}, ${form}: the strip stays at ${seen.stays} positions, ${seen.tallest} px high`);
        expect(seen.stays).toBeGreaterThan(0);
        expect(seen.tallest).toBeLessThanOrEqual(72);
        expect(seen.covered).toEqual([]);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await expect(page.locator(".next-stays")).toHaveCount(0);
      await finish(page);
    });
});

/** Changes the node's answer to the receipt of the transactions this page sends. `null`: there is none yet. */
async function receipts(page: Page, change: (receipt: any) => any) {
  await page.route(isRpc, async (route) => {
    if (route.request().postDataJSON()?.method !== "eth_getTransactionReceipt") return route.continue();
    try {
      const answer = await (await route.fetch()).json();
      await route.fulfill({ json: { ...answer, result: change(answer.result) } });
    } catch { /* the page is closed */ }
  });
}
const nonce = (address: Address) => pc.getTransactionCount({ address });
const money = (page: Page) => page.locator("[data-money]:visible").count();
/** What the chain says about a payment: the sealed amount in its event, and the block of its receipt. */
async function onChain(hash: Hash) {
  const { logs, blockNumber, from } = await pc.getTransactionReceipt({ hash });
  const events = parseEventLogs({ abi: abis.wrapper, logs, eventName: "ConfidentialTransfer" }) as { args: { from: Address; to: Address; amount: Hash } }[];
  const event = events.find((e) => e.args.from.toLowerCase() === from.toLowerCase())!;
  return { handle: event.args.amount, to: event.args.to, block: Number(blockNumber).toLocaleString("en-US") };
}
const BEN = dev(5).address;
/** Ana with 100.00 in the pool, on /pay for Ben. */
async function ana(page: Page, own = false) {
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  await giveBalance(account, 100n);
  let wallet: Awaited<ReturnType<typeof installInjectedWallet>> | undefined;
  await visitor(page, own ? async (p, k) => void (wallet = await installInjectedWallet(p, k)) : useTestKey, key, { labels: { [account.address]: { label: "Ana" }, [BEN]: { label: "Ben (test cast 9)" } } });
  await openPay(page, BEN);
  return { account, wallet: wallet! };
}
/** Somebody else uses the same wallet after the page has looked at its balance, so the page's payment moves zero. */
async function emptied(page: Page, account: ReturnType<typeof privateKeyToAccount>) {
  let rival: Promise<unknown> | undefined;
  await page.route(isRpc, async (route) => {
    if (route.request().postDataJSON()?.method === "eth_getTransactionCount") await (rival ??= as(account).then((a) => a.pay(dev(6).address, 90n * DOLLAR)));
    await route.continue();
  });
}
/** What was sent once is not one press away from being sent again. */
async function emptyAmount(page: Page) {
  await expect(page.getByTestId("pay-amount")).toHaveValue("");
  await expect(page.getByTestId("pay")).toBeDisabled();
  await page.getByTestId("pay-amount").fill("1");
  await expect(page.getByTestId("pay")).toBeEnabled();
  await page.getByTestId("pay-amount").fill("");
}
/** Nothing in the camera's corner, everything on one screen, no more than three amounts, one main button. */
async function filmed(page: Page, buttons: string[]) {
  for (const size of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `one screen at ${size.width}`).toBeLessThanOrEqual(0);
  }
  expect(await inCorner(page)).toEqual([]);
  expect(await money(page)).toBeLessThanOrEqual(3);
  await expect(page.locator("main .button:not(.secondary):visible")).toHaveText(buttons);
}

test.describe("the page that pays", () => {
  onLocalChain();

  test("shot 1: Ana pays Ben, each step as it happens, and what the chain holds of it", async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "slow:6")); // reading back takes as long as on the testnet
    const { account } = await ana(page);
    const before = await nonce(account.address);
    await expect(viewer(page)).toHaveText("Ana");
    await expect(page.getByTestId("pay-to"), "the name, not the number of the cast").toHaveValue("Ben");
    await expect(page.locator(".field code")).toHaveAttribute("title", BEN);
    await expect(said(page)).toHaveText("You have sealed in the pool.");
    expect(await openOnPay(page, { timeout: 60_000 })).toBe("100.00");
    await expect(said(page)).toHaveText("You have 100.00U on Venus.");
    await expect(page.locator("main")).toContainText("One transaction. It moves cvU, the pool's sealed share token. The fee is paid in test BNB.");
    await filmed(page, ["Pay"]);
    await shot(page, "pay-1920");
    // Whoever goes into the field sees where the money goes, whole and selected: what is pasted replaces it.
    await page.getByTestId("pay-amount").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(page.getByTestId("pay-to")).toHaveValue(BEN);
    await page.keyboard.insertText(HOUSE[0].address);
    await expect(page.getByTestId("pay-to")).toHaveValue(HOUSE[0].address);
    await page.getByTestId("pay-amount").focus();
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
    await page.getByTestId("pay-to").fill(BEN);
    await page.getByTestId("pay-amount").pressSequentially("80");
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await page.waitForTimeout(1_000);
    expect(await nonce(account.address), "nothing is sent for an address in the link").toBe(before);

    // Held back until the page has been looked at.
    let held = true;
    await receipts(page, (receipt) => (held ? null : receipt));
    await page.getByTestId("pay").click();
    await expect(said(page)).toHaveText("You are paying Ben 80.00U");
    await expect(page.getByTestId("not-sent")).toHaveText("Nothing is sent yet.");
    await expect(page.getByTestId("since-sent")).toHaveCount(0);
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
    const list = page.getByTestId("pay-steps").locator("li");
    await expect(list).toHaveText([/^Checking your pool balance\s*done$/, /^Encrypted on your device\s*done$/, /^Sent\s*0x\w{4}…\w{4}\s*$/, "Waiting for a block", "Reading back what it moved"]);
    await expect(list.last(), "not begun, and not called done").toHaveClass("ui-next");
    await expect(page.getByTestId("since-sent")).toHaveText(/^\d+ s since it was sent$/);
    await expect(page.getByTestId("not-sent")).toHaveCount(0);
    await expect(page.locator("main .handle")).toHaveCount(0);
    await filmed(page, []);
    await shot(page, "paying-1920");
    const hash = (await steps(page).filter({ hasText: "Sent" }).getByRole("link").getAttribute("title")) as Hash;
    const chain = await onChain(hash);
    held = false;
    await expect(page.getByTestId("pending-state")).toHaveText(/^Reading back what it moved/);
    await expect(steps(page).last()).toHaveText(new RegExp(`^In a block\\s*block ${chain.block}\\s*$`));
    await expect(said(page), "in a block, and not yet read back").toHaveText("You are paying Ben 80.00U");
    await page.unrouteAll({ behavior: "wait" });

    await expect(said(page)).toHaveText("You paid Ben 80.00U", { timeout: 60_000 });
    expect(chain.to).toBe(BEN);
    const moved = await (await as(account)).transferAmount(hash);
    expect(sharesToDollars(moved, await exchangeRate(pc, d.vToken)) / 10_000n).toBe(8_000n);
    await expect(page.getByTestId("handle")).toHaveAttribute("title", chain.handle);
    await expect(page.locator("main li").first()).toHaveText(/^What BscScan shows\s*0x[\da-f]{12}…\s*sealed$/);
    await expect(page.getByTestId("tx-line")).toContainText(`block ${chain.block}`);
    await expect(page.getByTestId("tx-line").getByRole("link").first()).toHaveAttribute("href", `#/tx/${hash}`);
    await expect(page.locator("main li").last()).toHaveText(/^You have left, on Venus\s*20\.00$/, { timeout: 60_000 });
    await filmed(page, ["Who can open this?"]);
    await expect(page.locator(".ui-rows .handle [data-money], .tx-line [data-money]")).toHaveCount(0);
    await shot(page, "paid-1920");
    expect(await nonce(account.address)).toBe(before + 1);
    await page.getByTestId("paid-who").click();
    await expect(page).toHaveURL(new RegExp(`#/tx/${hash}\\?who=1$`));
    await page.goBack();
    await expect(said(page)).toHaveText("You paid Ben 80.00U");
    // The link of somebody else is a new payment; without one, the button.
    await openPay(page, HOUSE[0].address);
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
    await page.evaluate(() => void (location.hash = "#/pay"));
    await page.getByTestId("pay-more").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("");
    await expect(page.getByTestId("pay-amount")).toHaveValue("");
    expect(await cornerAfterScrolling(page)).toEqual([]);
  });

  test("a double click pays once, and a reload shows the form", async ({ page }) => {
    const { account } = await ana(page);
    const before = await nonce(account.address);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").dblclick();
    await expect(said(page)).toHaveText("You paid Ben 10.00U");
    await expect(page.locator("main li").last(), "nobody asked to open it").toHaveText(/^You have left in the pool\s*sealed$/);
    await page.waitForTimeout(2_000);
    expect(await nonce(account.address)).toBe(before + 1);
    await page.reload();
    await expect(page.getByTestId("pay")).toBeVisible();
    await expect(page.getByTestId("sent-amount")).toHaveCount(0);
  });

  test("too much: refused in one sentence, before and after the balance is open, and nothing is sent", async ({ page }) => {
    const { account } = await ana(page);
    const before = await nonce(account.address);
    await page.getByTestId("pay-amount").fill("150");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toHaveText("Cannot pay 150.00: the pool balance is 100.00. Nothing was sent.");
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await expect(page.getByTestId("pay-amount")).toHaveValue("150");
    await expect(page.locator("main .tx-line, main li")).toHaveCount(0);
    await openOnPay(page);
    await expect(page.getByTestId("pay-refused")).toHaveText("Your pool balance is 100.00. Nothing was sent.");
    await expect(page.getByTestId("pay")).toBeDisabled();
    expect(await nonce(account.address)).toBe(before);
    await shot(page, "pay-refused");
  });

  test("declined in the wallet: the balance stays sealed, and a payment is back in the form", async ({ page }) => {
    const { account, wallet } = await ana(page, true);
    const before = await nonce(account.address);
    wallet.declines = true;
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("not-opened")).toHaveText("You declined the signature that opens your own amounts. Nothing has moved.");
    await expect(said(page)).toHaveText("You have sealed in the pool.");
    wallet.declines = false;
    expect(await openOnPay(page), "the button is there again").toBe("100.00");
    wallet.refuses = true;
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toHaveText("You declined it in your wallet. This step was not sent.");
    await expect(steps(page).last()).toHaveText(/^Confirm it in your wallet\s*declined$/);
    await expect(page.locator("main .tx-line, main .ui-steps a")).toHaveCount(0);
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await expect(page.getByTestId("pay-amount")).toHaveValue("10");
    await expect(page.getByTestId("pay")).toBeEnabled();
    expect(await nonce(account.address)).toBe(before);
    await shot(page, "pay-declined");
  });

  test("failed on chain: called failed, with hash and block, and the form comes back without an amount", async ({ page }) => {
    await ana(page);
    // The mock node never hands out the hash of a transaction that fails, so its receipt is changed on the way to the page.
    await receipts(page, (receipt) => receipt && { ...receipt, status: "0x0", logs: [] });
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(said(page)).toHaveText("The payment failed.");
    const hash = (await page.getByTestId("tx-line").getByRole("link").first().getAttribute("title")) as Hash;
    const { block } = await onChain(hash);
    await expect(page.getByTestId("action-error")).toHaveText(`This transaction is in block ${block}, marked as failed. Nothing moved in it; its fee was paid.`);
    await expect(steps(page).last()).toHaveAttribute("data-state", "failed");
    await expect(page.getByTestId("tx-line")).toContainText(`block ${block}`);
    await shot(page, "pay-failed");
    await page.getByTestId("back-to-form").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await emptyAmount(page);
    await expect(page.getByTestId("action-error")).toHaveCount(0);
  });

  test("no confirmation yet: still paying, never failed or paid, until a late receipt says that it failed", async ({ page }) => {
    await page.clock.install();
    await ana(page);
    let late = false;
    await receipts(page, (receipt) => (late ? receipt && { ...receipt, status: "0x0", logs: [] } : null));
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
    await page.clock.fastForward(181_000);
    await expect(page.getByTestId("action-error")).toContainText("No confirmation of the last step came from", { timeout: 60_000 });
    await expect(said(page)).toHaveText("You are paying Ben 10.00U");
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block");
    await expect(page.locator("main")).not.toContainText(/failed|You paid|block \d/);
    await shot(page, "pay-no-confirmation");
    late = true;
    await expect(said(page)).toHaveText("The payment failed.", { timeout: 60_000 });
    await expect(page.getByTestId("action-error")).toContainText("marked as failed");
  });

  test("a payment that moved nothing: said so, with its transaction, and never as paid", async ({ page }) => {
    const { account } = await ana(page);
    await page.getByTestId("pay-amount").fill("80");
    await emptied(page, account);
    await page.getByTestId("pay").click();
    await expect(said(page)).toHaveText("Nothing moved.");
    await expect(page.getByTestId("action-error")).toHaveText("The transaction went through, but it moved zero. This happens when the wallet holds less than the amount.");
    const hash = (await page.getByTestId("tx-line").getByRole("link").first().getAttribute("title")) as Hash;
    await expect(page.getByTestId("tx-line")).toContainText(`block ${(await onChain(hash)).block}`);
    expect(await (await as(account)).transferAmount(hash)).toBe(0n);
    await expect(page.locator("main")).not.toContainText(/You paid|80\.00/);
    expect(await money(page)).toBe(0);
    await shot(page, "pay-moved-nothing");
    await page.unrouteAll({ behavior: "wait" });
    await page.getByTestId("back-to-form").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await emptyAmount(page);
  });

  test("a late receipt of a payment that went through: in its block, its amount not read, and not one press from a second one", async ({ page }) => {
    await page.clock.install();
    const { account } = await ana(page);
    const before = await nonce(account.address);
    let late = false;
    await receipts(page, (receipt) => (late ? receipt : null));
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
    await page.clock.fastForward(181_000);
    await expect(page.getByTestId("action-error")).toContainText("No confirmation of the last step came from", { timeout: 60_000 });
    const hash = (await page.getByTestId("tx-line").getByRole("link").first().getAttribute("title")) as Hash;
    late = true;
    await expect(said(page)).toHaveText("Your transaction to Ben is in a block", { timeout: 60_000 });
    const { block, handle } = await onChain(hash);
    await expect(page.locator("main .ui-warn")).toHaveText(`It is in block ${block}. Its amount was not read.`);
    await expect(page.getByTestId("tx-line")).toContainText(`block ${block}`);
    await expect(page.getByTestId("handle")).toHaveAttribute("title", handle);
    await expect(page.locator("main")).not.toContainText(/You are paying|You paid|10\.00|No confirmation|may have gone through/);
    await shot(page, "pay-late-success");
    await page.getByTestId("pay-more").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("Ben");
    await emptyAmount(page);
    expect(await nonce(account.address)).toBe(before + 1);
    await page.reload();
    await expect(page.getByTestId("pay"), "its receipt was read, so nothing waits").toBeVisible();
  });

  test("a transaction whose amount was not read back is not called a payment", async ({ page }) => {
    await ana(page);
    await page.getByTestId("pay-amount").fill("10");
    await page.getByTestId("pay").click();
    await expect(said(page)).toHaveText("You paid Ben 10.00U", { timeout: 60_000 });
    // As it is when the keys do not answer: the payment is in the record without what it moved.
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("float.member."))!;
      const record = JSON.parse(localStorage.getItem(key)!);
      record.payments = record.payments.map(({ moved: _, ...p }: { moved?: string }) => p);
      localStorage.setItem(key, JSON.stringify(record));
    });
    await page.evaluate(() => void (location.hash = "#/round"));
    await expect(page.getByTestId("sent-amount")).toHaveCount(0);
    await page.goBack();
    await expect(said(page)).toHaveText("Your transaction to Ben is in a block");
    await expect(page.locator("main .ui-warn")).toHaveText("Its amount could not be read back yet: check it in your payments.");
    await expect(page.getByTestId("see-as-payee")).toHaveCount(0);
    await shot(page, "pay-not-read");
  });

  test("a reload while it waits: the sent payment is still said, without an amount, until its receipt is read", async ({ page }) => {
    const { account } = await ana(page);
    const before = await nonce(account.address);
    for (const failed of [false, true]) {
      let late = false;
      await receipts(page, (receipt) => (late ? receipt && (failed ? { ...receipt, status: "0x0", logs: [] } : receipt) : null));
      await page.getByTestId("pay-amount").fill("10");
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
      const hash = (await steps(page).filter({ hasText: "Sent" }).getByRole("link").getAttribute("title")) as Hash;
      const kept = await page.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.startsWith("float.paying.")).map(([, v]) => JSON.parse(v as string)));
      expect(kept, "hash and receiver, and no amount").toEqual([{ hash, to: BEN }]);
      await page.reload();
      await expect(said(page)).toHaveText("A payment is waiting for a block.");
      await expect(page.getByTestId("tx-line").getByRole("link").first()).toHaveAttribute("title", hash);
      await expect(page.locator("main")).toContainText("It was sent to Ben before this page was loaded again.");
      await expect(page.locator("main")).not.toContainText(/10\.00|block \d/);
      await expect(page.getByTestId("pay")).toHaveCount(0);
      if (!failed) await shot(page, "pay-reloaded");
      late = true;
      const { block } = await onChain(hash);
      if (failed) {
        await expect(said(page)).toHaveText("The payment failed.", { timeout: 60_000 });
        await expect(page.locator("main")).toContainText(`This transaction is in block ${block}, marked as failed.`);
        await page.getByTestId("back-to-form").click();
      } else {
        await expect(said(page)).toHaveText("Your transaction to Ben is in a block", { timeout: 60_000 });
        await expect(page.locator("main .ui-warn")).toHaveText(`It is in block ${block}. Its amount was not read.`);
        await page.getByTestId("pay-more").click();
      }
      await emptyAmount(page);
      await page.unrouteAll({ behavior: "wait" });
    }
    expect(await nonce(account.address)).toBe(before + 2);
  });

  /** Opened for Ben, and House 1 is paid: what becomes of it is shown all the same. */
  const toAnother = async (page: Page, amount: string) => {
    await fillPay(page, HOUSE[0].address, amount);
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
    await page.getByTestId("pay").click();
  };
  test("a link for Ben, and somebody else paid: paid and failed are shown", async ({ page }) => {
    await ana(page);
    await toAnother(page, "10");
    await expect(said(page)).toHaveText("You paid House 1 10.00U");
    await expect(page.getByTestId("tx-line")).toBeVisible();
    await page.getByTestId("pay-more").click();
    await expect(page.getByTestId("pay-to"), "the link again").toHaveValue("Ben");
    await emptyAmount(page);
    await receipts(page, (receipt) => receipt && { ...receipt, status: "0x0", logs: [] });
    await toAnother(page, "10");
    await expect(said(page)).toHaveText("The payment failed.");
    await expect(page.getByTestId("tx-line")).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });
    await page.getByTestId("back-to-form").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
  });
  test("a link for Ben, and somebody else paid: moved nothing is shown", async ({ page }) => {
    const { account } = await ana(page);
    await emptied(page, account);
    await toAnother(page, "80");
    await expect(said(page)).toHaveText("Nothing moved.");
    await expect(page.getByTestId("tx-line")).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });
  });
  test("a link for Ben, and somebody else paid: declined is shown, with what was typed", async ({ page }) => {
    const { wallet } = await ana(page, true);
    wallet.refuses = true;
    await toAnother(page, "10");
    await expect(page.getByTestId("action-error")).toHaveText("You declined it in your wallet. This step was not sent.");
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
    await expect(page.getByTestId("pay-amount"), "nothing was sent").toHaveValue("10");
  });
  test("a link for Ben, and somebody else paid: no confirmation is shown", async ({ page }) => {
    await page.clock.install();
    await ana(page);
    await receipts(page, () => null);
    await toAnother(page, "10");
    await expect(page.getByTestId("pending-state")).toHaveText("Waiting for a block", { timeout: 60_000 });
    await page.clock.fastForward(181_000);
    await expect(page.getByTestId("action-error")).toContainText("No confirmation of the last step came from", { timeout: 60_000 });
    await expect(said(page)).toHaveText("You are paying House 1 10.00U");
    await page.getByTestId("back-to-form").click();
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
    await emptyAmount(page);
  });
});
