// QA round 1: every sentence on screen has to be true. One test for each finding, on the local mock chain.
import type { Page } from "@playwright/test";
import { disclosedKey, readRound } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, isRpc, test, useTestKey } from "../fixtures";
import {
  addToPool, advance, as, d, dev, DOLLAR, emptyRound, finish, gas, giveBalance, HOUSE, joinAs, noFalseClaims, onLocalChain, openRound, ownRow, panelOf, PAYER, pc,
  seatHouse, shot, tab, visitor,
} from "../local";

const show = (page: Page) => page.getByTestId("show-balance").click();

test.describe("truth", () => {
  onLocalChain();

  test("P0-1: money you were paid is never shown as interest", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    await (await as(PAYER)).pay(privateKeyToAccount(key).address, 80n * DOLLAR);
    await visitor(page, useTestKey, key);
    await seatHouse();
    await addToPool(page, "10.00");
    await finish(page);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("90.00 U");
    await expect(page.getByTestId("position-mixed")).toContainText("How much of it is interest we cannot tell");
    await expect(page.locator(".balance")).not.toContainText("Interest:");
    await expect(page.locator(".balance")).not.toContainText("Put in");
    await shot(page, "p0-1", page.locator(".balance"));
  });

  test("P0-1: a join from outside this browser is not interest either, unless we disclosed it", async ({ page, browser, baseURL }) => {
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await giveBalance(privateKeyToAccount(key), 100n);
    const earlier = (await openRound()).id - 1;
    await visitor(page, useTestKey, key);
    await seatHouse();
    await addToPool(page, "50.00");
    await finish(page);
    await show(page);
    await expect(page.getByTestId("bal-pool")).toHaveText("150.00 U");
    await expect(page.getByTestId("position-mixed")).toBeAttached();
    await expect(page.locator(".balance")).not.toContainText("Put in");

    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await visitor(second, useTestKey, key, {
      disclosed: Object.fromEntries([[earlier, "100000000"], [earlier + 1, "50000000"]].map(([id, v]) => [disclosedKey(d.pool, Number(id)), { joins: { [address]: String(v) }, exits: {} }])),
    });
    await show(second);
    await expect(second.getByTestId("position-card")).toContainText("Put in: 150.00 U. Now: 150.00 U");
    await context.close();
  });

  test("the keeper's stand-in house wallets are labelled as ours without any staging file", async ({ page }) => {
    await seatHouse(); // HOUSE is what tools/local-keys.mjs gives the keeper
    const key = generatePrivateKey();
    await gas(privateKeyToAccount(key).address);
    await useTestKey(page, key); // no float.cast: only what the local build itself knows
    await page.goto("/#/app");
    const rows = page.locator(".round").first().getByTestId("member-row");
    await expect(rows).toHaveCount(2);
    for (const [i, name] of ["House 1", "House 2"].entries()) {
      await expect(rows.nth(i)).toContainText(name);
      await expect(rows.nth(i).locator(".tag")).toContainText(["ours"]);
      await expect(rows.nth(i)).toContainText(HOUSE[i]!.address.slice(0, 6));
    }
    await expect(page.getByTestId("house-note")).toHaveText("2 house members (ours) are in this round.");
    await expect(page.getByTestId("house-truth")).toHaveText("When the round closes, its net becomes public: what went in less what went out, as one figure. We know what our wallets moved, and can subtract it.");
  });

  test("P0-2: 'all wallets are ours' only while no other wallet is on screen", async ({ page, browser, baseURL }) => {
    await seatHouse();
    const me = await visitor(page);
    await expect(page.locator(".round").first().getByTestId("member-row")).toHaveCount(2);
    await expect(page.getByTestId("ours-label")).toHaveText("Wallets with a name are ours (test wallets).");

    // The same screen once every wallet on it has a name of ours.
    const { id } = await openRound();
    const members = (await Promise.all(Array.from({ length: Math.min(6, id) }, (_, i) => readRound(pc, d, id - i)))).flatMap((r) => r.members);
    const labels = Object.fromEntries([...new Set([me.address, ...members])].map((a, i) => [a, { label: `Ours ${i + 1}` }]));
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await visitor(second, useTestKey, generatePrivateKey(), { labels });
    await expect(second.getByTestId("ours-label")).toHaveText("Wallets with a name are ours (test wallets)."); // the signer is not
    await second.getByRole("button", { name: "Disconnect" }).click();
    await second.evaluate(() => sessionStorage.removeItem("float.testKey"));
    await expect(second.getByTestId("signer-address")).toHaveCount(0);
    await expect(second.getByTestId("ours-label")).toHaveText("All wallets on this screen are ours (test wallets).");
    await context.close();
  });

  test("P0-3, P0-4, P2-5: no 'only you', no 'never decrypted', and the join note goes when the money does", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await expect(ownRow(page)).toContainText("opened for you; sealed on the explorer");
    await expect(page.locator(".round").first().getByTestId("one-sided")).toContainText("Nobody is leaving in this round so far, so the net would be the join total");
    await expect(page.getByTestId("decrypt-table")).toContainText("A member alone on a side can publish that side's total");
    await expect(page.getByTestId("added")).toContainText("so we can work it out");
    await noFalseClaims(page);
    await shot(page, "p0-3", page.locator(".round").first());
    await page.getByTestId("take-back").click();
    await expect.poll(async () => (await openRound()).members.length).toBe(2);
    await expect(page.getByTestId("added")).toHaveCount(0);

    await addToPool(page, "70.00");
    await expect(page.getByTestId("added")).toContainText("Your 70.00 is hidden from outsiders");
    await finish(page);
    await expect(page.getByTestId("added")).toHaveCount(0);
    await noFalseClaims(page);
  });

  test("P1-2: the caption appears on a round made in the page, from this browser's own wallets", async ({ page, context, browser, baseURL }) => {
    const [ana, ben] = [generatePrivateKey(), generatePrivateKey()];
    const who = { ana: privateKeyToAccount(ana).address, ben: privateKeyToAccount(ben).address, cy: dev(6).address };
    await giveBalance(privateKeyToAccount(ana), 120n);
    await emptyRound();
    await joinAs(dev(6), 100n); // Cy is an actor; the stage file discloses his amount
    const { id } = await openRound();
    const more = {
      labels: { [who.ana]: { label: "Ana" }, [who.ben]: { label: "Ben" }, [who.cy]: { label: "Cy" } },
      disclosed: { [disclosedKey(d.pool, id)]: { joins: { [who.cy]: "100000000" }, exits: {} } },
    };
    await visitor(page, useTestKey, ana, more);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(who.ben);
    await page.getByTestId("pay-amount").fill("80");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toContainText("Sent 80.00");

    const phone = await context.newPage(); // Ben, in another tab of the same browser
    await visitor(phone, useTestKey, ben, more);
    await tab(phone, "leave");
    await phone.getByTestId("leave-all").click();
    await expect(ownRow(phone)).toContainText("Your 80.00 out");
    await page.bringToFront();
    await addToPool(page, "200.00");
    await finish(page);

    const caption = panelOf(page, id).getByTestId("moved-vs-seen");
    await expect(caption).toContainText("300 in, 80 out, both sealed");
    await expect(caption).toContainText("Only 220 was made public.");
    await expect(caption.getByTestId("disclosed-label")).toContainText("amounts we chose (not readable on chain); 2 of 3 read by this browser's own wallets");
    await shot(page, "p1-2", panelOf(page, id));
    // design-6: large enough for a 1080p recording shown at half size, the largest words of the round, and the receipt beside it.
    const size = (sel: string) => panelOf(page, id).locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect(await size(".moved-line")).toBeGreaterThanOrEqual(48);
    expect(await size(".moved-line")).toBeGreaterThan(await size(".net strong"));
    await panelOf(page, id).getByRole("button", { name: /^Sent to Venus/ }).click();
    const receipt = page.getByTestId("explorer-card");
    await expect(receipt.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
    for (const width of [1920, 1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const [words, sheet] = [(await caption.boundingBox())!, (await receipt.boundingBox())!];
      expect(words.x + words.width, `the receipt leaves the line readable at ${width}`).toBeLessThanOrEqual(sheet.x);
    }
    await receipt.getByRole("button", { name: "Close", exact: true }).click();

    // Another browser does not know Ana's and Ben's amounts, and does not guess them.
    const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const stranger = await other.newPage();
    await visitor(stranger, useTestKey, generatePrivateKey(), more);
    await expect(panelOf(stranger, id).getByTestId("round-state")).toHaveText("settled");
    await stranger.waitForTimeout(3_000);
    await expect(stranger.getByTestId("moved-vs-seen")).toHaveCount(0);
    await other.close();
  });

  test("P1-5: with a slow connection a round that closes is never shown twice", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await joinAs(PAYER, 30n);
    const { id } = await openRound();
    await expect(panelOf(page, id).getByTestId("round-members")).toContainText("3 members; it can close");
    await page.route(isRpc, async (route) => {
      await new Promise((done) => setTimeout(done, 700));
      await route.continue().catch(() => {});
    });
    await page.evaluate(() => {
      const seen = ((window as any).headings = new Set<string>());
      const look = () => seen.add([...document.querySelectorAll('[data-testid="round-id"]')].map((h) => h.textContent).join(", "));
      look();
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await (await as(PAYER)).finishRound();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await expect(panelOf(page, id + 1)).toHaveCount(1);
    const seen = await page.evaluate(() => [...(window as any).headings] as string[]);
    expect(seen.length).toBeGreaterThan(1);
    for (const headings of seen) {
      const list = headings.split(", ");
      expect(new Set(list).size, headings).toBe(list.length);
    }
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("P2-1: a wallet short of gas is told so", async ({ page }) => {
    const me = await visitor(page);
    await pc.request({ method: "hardhat_setBalance", params: [me.address, "0x1"] } as never);
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("action-error")).toContainText("does not have enough test BNB for the fee");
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

  test("QA2 N4: once the round is closed the house statement says so, in words a first visitor can follow", async ({ page }) => {
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await expect(round.getByTestId("house-truth")).toHaveText(
      "The round is closed and its net is public: what went in less what went out, as one figure. We know what our wallets moved, and can subtract it.",
    );
    await expect(round.locator(".house > p").first()).toHaveText("2 house members (ours) are in this round. We can work out your amount. Members not known to be ours: 1 of 3."); // in view, and not said again in the fold
    await expect(round.getByTestId("outsider-bound")).toHaveText("Anyone else gets a range, not the exact figure: your amount is 80.00 to 240.00 U less than the round's net.");
    const text = await round.locator(".house").innerText();
    for (const wrong of ["Once round", "counts as negative", me.address.slice(0, 6)]) expect(text).not.toContain(wrong);
    await expect(page.getByTestId("worked-out")).toContainText(`round ${id}: an amount 80.00 to 240.00 U less than the round's net.`);
    await expect(page.getByTestId("house-rule")).toHaveText("Such a range holds if each house wallet moved 40.00 to 120.00 U, as our published rule says.");
    await shot(page, "qa2-n4", round);
    await (await as(PAYER)).finishRound(); // it is closed already, so not through finish(), which takes the open one
    await expect(round.getByTestId("outsider-bound")).toHaveText("An outsider can place your amount between 0.00 and 120.00.");
  });

  test("QA2 N9: a wallet without gas gets a whole sentence", async ({ page }) => {
    await useTestKey(page, generatePrivateKey());
    await page.goto("/#/app");
    await expect(page.getByTestId("no-gas-note")).toHaveText("This wallet has no test BNB for gas. Use one of the funded test accounts of the local chain (docs/OPERATIONS.md).");
  });

  // Last: it moves the chain's clock an hour ahead.
  test("P1-1: a rescued round says so and offers no button", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "12.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await expect(page.getByTestId("added")).toBeVisible();
    await advance(3_700);
    await round.getByTestId("rescue-round").click();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    await expect(round.getByTestId("round-net")).toContainText("nothing went to Venus, and every member got their exact amount back");
    await expect(round.getByTestId("rescued-note")).toContainText("choose a different amount");
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    for (const button of ["rescue-round", "finish-round"]) await expect(round.getByTestId(button)).toHaveCount(0);
    await expect(round).not.toContainText("waiting for Zama's key network");
    await expect(round).not.toContainText("Your 12.00 in");
    await expect(page.getByTestId("added")).toHaveCount(0);
    await expect(page.getByTestId("outsider-public")).toContainText("rescued, nothing went to Venus");
    await show(page);
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    await shot(page, "p1-1", round);
    await page.reload();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    await expect(round.getByTestId("rescue-round")).toHaveCount(0);
  });
});
