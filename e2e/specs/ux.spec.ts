// The first review of the running app (design-6 to 9, product-12 to 15): one test for each thing it asked for.
import type { Locator, Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installInjectedWallet, isRpc, useTestKey } from "../fixtures";
import { addToPool, advance, as, DOLLAR, finish, gas, giveBalance, HOUSE, joinAs, noFalseClaims, onLocalChain, openRound, panelOf, PAYER, seatHouse, shot, tab, visitor, emptyRound } from "../local";
import { expect, LOCAL, test } from "../fixtures";

const money = async (l: Locator) => parseFloat(await l.innerText());
/** The page's length once it has been the same for a second: what is read from the chain comes in piece by piece. */
const screens = (page: Page) => page.evaluate(async () => {
  const height = () => document.documentElement.scrollHeight;
  for (let was = height(), since = performance.now(); performance.now() - since < 1_000; ) {
    await new Promise((r) => setTimeout(r, 50));
    if (height() !== was) [was, since] = [height(), performance.now()];
  }
  return height() / innerHeight;
});
/** Wholly inside the window without scrolling. */
const inView = (l: Locator) => l.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
});

test.describe("home", () => {
  for (const [width, height] of [[1366, 768], [390, 844]] as const)
    test(`ux: headline, line under it, both cards and the buttons share the first screen at ${width} x ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      for (const id of ["headline", "subhead", "plain-card", "float-card", "try-it", "watch-replay"]) expect(await inView(page.getByTestId(id)), id).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

  test("ux: home says who needs this, with sources; the app does not repeat it, and every limit is one click away", async ({ page }) => {
    await page.goto("/");
    const quotes = page.getByTestId("user-quote");
    await expect(quotes).toHaveCount(3);
    for (const [i, source] of [/ycombinator\.com\/item\?id=32816517/, /ycombinator\.com\/item\?id=34926521/, /cointelegraph\.com\/news\/cz-privacy/].entries())
      await expect(quotes.nth(i).getByRole("link")).toHaveAttribute("href", source);
    await expect(page.getByTestId("demand")).toContainText("we found no BNB user asking for private yield, and know of no outside Float user");
    await page.goto("/#/app");
    await expect(page.getByTestId("limits-line")).toBeVisible();
    await expect(page.getByTestId("demand")).toHaveCount(0);
    await expect(page.getByTestId("limits-panel")).toHaveCount(0);
    await expect(page.getByTestId("limits-line")).toContainText("Testnet only, not audited.");
    await page.getByTestId("limits-link").click();
    await expect(page.getByTestId("limits-panel").locator(":scope > ul > li")).toHaveCount(LOCAL ? 17 : 18); // one more where guest wallets are set up, as on the testnet site
    await expect(page.getByTestId("if-fails").locator("li")).toHaveCount(4);
  });
});

test.describe("ux", () => {
  onLocalChain();

  test("the figure on top is everything the wallet holds hidden, before and after it leaves the pool, and says how it earns", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 80n * DOLLAR);
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    const total = page.getByTestId("bal-total");
    await expect(total).toHaveText("80.00 U");
    await expect(page.getByTestId("received-amount")).toHaveText("Received from Payer: 80.00 U");
    // Paid, never joined: the page still says that it earns and where, and claims no interest figure.
    await expect(page.getByTestId("earning")).toContainText("a mock Venus market that pays no interest. On the real one it grows at Venus's rate.");
    await expect(page.locator(".balance")).not.toContainText("Interest:");
    await expect(page.getByTestId("rail-step-1"), "no first steps for somebody who was paid").toHaveCount(0);

    // A payment is off the total as soon as the page says "Sent", or the page says that it is catching up.
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(PAYER.address);
    await page.getByTestId("pay-amount").fill("30");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toBeVisible();
    expect(await page.locator(".balance").innerText()).toMatch(/50\.00 U|Updating/);
    await expect(total).toHaveText("50.00 U");

    await seatHouse();
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("bal-waiting")).toContainText(`Not counted here: what you have waiting in round ${(await openRound()).id}.`);
    await finish(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(total).toHaveText("50.00 U");
    await expect(page.getByTestId("bal-waiting")).toHaveCount(0);
    await expect(page.getByTestId("earning")).toHaveCount(0);

    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(Math.round(100 * (await money(total)))).toBe(Math.round(100 * ((await money(page.getByTestId("bal-pool"))) + (await money(page.getByTestId("bal-private-dollars"))))));
    await expect(total).toHaveText("1050.00 U");
  });

  test("money from a house wallet is said to be a demo payment of ours", async ({ page }) => {
    await giveBalance(PAYER, 100n); // the house joins that round and is paid out with it
    const key = generatePrivateKey();
    await (await as(HOUSE[0])).pay(privateKeyToAccount(key).address, 4n * DOLLAR);
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.locator(".received")).toContainText("Received from House 1: 4.00 U: a demo payment from our wallet, so you can see what being paid looks like");
  });

  test("a round with one house wallet on each side says so, and that both are ours", async ({ page }) => {
    await giveBalance(PAYER, 100n); // pays the house out too, so that one of them can leave
    await emptyRound();
    await joinAs(HOUSE[0], 60n);
    await (await as(HOUSE[1])).leave(40n * DOLLAR);
    await visitor(page);
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const house = panelOf(page, id).locator(".house > p").first();
    await expect(house).toContainText("One house wallet joined and one is leaving, both sealed; Venus will see only the net. We can work out your amount, because both are ours.");
    await finish(page);
    await expect(house).toContainText("One house wallet joined and one left, both sealed; Venus saw only the net. We can work out your amount, because both are ours.");
    await expect(panelOf(page, id).getByTestId("one-sided")).toHaveCount(0);
    // Net 119.91 in (40 shares are 40.09); the house put in 40 to 120 and took out 40 to 120, so 80 either way.
    await expect(panelOf(page, id).getByTestId("outsider-bound")).toHaveText(/between 39\.9\d and 199\.9\d\.$/);
  });

  test("the page says how often a member's own wallet will ask, and the wallet asks that often", async ({ page }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await gas(address);
    await seatHouse();
    const asked = await installInjectedWallet(page, key);
    await page.goto("/#/app");
    const total = () => asked.transactions + asked.signatures;
    const forms = page.locator(".actions");
    /** Reads the promise that is on screen, acts, and compares. */
    const kept = async (where: Locator, says: string, count: number, act: () => Promise<void>) => {
      await expect(where.getByTestId("asks").filter({ visible: true })).toHaveText(says);
      const before = total();
      await act();
      expect(total() - before, says).toBe(count);
    };
    await kept(forms, "Your wallet will ask once: 1 transaction.", 1, async () => {
      await page.getByTestId("get-test-dollars").click();
      await expect(page.getByTestId("add-to-pool-amount")).toBeVisible();
    });
    await page.getByTestId("add-to-pool-amount").fill("100");
    await kept(forms, "Your wallet will ask 4 times: 3 transactions, 1 signature (free) to open your own amounts.", 4, async () => {
      await shot(page, "asks");
      await page.getByTestId("add-to-pool").click();
      await expect(page.getByTestId("added")).toBeVisible();
    });
    await kept(page.getByTestId("next-step"), "Your wallet will ask up to 5 times: 5 transactions.", 5, () => finish(page));
    // The one signature covers both balances and the amounts in the rounds: nothing is asked for here, and nothing announced.
    await expect(page.getByTestId("next-balance")).toBeVisible();
    await expect(page.getByTestId("asks").filter({ visible: true })).toHaveCount(1); // the form's own
    const before = total();
    await page.getByTestId("next-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(total() - before).toBe(0);
    await page.getByTestId("tab-pay").click();
    await page.getByTestId("pay-to").fill(PAYER.address);
    await page.getByTestId("pay-amount").fill("10");
    await kept(forms, "Your wallet will ask once: 1 transaction.", 1, async () => {
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("sent-amount")).toBeVisible();
      await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");
    });
    await page.getByTestId("cash-out").click();
    await page.getByTestId("cash-out-amount").fill("50");
    await kept(forms, "Your wallet will ask 2 times: 2 transactions.", 2, async () => {
      await page.getByTestId("cash-out-confirm").click();
      await expect(page.getByTestId("cashed-out")).toBeVisible();
    });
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

  test("a round with only joins, or only exits, does not call its public total sealed", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const joins = await openRound();
    await finish(page);
    const lines = panelOf(page, joins.id).getByTestId("round-lines");
    await expect(lines).toContainText("Nobody left in this round, so the net is the join total: public. Each person's own amount stays sealed.");
    await expect(lines).toContainText("Net 200.00 U into Venus");
    await expect(lines).not.toContainText("total: sealed");
    await expect(page.getByTestId("outsider-hidden")).toContainText("With only one, the net is that total");
    await shot(page, "ux-one-sided", panelOf(page, joins.id));

    await emptyRound();
    for (const who of HOUSE) await (await as(who)).leave(20n * DOLLAR);
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toHaveText("You are in the round, sealed. Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in.");
    const exits = await openRound();
    await finish(page);
    await expect(panelOf(page, exits.id).getByTestId("one-sided")).toContainText("Nobody joined in this round, so the net is the exit total: public.");

    // Both sides taken: now, and only now, both totals are sealed.
    await emptyRound();
    await joinAs(HOUSE[0], 60n);
    await (await as(HOUSE[1])).leave(5n * DOLLAR);
    await addToPool(page, "50.00");
    const both = await openRound();
    await finish(page);
    await expect(panelOf(page, both.id).getByTestId("round-lines")).toContainText("Join total: sealed. The pool never publishes it.");
    await expect(panelOf(page, both.id).getByTestId("one-sided")).toHaveCount(0);
  });

  test("after joining, the next step is in view and does it", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const next = page.getByTestId("next-step");
    await expect(next).toContainText(`You are in round ${id}. Next: finish it. It has 3 members, so it can close, and anyone can do it. Once it closes, nobody can take their part back.`);
    await expect(page.getByTestId("next-finish")).toHaveText("Finish this round");
    await expect(page.getByTestId("next-finish")).toHaveClass("button");
    expect(await inView(page.getByTestId("next-finish")), "without scrolling").toBe(true);
    // Past the amount field: while a field is at the top of the window the strip is not there, so as not to cover it.
    await page.getByTestId("add-to-pool-amount").evaluate((e) => scrollTo(0, e.getBoundingClientRect().bottom + scrollY + 20));
    // The strip moves in answer to the scroll event, which comes with the next frame.
    await expect.poll(() => inView(page.getByTestId("next-finish")), { message: "also further down", timeout: 1_000 }).toBe(true);
    await shot(page, "ux-next");
    await page.getByTestId("next-finish").click();
    await expect(next).toContainText(`Round ${id} is settled and paid out.`);
    await page.getByTestId("next-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    await expect(next).toHaveCount(0);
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

      /** Nothing scrolled, and above the button that a phone keeps at the bottom. */
      const onFirstScreen = async (says: string, parts: Record<string, Locator>, on = page) => {
        const end = phone ? (await on.locator(".drawer-toggle").boundingBox())!.y : height;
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
      expect((await page.getByTestId("guest-note").boundingBox())!.height, "one line, two on a phone").toBeLessThan(phone ? 45 : 30);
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
        const end = phone ? (await on.locator(".drawer-toggle").boundingBox())!.y : height;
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

  test("the button that stays at the top finishes the round, and a failure is said where it can be read", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator(".next-stays")).toBeVisible();
    await shot(page, "w7-strip-1366");
    let refuse = true;
    await page.route(isRpc, (route) => (refuse && /eth_(sendRawTransaction|estimateGas)/.test(route.request().postData() ?? "") ? route.abort() : route.continue()));
    await page.getByTestId("next-finish").click();
    const error = page.getByTestId("next-step").getByTestId("action-error");
    await expect(error).toBeInViewport({ ratio: 1 });
    refuse = false;
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.getByTestId("next-finish").click();
    await expect(page.getByTestId("next-step")).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("the app is about two screens long while a round that can close waits above a settled one", async ({ browser, baseURL }) => {
    // The live page as visitors have met it: two house wallets and a guest in the open round, the other guest in the settled one below.
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    const [inside, outside] = guests.map((g) => privateKeyToAccount(g.privateKey));
    await giveBalance(inside!, 100n);
    await giveBalance(outside!, 100n);
    await seatHouse();
    await joinAs(inside!, 30n);
    await advance(5 * 3600);
    const { id } = await openRound();
    const cases = { "no wallet": undefined, "a guest who is not in the round": outside, "a guest who is": inside };
    const lengths: Record<string, number> = {};
    for (const [who, account] of Object.entries(cases)) {
      const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
      await page.goto(`/${account ? `?guest=${account.address}` : ""}#/app`);
      await expect(page.getByTestId("round-id"), "the open round first").toHaveText([`Round ${id}`, `Round ${id - 1}`]);
      await expect(page.getByTestId("round-state")).toHaveText(["open", "settled"]);
      await expect(page.getByTestId("recent-rounds").first()).toBeVisible();
      await expect(page.getByTestId("round-status").first()).toContainText("nobody has closed it for 5 h.");
      if (account) await expect(page.getByTestId("pay")).toBeVisible();
      lengths[who] = await screens(page);
      // Nothing that somebody has to know before a press is folded away for it.
      await expect(page.getByText("Once it closes, nobody can take their part back.").filter({ visible: true })).not.toHaveCount(0);
      if (account) await expect(page.getByTestId("guest-note")).toBeVisible();
      else await expect(page.locator(".wallets")).toContainText("Its key is published on this site, so anyone can empty it");
      await shot(page, `n2-length-${who.replace(/\W+/g, "-")}`);
      await context.close();
    }
    console.log(`      /app at 1440 x 900, a ready round above a settled one: ${Object.entries(lengths).map(([who, l]) => `${who} ${l.toFixed(2)}`).join(", ")}`);
    for (const [who, length] of Object.entries(lengths)) expect(length, who).toBeLessThanOrEqual(2.2);
    await (await as(PAYER)).finishRound(); // later specs count on an open round without members
  });

  test("the app is about two screens long, with and without a wallet", async ({ page }) => {
    await giveBalance(privateKeyToAccount(generatePrivateKey()), 100n); // on an empty chain the page is short
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/#/app");
    await expect(page.getByTestId("round-state").filter({ hasText: "settled" })).toBeVisible();
    await expect(page.getByTestId("round-id")).toHaveCount(2);
    const before = await screens(page);
    await shot(page, "ux-app-0");
    await page.goto("about:blank"); // so that the wallet below is there from the first load on
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    const after = await screens(page);
    await shot(page, "ux-app-1");
    console.log(`      /app at 1440 x 900: ${before.toFixed(2)} screens without a wallet, ${after.toFixed(2)} after a settled round`);
    // Each run has a random wallet, and a wide address must not push "Public dollars" onto a second line. The second was the
    // wallet of a run that failed for it, the third is the widest of 6,000.
    const heights = await page.getByTestId("signer-address").evaluate((e) =>
      ["0x1111111111111111111111111111111111111111", "0xb7DA8324Ca284784E4d7Da9220BF9744EeEF41C5", "0xA12CDD1BDE629b18E8dB58DF3aD6BDa73C669C98"].map((address) => {
        e.textContent = address;
        return e.parentElement!.offsetHeight;
      }));
    console.log(`      the wallet's line with a narrow and two wide addresses: ${heights.join(", ")} px`);
    expect(new Set(heights).size, heights.join(", ")).toBe(1);
    expect(before).toBeLessThanOrEqual(2.2);
    expect(after).toBeLessThanOrEqual(2.2);
  });
});
