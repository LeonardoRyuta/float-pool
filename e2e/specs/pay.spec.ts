// Paying somebody: the form, what it refuses, and a guest who pays at once.
import type { Locator, Page } from "@playwright/test";
import { zeroAddress } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test, useTestKey } from "../fixtures";
import { addToPool, as, d, dev, finish, gas, giveBalance, HOUSE, joinAs, onLocalChain, openRound, ownRow, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { openOutside } from "../pages/outside";
import { closeCard } from "../pages/tx";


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
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("150");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toContainText("Cannot pay 150.00: the pool balance is 100.00. Nothing was sent.");
    // Then with it open: the form refuses at once.
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("pay-refused")).toContainText("Your pool balance is 100.00");
    await expect(page.getByTestId("pay")).toBeDisabled();
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("900");
    await expect(page.getByTestId("whole-amount-warning")).toBeVisible();
    await page.getByTestId("add-to-pool-amount").fill("950");
    await expect(page.getByTestId("add-refused")).toContainText("You have 900.00 private dollars");
    expect(await sent()).toBe(before);

    await tab(page, "pay");
    await page.getByTestId("pay-amount").fill("10");
    for (const notAWallet of [d.pool, d.dollars, d.shares, d.vToken, d.underlying, zeroAddress]) {
      await page.getByTestId("pay-to").fill(dev(5).address);
      await expect(page.getByTestId("pay")).toBeEnabled();
      await tab(page, "pay");
      await page.getByTestId("pay-to").fill(notAWallet);
      await expect(page.locator(".actions")).toContainText("That is not a person's wallet");
      await expect(page.getByTestId("pay")).toBeDisabled();
    }
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toContainText("Sent 10.00");
  });

  test("P2-4: an amount or address the form refuses is explained", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    for (const wrong of ["0", "-5", "abc", "1e3", "100.001", "1,000", ".5"]) {
      await page.getByTestId("pay-amount").fill(wrong);
      await expect(page.getByTestId("amount-hint"), wrong).toContainText("Type an amount above zero");
    }
    await page.getByTestId("pay-amount").fill("5.5");
    await expect(page.getByTestId("amount-hint")).toHaveCount(0);
    const good = HOUSE[0].address;
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(good.replace(/[a-f]/, (c) => c.toUpperCase()));
    await expect(page.locator(".actions")).toContainText("This address has a typo");
    await page.getByTestId("pay-to").fill(good.slice(0, -1));
    await expect(page.locator(".actions")).toContainText("That is not a complete address");
    await page.getByTestId("pay-to").fill(good);
    await expect(page.getByTestId("pay")).toBeEnabled();
  });

  test("a guest whose pool balance is empty: the form says why, and nothing is sent", async ({ page }) => {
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
    await page.goto(`/?guest=${account.address}#/app`);
    await expect(page.getByTestId("pay-first")).toHaveText("Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent.");
    const sent = await pc.getTransactionCount({ address: account.address });
    await page.getByTestId("pay").click();
    await expect(page.locator(".actions").getByTestId("action-error")).toHaveText("Cannot pay 10.00: the pool balance is 0.00. Nothing was sent.");
    expect(await pc.getTransactionCount({ address: account.address })).toBe(sent);
    await expect(page.getByTestId("paid-who")).toHaveCount(0);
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
    await shot(page, "guest-first-step");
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
    await expect(payee.getByTestId("received-amount")).toHaveText("Received from Guest 1: 10.00 U");
    await expect(payee.getByTestId("paid-can-do")).toContainText("What you cash out, anyone can read.");
    await expect(payee.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
    for (const id of ["rail-step-1", "first-step", "show-balance"]) await expect(payee.getByTestId(id), id).toHaveCount(0);
    expect((await payee.getByTestId("received-amount").boundingBox())!.y).toBeLessThan((await payee.getByTestId("bal-lead").boundingBox())!.y);
    await shot(payee, "payee-arrival");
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
