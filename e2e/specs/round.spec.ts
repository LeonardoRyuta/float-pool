// A round on the page: its state, the one thing to do next, whose wallets are in it, and what became of it.
import { abis, disclosedKey, dollarsToShares, exchangeRate, formatDollars, getDeployment, readRound, venusNet, WEB_RPCS_97, type Address } from "@float/core";
import type { Locator, Page, Route } from "@playwright/test";
import { createPublicClient, encodeFunctionData, http, toFunctionSelector, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { expect, installInjectedWallet, isRpc, LOCAL, test, useTestKey } from "../fixtures";
import { addToPool, advance, as, d, dev, DOLLAR, emptyRound, finish, gas, giveBalance, HOUSE, joinAs, noFalseClaims, onLocalChain, openRound, ownRow, panelOf, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";
import { expectNoAmount } from "../pages/amounts";
import { inCorner, sidewaysScroll } from "../pages/frame";
import { lookOutside, openOutside } from "../pages/outside";
import { inUse } from "../pages/entry";
import { openWallet } from "../pages/wallet";
import { belowTheFold, disclose, fontSize, memberRow, openRoundDetails, openRoundPage, roundPage } from "../pages/round";
import { closeCard } from "../pages/tx";

/** Wholly inside the window without scrolling. */
const inView = (l: Locator) => l.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
});
const show = (page: Page) => page.getByTestId("show-balance").click();

test.describe("round", () => {
  onLocalChain();

  test("a settled round is not called closed, and paying out is offered at once, as the second thing", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const keeper = await as(PAYER);
    await keeper.close();
    await openRoundPage(page, id);
    const says = roundPage(page);
    await expect(says).toContainText(`Round ${id} is closed.`);
    await keeper.settle(id, await keeper.decryptNet(id));
    await expect(says).toContainText(`Round ${id} is settled.`);
    await expect(says).toContainText("0 of 3 members paid out; yours is still to come. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone.");
    await expect(says).not.toContainText(/is closed|finish it/);
    await shot(page, "settled-unpaid");
    await expect(page.getByTestId("finish-round")).toHaveText("Pay out this round");
    await expect(page.getByTestId("finish-round")).toHaveClass(/secondary/);
    await keeper.claim(id, HOUSE[0].address);
    await expect(says).toContainText("1 of 3 members paid out");
    await page.getByTestId("finish-round").click();
    await expect(says).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("with nobody to finish a round with, the page says so before anything is added, and stops when the house is there", async ({ page }) => {
    await seatHouse();
    await emptyRound();
    await page.goto("/#/app");
    const note = page.getByTestId("no-company");
    // Said at once. Whether the house comes back depends on the keeper, and the page says that it does not know.
    await expect(note).toContainText("You could not finish a round here right now", { timeout: 45_000 });
    await expect(note).toContainText(/If our keeper is running, they take seats in round \d+ about a minute later and this note goes away\. If it is not, they do not come\./);
    await shot(page, "house-unsure");
    await advance(200); // and nobody came
    await expect(note).toContainText("take seats only while our keeper runs, and they are not there now", { timeout: 45_000 });
    await expect(note).toContainText("nobody is in the open one");
    await expect(note).toContainText("until 2 more members join besides you");
    await page.goto("about:blank"); // or the next address would only change the hash
    await visitor(page);
    await expect(note).toBeVisible({ timeout: 45_000 });
    await shot(page, "no-company");
    await seatHouse();
    await expect(note).toHaveCount(0);
  });

  test("keeper off: a guest joins beside the seated house, is told at once to finish, and does; the next one is told that he cannot", async ({ page, browser, baseURL }) => {
    const guests = ["Guest 1", "Guest 2"].map((label) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label };
    });
    const publish = (p: Page) => p.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    for (const g of guests) await giveBalance(privateKeyToAccount(g.privateKey), 50n); // what our keeper leaves in them
    await seatHouse();
    await advance(5 * 3600); // the house has sat there since the keeper went off
    const { id } = await openRound();
    await publish(page);
    await page.goto(`/#/round/${id}/details`);
    await expect(page.getByTestId("house-note").first()).toContainText("2 house members (ours)");
    await page.goto("/#/app");
    await expect(page.getByTestId("no-company")).toHaveCount(0);
    await expect(page.locator(".wallets")).toContainText("Our keeper refills it only while it runs");
    await page.getByTestId("wallet-guest").click();
    await expect(page).toHaveURL(/#\/pay$/); // it opens on paying
    const me = await inUse(page);
    await tab(page, "add");
    await expect(page.getByTestId("first-step")).toHaveText("Join the open round with 100. Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back.");
    await expect(page.getByTestId("add-to-pool")).not.toHaveClass(/secondary/);
    await addToPool(page, "100.00");
    // No waiting for anybody: every page says it at once and leads to the round.
    await expect(page.getByTestId("round-reminder")).toContainText(`You are in round ${id}. Next: finish it.`, { timeout: 5_000 });
    const KEEPER = "While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it.";
    await page.getByTestId("round-reminder").getByRole("link", { name: "See the round" }).click();
    await expect(page.getByTestId("close-round")).toHaveText("Close the round");
    await expect(page.getByTestId("close-round")).toHaveClass(/^button\s*$/);
    await expect(roundPage(page).getByText(KEEPER), "not beside the button: a click away").toBeHidden();
    await expect(roundPage(page).getByTestId("round-details")).toContainText("what if it gets stuck?");
    await openRoundDetails(page, id);
    const card = panelOf(page, id);
    await expect(card.getByTestId("if-stuck")).toContainText(KEEPER);
    await expect(card.getByTestId("round-status")).not.toContainText("probably");
    await advance(40 * 60); // a keeper that runs would have closed it long ago
    await expect(card.getByTestId("round-status")).toContainText(/It has 3 members, and nobody has closed it for 4\d min\. Anyone can\. Once it closes, nobody can take their part back\./);
    await expect(card.getByTestId("round-status")).not.toContainText(/probably|only while it runs/);
    await expect(card.getByText(`${KEEPER} If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back.`), "open on the page of the details").toBeVisible();
    await expect(card.getByTestId("round-status")).not.toContainText(/nothing to do/i);
    await openRoundPage(page, id);
    await shot(page, "keeper-off-joined");
    await page.getByTestId("close-round").click();
    await expect(roundPage(page)).toContainText(`Round ${id} is settled and paid out.`);
    await tab(page, "add");
    await expect(page.getByTestId("house-returning")).toContainText(`Round ${id + 1} cannot be finished right now: it has 0 of 3 members.`);
    await openWallet(page);
    await page.getByTestId("show-balance").or(page.getByTestId("bal-pool")).first().waitFor();
    if (await page.getByTestId("show-balance").isVisible()) await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("150.00 U");
    await shot(page, "keeper-off-paid");

    // The next visitor, at once and with the same guest wallet: the house is gone, and nobody will seat it again.
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await publish(second);
    await second.goto(`/?guest=${me}#/app`);
    await expect(second).toHaveURL(/#\/pay$/);
    await tab(second, "add");
    // A guest wallet that can pay gets one line instead of the panel.
    await expect(second.getByTestId("house-returning")).toContainText(`Round ${id + 1} cannot be finished right now: it has 0 of 3 members.`);
    await expect(second.getByTestId("house-returning")).toContainText("Paying someone needs no round.");
    await expect(second.getByTestId("no-company")).toHaveCount(0);
    await expect(second.getByTestId("round-reminder"), "what became of an earlier visitor's round").toHaveCount(0);
    await expect(second.getByTestId("first-step")).toContainText('A join would only wait right now: the open round has too few members to finish. Paying needs no round: press "Pay".');
    // One house wallet alone finishes nothing either.
    await joinAs(HOUSE[0], 60n);
    await expect(second.getByTestId("house-returning")).toContainText("it has 1 of 3 members.");
    // Who joins all the same is told that nothing happens by itself, and can take it back.
    await addToPool(second, "20.00");
    await openRoundPage(second, id + 1);
    await expect(roundPage(second)).toContainText("It needs 1 more member to close, and nothing happens until then. You can take your part back until it closes.");
    await expect(second.getByTestId("close-round")).toHaveText("Close the round"); // asked all the same, the pool's reason is said with the ways out
    await expect(second.getByTestId("round-reminder")).toHaveCount(0);
    await shot(second, "keeper-off-alone");
    await second.getByTestId("take-back").click();
    await expect(second.getByTestId("take-back")).toHaveCount(0);
    await context.close();
    await emptyRound();
  });

  test("a round with one house wallet on each side says so, and that both are ours", async ({ page }) => {
    await giveBalance(PAYER, 100n); // pays the house out too, so that one of them can leave
    await emptyRound();
    await joinAs(HOUSE[0], 60n);
    await (await as(HOUSE[1])).leave(40n * DOLLAR);
    await visitor(page);
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await openRoundDetails(page, id);
    const house = panelOf(page, id).locator(".house > p").first();
    await expect(house).toContainText("One house wallet joined and one is leaving, both sealed; Venus will see only the net. We can work out your amount, because both are ours.");
    await finish(page);
    await openRoundDetails(page, id);
    await expect(house).toContainText("One house wallet joined and one left, both sealed; Venus saw only the net. We can work out your amount, because both are ours.");
    await expect(panelOf(page, id).getByTestId("one-sided")).toHaveCount(0);
    // Net 119.91 in (40 shares are 40.09); the house put in 40 to 120 and took out 40 to 120, so 80 either way.
    await expect(panelOf(page, id).getByTestId("outsider-bound")).toHaveText(/between 39\.9\d and 199\.9\d\.$/);
  });

  test("a round with only joins, or only exits, does not call its public total sealed", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const joins = await openRound();
    await finish(page);
    await openRoundDetails(page, joins.id);
    const lines = panelOf(page, joins.id).getByTestId("round-lines");
    await expect(lines).toContainText("Nobody left in this round, so the net is the join total: public. Each person's own amount stays sealed.");
    await expect(lines).toContainText("Net 200.00 U into Venus");
    await expect(lines).not.toContainText("total: sealed");
    await lookOutside(page, () => expect(page.getByTestId("outsider-hidden")).toContainText("With only one, the net is that total"));
    await shot(page, "ux-one-sided", panelOf(page, joins.id));

    await emptyRound();
    for (const who of HOUSE) await (await as(who)).leave(20n * DOLLAR);
    await tab(page, "leave");
    await page.getByTestId("leave-everything").click();
    await page.getByTestId("leave-all").click();
    await expect(page.locator("main h1")).toHaveText("You are in the round, sealed.");
    await expect(page.getByTestId("leaving")).toHaveText("Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in.");
    const exits = await openRound();
    await finish(page);
    await openRoundDetails(page, exits.id);
    await expect(panelOf(page, exits.id).getByTestId("one-sided")).toContainText("Nobody joined in this round, so the net is the exit total: public.");

    // Both sides taken: now, and only now, both totals are sealed.
    await emptyRound();
    await joinAs(HOUSE[0], 60n);
    await (await as(HOUSE[1])).leave(5n * DOLLAR);
    await addToPool(page, "50.00");
    const both = await openRound();
    await finish(page);
    await openRoundDetails(page, both.id);
    await expect(panelOf(page, both.id).getByTestId("round-lines")).toContainText("Join total: sealed. The pool never publishes it.");
    await expect(panelOf(page, both.id).getByTestId("one-sided")).toHaveCount(0);
  });

  test("after joining, the next step is in view and does it", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const reminder = page.getByTestId("round-reminder");
    await expect(reminder).toContainText(`You are in round ${id}. Next: finish it.`);
    await expect(reminder, "without scrolling").toBeInViewport({ ratio: 1 });
    await shot(page, "ux-next");
    await reminder.getByRole("link", { name: "See the round" }).click();
    await expect(page.getByTestId("close-round")).toHaveClass(/^button\s*$/); // the main button, not a quiet or second one
    expect(await inView(page.getByTestId("close-round")), "without scrolling").toBe(true);
    await expect(roundPage(page).locator(".beside")).toContainText("Once it closes, nobody can take their part back.");
    await page.getByTestId("close-round").click();
    await expect(roundPage(page)).toContainText(`Round ${id} is settled and paid out.`);
    await page.getByTestId("next-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    await expect(page.getByTestId("round-reminder")).toHaveCount(0);
  });

  test("a failure to close is said where it can be read, and the button finishes the round then", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await openRoundPage(page, id);
    let refuse = true;
    await page.route(isRpc, (route) => (refuse && /eth_(sendRawTransaction|estimateGas)/.test(route.request().postData() ?? "") ? route.abort() : route.continue()));
    await page.getByTestId("close-round").click();
    const error = roundPage(page).getByTestId("action-error");
    await expect(error).toBeVisible();
    await expect(error).toBeInViewport({ ratio: 1 });
    refuse = false;
    await page.getByTestId("close-round").click();
    await expect(roundPage(page)).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("the keeper's stand-in house wallets are labelled as ours without any staging file", async ({ page }) => {
    await seatHouse(); // HOUSE is what tools/local-keys.mjs gives the keeper
    const key = generatePrivateKey();
    await gas(privateKeyToAccount(key).address);
    await useTestKey(page, key); // no float.cast: only what the local build itself knows
    await page.goto(`/#/round/${(await openRound()).id}/details`);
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

  test("P0-3, P0-4, P2-5: no 'only you', no 'never decrypted', and the join note goes when the money does", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await openRoundDetails(page, (await openRound()).id);
    await expect(page.getByTestId("own-pending")).toContainText("opened for you; sealed on the explorer");
    await expect(page.locator(".round").first().getByTestId("one-sided")).toContainText("Nobody is leaving in this round so far, so the net would be the join total");
    await lookOutside(page, () => expect(page.getByTestId("decrypt-table")).toContainText("A member alone on a side can publish that side's total"));
    await noFalseClaims(page);
    await shot(page, "p0-3", page.locator(".round").first());
    await tab(page, "add");
    await expect(page.getByTestId("added")).toContainText("so we can work it out");
    await noFalseClaims(page);
    await openRoundPage(page);
    await page.getByTestId("take-back").click();
    await expect.poll(async () => (await openRound()).members.length).toBe(2);
    await tab(page, "add");
    await expect(page.getByTestId("added")).toHaveCount(0);

    await addToPool(page, "70.00");
    await expect(page.getByTestId("added")).toContainText("Your 70.00 is hidden from outsiders");
    await finish(page);
    await tab(page, "add");
    await expect(page.getByTestId("add-to-pool")).toBeVisible();
    await expect(page.getByTestId("added")).toHaveCount(0);
    await noFalseClaims(page);
  });

  test("P1-2: the caption appears on a round made in the page, from what its wallet opened and we disclosed", async ({ page, context, browser, baseURL }) => {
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
    await expect(page.getByTestId("sent-amount")).toContainText(/^You paid Ben 80\.00U$/);

    const phone = await context.newPage(); // Ben, in another tab of the same browser
    await visitor(phone, useTestKey, ben, more);
    await tab(phone, "leave");
    await phone.getByTestId("leave-everything").click();
    await phone.getByTestId("leave-all").click();
    await expect(phone.getByTestId("leaving")).toBeVisible();
    await openRoundPage(phone);
    await expect(ownRow(phone)).toContainText("80.00");
    await expect(phone.getByTestId("member-row").filter({ has: phone.getByTestId("own-pending") }).getByTestId("moving")).toHaveText("taking out");
    await page.bringToFront();
    await addToPool(page, "200.00");
    await finish(page);

    // Ben opened his 80 in this browser as well. It is his: the page of Ana does not use it until we publish it.
    await openRoundDetails(page, id);
    const caption = panelOf(page, id).getByTestId("moved-vs-seen");
    await page.waitForTimeout(3_000);
    await expect(caption).toHaveCount(0);
    await disclose(page, d.pool, id, { exits: { [who.ben]: 80 } });
    await expect(caption).toContainText("300 in, 80 out, both sealed");
    await expect(caption).toContainText("Only 220 was made public.");
    await expect(caption.getByTestId("disclosed-label")).toContainText("amounts we chose (not readable on chain); 1 of 3 read by this browser's own wallet. This page has checked only that they add up to the net the chain shows, to within 0.05 U.");
    await shot(page, "p1-2", panelOf(page, id));
    // design-6: large enough for a 1080p recording shown at half size and the largest words of the round.
    const size = (sel: string) => panelOf(page, id).locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect(await size(".moved-line")).toBeGreaterThanOrEqual(48);
    expect(await size(".moved-line")).toBeGreaterThan(await size(".net strong"));
    await panelOf(page, id).getByRole("button", { name: /^Sent to Venus/ }).click();
    const receipt = page.getByTestId("explorer-card");
    await expect(receipt.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
    // The receipt has a page of its own: closing it leads back to the line.
    await closeCard(page);
    await expect(caption).toBeVisible();

    // Another browser does not know Ana's and Ben's amounts, and does not guess them.
    const other = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const stranger = await other.newPage();
    await visitor(stranger, useTestKey, generatePrivateKey(), more);
    await openRoundDetails(stranger, id);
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
    await page.goto("/#/round"); // the round that comes first, with links to the others one may be looking for
    const shown = page.getByTestId("round-page");
    await expect(shown.getByTestId("round-id")).toHaveText(`Round ${id}`);
    await expect(shown.getByTestId("round-members")).toContainText("3 members");
    await page.route(isRpc, async (route) => {
      await new Promise((done) => setTimeout(done, 700));
      await route.continue().catch(() => {});
    });
    await page.evaluate(() => {
      const seen = ((window as any).headings = new Set<string>());
      const look = () => seen.add([...document.querySelectorAll('[data-testid="round-id"], [data-testid="other-round"]')].map((h) => h.textContent!.match(/Round \d+/)![0]).join(", "));
      look();
      new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await (await as(PAYER)).finishRound();
    await expect(shown.getByTestId("round-state")).toHaveText("settled");
    await expect(page.getByTestId("other-round").filter({ hasText: `Round ${id + 1}, open` })).toHaveCount(1);
    const seen = await page.evaluate(() => [...(window as any).headings] as string[]);
    expect(seen.length).toBeGreaterThan(1);
    for (const headings of seen) {
      const list = headings.split(", ");
      expect(new Set(list).size, headings).toBe(list.length);
    }
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("QA2 N4: once the round is closed the house statement says so, in words a first visitor can follow", async ({ page }) => {
    const me = await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    await openRoundDetails(page, id);
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await expect(round.getByTestId("house-truth")).toHaveText(
      "The round is closed and its net is public: what went in less what went out, as one figure. We know what our wallets moved, and can subtract it.",
    );
    await expect(round.locator(".house > p").first()).toHaveText("2 house members (ours) are in this round. We can work out your amount. Members not known to be ours: 1 of 3."); // in view, and not said again in the fold
    await expect(round.getByTestId("outsider-bound")).toHaveText("Anyone else gets a range, not the exact figure: your amount is 80.00 to 240.00 U less than the round's net.");
    const text = await round.locator(".house").innerText();
    for (const wrong of ["Once round", "counts as negative", me.address.slice(0, 6)]) expect(text).not.toContain(wrong);
    await openOutside(page);
    await expect(page.getByTestId("worked-out")).toContainText(`round ${id}: an amount 80.00 to 240.00 U less than the round's net.`);
    await expect(page.getByTestId("house-rule")).toHaveText("Such a range holds if each house wallet moved 40.00 to 120.00 U, as our published rule says.");
    await page.goBack();
    await shot(page, "qa2-n4", round);
    await (await as(PAYER)).finishRound(); // it is closed already, so not through finish(), which takes the open one
    await expect(round.getByTestId("outsider-bound")).toHaveText("An outsider can place your amount between 0.00 and 120.00.");
  });

  test("slow state: the message and the rescue time after two minutes, and a refresh resumes", async ({ page }) => {
    test.setTimeout(420_000);
    await page.clock.install();
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    const closed = await readRound(pc, d, id);
    // Hold the decryption back: every request the page makes about the two net handles goes unanswered.
    let hold = true;
    const nets = [closed.netSupplyHandle!, closed.netRedeemHandle!].map((h) => h.slice(2).toLowerCase());
    await page.route(isRpc, (route) => {
      const body = (route.request().postData() ?? "").toLowerCase();
      return hold && nets.some((h) => body.includes(h)) ? route.abort() : route.continue();
    });
    await openRoundPage(page, id);
    await page.getByTestId("finish-round").first().click();
    await expect(page.getByTestId("pending-state").filter({ hasText: "Working out the difference" })).toBeVisible();
    await expect(page.getByTestId("slow-state")).toHaveCount(0);
    // Two minutes go by, for the page and for the chain. Just before they are over nothing is said yet.
    await page.clock.fastForward(100_000);
    await page.waitForTimeout(2_000);
    await expect(page.getByTestId("slow-state")).toHaveCount(0);
    await advance(125);
    await page.clock.fastForward(25_000);
    await expect(page.getByTestId("slow-state")).toBeVisible({ timeout: 60_000 });
    const rescueAt = new Date(closed.deadline! * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    await expect(page.getByTestId("slow-state")).toContainText(`not settled by ${rescueAt}, anyone can press Rescue`);
    expect(Number((await pc.getBlock()).timestamp) - closed.closedAt!).toBeGreaterThanOrEqual(120);
    await shot(page, "slow-state", page.locator(".round").first());

    hold = false;
    await page.reload();
    await page.getByTestId("finish-round").first().click();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
  });

  test("moved versus seen: only for amounts we disclosed that match the chain", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const id = (await openRound()).id - 1;
    const disclose = (first: string) =>
      page.addInitScript((cast) => sessionStorage.setItem("float.cast", cast), JSON.stringify({
        labels: {},
        disclosed: { [`${d.pool}:${id}`]: { joins: { [HOUSE[0].address]: first, [HOUSE[1].address]: "40000000", [PAYER.address]: "100000000" }, exits: {} } },
      }));
    await disclose("60000000");
    await page.goto(`/#/round/${id}/details`);
    await expect(page.getByTestId("moved-vs-seen")).toContainText("200 in, 0 out, each person's amount sealed");
    await expect(page.getByTestId("moved-vs-seen").getByTestId("disclosed-label")).toBeVisible();
    await disclose("61000000");
    await page.reload();
    await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
    await expect(page.getByTestId("moved-vs-seen")).toHaveCount(0);
    await expect(panelOf(page, id).getByTestId("not-adding")).toHaveText(NOT_ADDING);
  });

  // Last: it moves the chain's clock an hour ahead.
  test("P1-1: a rescued round says so and offers no button", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "12.00");
    const { id } = await openRound();
    await expect(page.getByTestId("added")).toBeVisible();
    await (await as(PAYER)).close();
    await openRoundPage(page, id);
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    await advance(3_700);
    await page.getByTestId("rescue-round").click();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    await openRoundDetails(page, id);
    await expect(round.getByTestId("round-net")).toContainText("nothing went to Venus, and every member got their exact amount back");
    await expect(round.getByTestId("rescued-note")).toContainText("choose a different amount");
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    for (const button of ["rescue-round", "finish-round"]) await expect(round.getByTestId(button)).toHaveCount(0);
    await expect(round).not.toContainText("waiting for Zama's key network");
    await expect(round).not.toContainText("Your 12.00 in");
    await tab(page, "add");
    await expect(page.getByTestId("added")).toHaveCount(0);
    await lookOutside(page, () => expect(page.getByTestId("outsider-public")).toContainText("rescued, nothing went to Venus"));
    await openWallet(page);
    await show(page);
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    await openRoundDetails(page, id);
    await shot(page, "p1-1", round);
    await page.reload();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    await expect(round.getByTestId("rescue-round")).toHaveCount(0);
  });
});

const CHECKED = "This page has checked only that they add up to the net the chain shows, to within 0.05 U.";
const IT_CHECKED = CHECKED.replace("This page", "It");
const NOT_ADDING = "The amounts disclosed by us for this round do not add up to the net the chain shows, so this page does not show them.";

/** One screen, at both sizes a viewer sees, with the camera's corner free and the page's one button in view. */
async function oneScreen(page: Page, what: string, most = 3) {
  for (const [width, height] of [[1920, 1080], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    const below = await belowTheFold(page);
    console.log(`      ${what}, ${width} x ${height}: ${below} px below the window`);
    expect(below, `${what} at ${width} x ${height}`).toBeLessThanOrEqual(0);
    expect(await page.locator("[data-money]").count(), "amounts on the page").toBeLessThanOrEqual(most);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  expect(await inCorner(page), "the camera's corner").toEqual([]);
}
async function pictures(page: Page, name: string) {
  for (const [width, height] of [[1920, 1080], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await shot(page, `r3-${name}-${width}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name}: no sideways scroll`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
}
/** What a leave takes: shares, at the rate of now. */
const inShares = async (dollars: bigint) => dollarsToShares(dollars * DOLLAR, await exchangeRate(pc, d.vToken));
const wallet = () => {
  const key = generatePrivateKey();
  return { key, account: privateKeyToAccount(key), address: privateKeyToAccount(key).address };
};

test.describe("the page of a round", () => {
  onLocalChain();
  test.use({ viewport: { width: 1920, height: 1080 } });

  test("three put in 300 and Ben takes out 80: he closes it with one press and no keeper, and sees that Venus saw 220; a stranger sees 220 alone", async ({ page, browser, baseURL }) => {
    const [ana, ben, cy, dee] = [wallet(), wallet(), wallet(), wallet()];
    for (const who of [ana, cy, dee]) await gas(who.address);
    await giveBalance(ben.account, 100n);
    await emptyRound();
    await joinAs(ana.account, 200n);
    await joinAs(cy.account, 60n);
    await joinAs(dee.account, 40n);
    const { id } = await openRound();
    const labels = Object.fromEntries([[ana, "Ana"], [ben, "Ben"], [cy, "Cy"], [dee, "Dee"]].map(([who, label]) => [(who as typeof ana).address, { label: label as string, team: "test wallet" }]));
    const joins = { [ana.address]: "200000000", [cy.address]: "60000000", [dee.address]: "40000000" };
    await visitor(page, useTestKey, ben.key, { labels, disclosed: { [disclosedKey(d.pool, id)]: { joins, exits: { [ben.address]: "80000000" } } } });
    await (await as(ben.account)).leave(await inShares(80n));

    await openRoundPage(page);
    const main = roundPage(page);
    await expect(main.getByTestId("round-id")).toHaveText(`Round ${id}`);
    await expect(main.locator(".round-line")).toHaveText(`Round ${id}, open 4 members 3 needed All of these are ours`);
    await expect(main.getByTestId("member-row")).toHaveCount(4);
    for (const who of [ana, cy, dee]) await expect(memberRow(page, who.address).getByTestId("moving")).toHaveText("putting in");
    await expect(memberRow(page, ben.address)).toContainText("Ben, you");
    await expect(memberRow(page, ben.address).getByTestId("moving")).toHaveText("taking out");
    // The handles are the chain's, and the amounts are sealed until Ben opens his own.
    for (const who of [ana, ben, cy, dee]) {
      const [join, exit] = (await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(id), who.address] })) as readonly [Address, Address];
      await expect(memberRow(page, who.address).getByTestId("handle")).toHaveAttribute("title", who === ben ? exit : join);
      await expect(memberRow(page, who.address).getByTestId("sealed-amount")).toHaveText("sealed");
    }
    await expect(page.locator("[data-money]")).toHaveCount(0);
    await main.getByTestId("show-mine").click();
    await expect(page.locator("h1")).toHaveText("You are taking out 80.00U");
    await expect(memberRow(page, ben.address).getByTestId("own-pending")).toHaveText("80.00");
    // Before the press: what cannot be undone, and what the same press goes on to do.
    const button = main.getByTestId("close-round");
    await expect(button).toHaveText("Close the round");
    await expect(main.locator(".buttons .button")).toHaveCount(1);
    await expect(main.locator(".beside b")).toHaveText("Once it closes, nobody can take their part back.");
    await expect(main.locator(".beside")).toContainText("This page then asks for the settlement and the payouts too.");
    await pictures(page, "open");
    await oneScreen(page, "a round with four members");
    for (const part of [button, main.locator(".beside"), main.locator(".round-line"), memberRow(page, dee.address)]) await expect(part).toBeInViewport({ ratio: 1 });

    // Every frame from the press on: the headline does not go back to before it, and the step is never squeezed.
    await page.evaluate(() => {
      const seen = ((window as any).seen = [] as { headline: string; says: string; line: string; width?: number; beside: boolean; h: number }[]);
      const look = () => {
        const step = document.querySelector<HTMLElement>(".round-page .progress");
        const now = { headline: document.querySelector("h1")?.textContent ?? "", says: `${document.querySelector(".round-top p")?.textContent} ${step?.textContent}`, line: document.querySelector(".round-line b")?.textContent ?? "", width: step?.offsetWidth, beside: !!step && !!document.querySelector(".round-page .beside"), h: document.documentElement.scrollHeight };
        if (JSON.stringify(seen.at(-1)) !== JSON.stringify(now)) seen.push(now);
        requestAnimationFrame(look);
      };
      look();
    });
    await button.click();
    await expect(page).toHaveURL(new RegExp(`#/round/${id}$`));
    await expect(main.getByTestId("round-headline")).toHaveText(new RegExp(`^Round ${id} is settled`));
    await expect(main.getByTestId("round-headline")).toContainText("paid out");
    const seen = (await page.evaluate(() => (window as any).seen)) as { headline: string; says: string; line: string; width?: number; beside: boolean; h: number }[];
    const said = seen.map((s) => s.headline).filter((h, i, all) => h !== all[i - 1]);
    expect(said.filter((h) => h.startsWith("You are taking out")), said.join(" | ")).toHaveLength(1);
    expect(said.filter((h) => h.startsWith("This page is finishing")), said.join(" | ")).toHaveLength(1);
    expect(seen.filter((s) => s.says.includes("closing it now") && /Paying out|difference/.test(s.says)), "not closing it any more once it pays out").toEqual([]);
    expect(seen.filter((s) => s.says.includes("The round is closed now")).length, "seen on the way").toBeGreaterThan(0);
    expect(seen.filter((s) => s.says.includes("The round is closed now") && s.line.endsWith("open")), "closed, and called open beside it").toEqual([]);
    expect(seen.filter((s) => s.beside || (s.width !== undefined && s.width < 400)), "the step has room, and stands alone beside the button").toEqual([]);
    expect(Math.max(...seen.map((s) => s.h)), "one screen all the way").toBeLessThanOrEqual(1080);
    const sum = main.locator(".ui-sum > li");
    await expect(sum).toHaveText([/^in\s*300\.00$/, /^out\s*80\.00$/, /^Venus saw into Venus\s*220\.00$/]);
    await expect(main.getByTestId("disclosed-label")).toHaveText(`80 is this wallet's own amount, read here. 300 adds up amounts we chose and gave to this page; it did not read them from the chain. ${IT_CHECKED}`);
    // The sentence has named Ben's own amount: no rows that say it again.
    await expect(main.getByTestId("member-row")).toHaveCount(0);
    const [came, went, saw] = await Promise.all([0, 1, 2].map((i) => fontSize(sum.nth(i).locator("[data-money]"))));
    expect(saw!, "the largest of the three").toBeGreaterThan(Math.max(came!, went!));
    // The line of the settlement is the chain's: its hash emitted the event, in the block that the pool recorded.
    const { settledBlock } = await readRound(pc, d, id);
    await expect(main.getByTestId("tx-line")).toContainText(`Settled`);
    await expect(main.getByTestId("tx-line")).toContainText(`block ${settledBlock!.toLocaleString("en-US")}`);
    const hash = (await main.getByTestId("tx-line").locator("a").first().getAttribute("title")) as Address;
    expect(Number((await pc.getTransactionReceipt({ hash })).blockNumber)).toBe(settledBlock);
    await expect(main.getByTestId("finish-round")).toHaveCount(0);
    await oneScreen(page, "the result");
    for (const part of [sum.nth(2), main.getByTestId("disclosed-label"), main.getByTestId("tx-line")]) await expect(part).toBeInViewport({ ratio: 1 });
    await pictures(page, "result");

    const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 } });
    const stranger = await context.newPage();
    await openRoundPage(stranger, id);
    await expect(roundPage(stranger).locator(".ui-sum > li")).toHaveText([/^in\s*sealed$/, /^out\s*sealed$/, /220\.00$/]);
    await stranger.waitForTimeout(3_000);
    await expect(stranger.locator("[data-money]")).toHaveText(["220.00"]);
    await expectNoAmount(stranger.locator("main"), /\b(300|80|200|60|40)(\.00)?\b/);
    await expect(stranger.getByTestId("disclosed-label")).toHaveCount(0);
    await oneScreen(stranger, "the result, for a stranger");
    await pictures(stranger, "result-stranger");
    await context.close();
  });

  test("who puts in and takes out in one round keeps both; a handle that is not read leaves \"sealed\" alone", async ({ page }) => {
    const both = wallet();
    await giveBalance(both.account, 100n);
    await emptyRound();
    await joinAs(HOUSE[0], 60n);
    const a = await as(both.account);
    await a.addToPool(50n * DOLLAR);
    await a.leave(await inShares(20n));
    // Slow: the one question for everybody's handles gets no answer for now.
    const pendingOf = toFunctionSelector("pendingOf(uint256,address)").slice(2);
    let hold = true;
    let held = 0;
    await page.route(isRpc, (route) => {
      if (!hold || !(route.request().postData() ?? "").includes(pendingOf)) return route.continue();
      held++;
      return route.abort();
    });
    await visitor(page, useTestKey, both.key);
    const { id } = await openRound();
    await openRoundPage(page, id);
    const row = memberRow(page, both.address);
    await expect(row.getByTestId("moving")).toHaveText("putting in and taking out");
    await expect.poll(() => held).toBeGreaterThan(0);
    await expect(page.getByTestId("member-row")).toHaveCount(2);
    await expect(page.getByTestId("handle")).toHaveCount(0);
    for (const seal of await page.getByTestId("member-row").all()) await expect(seal.getByTestId("sealed-amount")).toHaveText("sealed");
    hold = false;
    await expect(row.getByTestId("handle"), "one for each way").toHaveCount(2, { timeout: 45_000 });
    await expect(memberRow(page, HOUSE[0].address).getByTestId("handle")).toHaveCount(1);
    await row.getByTestId("show-mine").click();
    await expect(row.getByTestId("own-pending")).toHaveText("50.00 in 20.00 out");
    await pictures(page, "both-sides");
    await emptyRound();
  });

  test("too few members: how many are missing, the reason when one presses all the same, and one's part back", async ({ page }) => {
    await emptyRound();
    await visitor(page);
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await openRoundPage(page);
    const main = roundPage(page);
    await expect(page.locator("h1")).toHaveText("You are putting in 100.00U");
    await expect(main.getByTestId("round-status")).toContainText("It needs 2 more members to close, and nothing happens until then.");
    await expect(main.locator(".round-line")).toContainText(`Round ${id}, open 1 member 3 needed`);
    await expect(main.getByTestId("round-ours"), "a wallet without a name is not called ours").toHaveCount(0);
    await expect(page.locator(".beside")).toHaveCount(0);
    await pictures(page, "too-few");
    await main.getByTestId("close-round").click();
    await expect(main.getByTestId("round-held")).toContainText("Round held. 1 of 3 members.");
    await pictures(page, "held");
    await main.getByTestId("take-back").click();
    await expect.poll(async () => (await openRound()).members.length).toBe(0);
    await expect(main.locator("h1")).not.toContainText("You are");
    await expect(main.getByTestId("member-row")).toHaveCount(0);
    await pictures(page, "nobody");
  });

  test("a round that one side used: the net is called that side's total, and no total is called sealed", async ({ page }) => {
    await seatHouse();
    await joinAs(PAYER, 100n);
    const { id } = await openRound();
    await openRoundPage(page);
    // Without a wallet: the same rows, and where to get one instead of the button.
    await expect(roundPage(page).getByTestId("round-ours")).toHaveText("2 of these 3 are ours");
    await expect(page.getByTestId("close-round")).toHaveCount(0);
    await expect(roundPage(page).locator(".beside")).toContainText("Once it closes, nobody can take their part back.");
    await expect(roundPage(page).locator(".beside")).toContainText("Choose a wallet to press the button.");
    await expect(page.getByTestId("round-wallet")).toHaveText("Choose a wallet");
    await pictures(page, "open-visitor");
    await (await as(PAYER)).finishRound();
    await expect(page.getByTestId("one-sided")).toHaveText("Nobody left in this round, so the net is the join total: public. Each person's own amount stays sealed.");
    await expect(page.locator(".ui-sum > li")).toHaveCount(1);
    await expect(page.locator(".ui-sum")).toContainText("200.00");
    await expect(page.locator(".ui-sum")).not.toContainText("sealed");
    await oneScreen(page, "a round with joins alone");
    await pictures(page, "one-sided");

    // What stands behind it, on a page without buttons.
    await openRoundDetails(page, id);
    const panel = panelOf(page, id);
    await expect(panel.getByTestId("round-lines")).toContainText("Net 200.00 U into Venus");
    await expect(panel.locator(".stepper li.done")).toHaveCount(4);
    await expect(panel.getByTestId("seal-proof"), "open, not folded away").toContainText("Net: publicly decryptable, on purpose.");
    for (const press of ["finish-round", "close-round", "take-back", "rescue-round"]) await expect(page.getByTestId(press)).toHaveCount(0);
    expect(await inCorner(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight), "screens").toBeLessThanOrEqual(2.2);
    await pictures(page, "details");
    await page.getByTestId("round-back").click();
    await expect(page).toHaveURL(new RegExp(`#/round/${id}$`));
    await openRoundPage(page, id).then(() => page.goto(`/#/round/${id + 50}`));
    await expect(page.locator("h1")).toHaveText(`Round ${id + 50} does not exist`);
  });

  test("settled by somebody else and unpaid: the page pays everyone, and the reminder is on the other pages until then", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const line = page.getByTestId("round-reminder");
    const everywhere = async (check: () => Promise<void>) => {
      for (const path of ["/pay", "/cash-out", "/wallet"]) {
        await page.goto(`/#${path}`);
        await expect(page.locator("main")).toBeVisible();
        await check();
      }
    };
    await everywhere(async () => {
      await expect(line).toContainText(`You are in round ${id}.`);
      for (const [width, height] of [[1920, 1080], [1440, 900], [390, 844]] as const) {
        await page.setViewportSize({ width, height });
        expect(await inView(line), `without scrolling at ${width} x ${height}`).toBe(true);
      }
      await page.setViewportSize({ width: 1920, height: 1080 });
    });
    const keeper = await as(PAYER);
    await keeper.close();
    await keeper.settle(id, await keeper.decryptNet(id));
    await expect(line).toContainText(`Round ${id} is settled.`);
    await line.getByRole("link", { name: "See the round" }).click();
    const main = roundPage(page);
    await expect(main).toContainText("0 of 3 members paid out; yours is still to come.");
    await expect(main.getByTestId("finish-round")).toHaveText("Pay out this round");
    await expect(main.getByTestId("finish-round")).toHaveClass(/secondary/);
    await pictures(page, "unpaid");
    await main.getByTestId("finish-round").click();
    await expect(main).toContainText(`Round ${id} is settled and paid out.`);
    await expect(main.getByTestId("finish-round")).toHaveCount(0);
    await everywhere(async () => {
      await page.waitForTimeout(1_500);
      await expect(line, "nothing is left to press").toHaveCount(0);
    });
  });

  test("where the sums come from: a guest in the round and every amount published, with no wallet, with one that read its own, and after Disconnect", async ({ page, browser, baseURL }) => {
    const [ana, ben, guest] = [wallet(), wallet(), wallet()];
    const isGuest = (route: Route) => route.fulfill({ json: [{ address: guest.address, privateKey: guest.key, label: "Guest 1" }] });
    await page.context().route("**/guest-wallets.json", isGuest);
    for (const who of [ana, guest]) await gas(who.address);
    await giveBalance(ben.account, 100n);
    await emptyRound();
    await joinAs(guest.account, 30n);
    await joinAs(ana.account, 137n);
    await (await as(ben.account)).leave(await inShares(20n));
    const { id } = await openRound();
    const labels = { [ana.address]: { label: "Ana" }, [ben.address]: { label: "Ben" } };
    const all = { joins: { [guest.address]: "30000000", [ana.address]: "137000000" }, exits: { [ben.address]: "20000000" } };
    const publish = (sides: object) => ({ labels, disclosed: { [disclosedKey(d.pool, id)]: sides as typeof all } });

    // Ben opens his own amount before the round is over, and closes it.
    await visitor(page, useTestKey, ben.key, publish({ joins: all.joins, exits: {} }));
    await openRoundPage(page);
    await roundPage(page).getByTestId("show-mine").click();
    await expect(page.locator("h1")).toContainText("20.00");
    await roundPage(page).getByTestId("close-round").click();
    const label = roundPage(page).getByTestId("disclosed-label");
    await expect(label).toHaveText(`167 and 20 add up 3 members' amounts, 1 read by this browser's own wallet and 2 disclosed by us, not readable on chain. ${CHECKED}`);
    // Measured once everyone is paid: until then the button to pay out may stand there for a moment.
    await expect(roundPage(page).getByTestId("round-headline")).toContainText("paid out");
    await pictures(page, "result-mixed");
    // The sentence does not say which amount was his, so his row does. That makes four, on a page that the film does not show.
    await expect(memberRow(page, ben.address).getByTestId("own-pending")).toHaveText("20.00");
    await oneScreen(page, "the result, partly read here", 4);

    // The same browser without a wallet, in a tab of its own: Ben's amount is still stored there, and is his alone.
    const sealed = [/^in\s*sealed$/, /^out\s*sealed$/, /147\.00$/];
    const other = await page.context().newPage();
    await other.addInitScript((cast) => sessionStorage.setItem("float.cast", cast), JSON.stringify(publish({ joins: all.joins, exits: {} })));
    await openRoundPage(other, id);
    await expect(other.getByTestId("signer-address")).toHaveCount(0);
    expect(await other.evaluate(() => JSON.stringify({ ...localStorage })), "it is there").toContain(ben.address.toLowerCase());
    await expect(roundPage(other).locator(".ui-sum > li")).toHaveText(sealed);
    await other.waitForTimeout(3_000);
    await expect(other.locator("[data-money]")).toHaveText(["147.00"]);
    await other.close();
    // And with "Disconnect" in the tab that showed it.
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(roundPage(page).locator(".ui-sum > li")).toHaveText(sealed);
    await expect(label).toHaveCount(0);

    // QA's case: another browser, no wallet, nothing read, everything published. An outsider sees the net, and what we published only
    // on the details page, one link away. A wallet that is not in the round is an outsider too.
    const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 } });
    await context.route("**/guest-wallets.json", isGuest);
    const stranger = await context.newPage();
    await stranger.addInitScript((cast) => sessionStorage.setItem("float.cast", cast), JSON.stringify(publish(all)));
    await openRoundPage(stranger, id);
    const netAlone = async (who: Page) => {
      await expect(roundPage(who).locator(".ui-sum > li")).toHaveText(sealed);
      await who.waitForTimeout(3_000);
      await expect(who.locator("[data-money]")).toHaveText(["147.00"]);
      for (const gone of ["disclosed-label", "not-adding", "moved-vs-seen"]) await expect(who.getByTestId(gone)).toHaveCount(0);
      await expectNoAmount(who.locator("main"), /\b(167|20|137|30)(\.00)?\b/);
    };
    await netAlone(stranger);
    await pictures(stranger, "result-disclosed");
    const elsewhere = await (await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 } })).newPage();
    await visitor(elsewhere, useTestKey, wallet().key, publish(all));
    await openRoundPage(elsewhere, id);
    await netAlone(elsewhere);
    await elsewhere.context().close();
    await roundPage(stranger).getByTestId("round-details").click();
    await expect(stranger.getByTestId("disclosed-label")).toContainText(`167 and 20 are amounts disclosed by us (not readable on chain). ${CHECKED}`);
    await expect(stranger.locator("main")).not.toContainText("read by this browser");

    // Published amounts that do not fit the net are not shown, and that is said.
    await disclose(stranger, d.pool, id, { joins: { [ana.address]: 138 } });
    await expect(stranger.getByTestId("not-adding")).toHaveText(NOT_ADDING);
    await expectNoAmount(stranger.locator("main"), /\b(168|167)\b/);
    await openRoundPage(stranger, id);
    await netAlone(stranger);
    await context.close();
    // A member is told on the page of the round itself.
    await useTestKey(page, ben.key);
    await disclose(page, d.pool, id, { joins: { [ana.address]: 138 } });
    await openRoundPage(page, id);
    await expect(roundPage(page).getByTestId("not-adding")).toHaveText(NOT_ADDING.replace("The amounts", "With what this browser's own wallet read, the amounts"));
    await expect(roundPage(page).locator(".ui-sum > li")).toHaveText(sealed);
    await pictures(page, "result-not-adding");
  });

  test("while payouts are still to come, with a browser wallet that will ask for each: the longest result of a round is one screen", async ({ page }) => {
    const [ana, ben, guest] = [wallet(), wallet(), wallet()];
    await page.context().route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address: guest.address, privateKey: guest.key, label: "Guest 1" }] }));
    for (const who of [ana, guest]) await gas(who.address);
    await giveBalance(ben.account, 100n);
    await emptyRound();
    await joinAs(guest.account, 30n);
    await joinAs(ana.account, 137n);
    await (await as(ben.account)).leave(await inShares(20n));
    const { id } = await openRound();
    const labels = { [ana.address]: { label: "Ana" }, [ben.address]: { label: "Ben" } };
    await visitor(page, (p, key) => installInjectedWallet(p, key).then(() => undefined), ben.key, {
      labels, disclosed: { [disclosedKey(d.pool, id)]: { joins: { [guest.address]: "30000000", [ana.address]: "137000000" }, exits: {} } },
    });
    await openRoundPage(page);
    const main = roundPage(page);
    await main.getByTestId("show-mine").click();
    await expect(page.locator("h1")).toContainText("20.00");
    const keeper = await as(PAYER);
    await keeper.close();
    await keeper.settle(id, await keeper.decryptNet(id));
    await openRoundPage(page, id);
    await expect(main.getByTestId("disclosed-label")).toContainText("167 and 20 add up 3 members' amounts");
    await expect(main.getByTestId("finish-round")).toHaveText("Pay out this round");
    await expect(main).toContainText("Your wallet will ask up to 3 times");
    await expect(main.getByTestId("own-pending")).toHaveText("20.00");
    await oneScreen(page, "the result with its payouts to come", 4);
    await pictures(page, "result-unpaid-injected");
    // The amounts that do not fit take their place with one more sentence.
    await disclose(page, d.pool, id, { joins: { [ana.address]: 138 } });
    await expect(main.getByTestId("not-adding")).toBeVisible();
    await expect(main.getByTestId("finish-round")).toBeVisible();
    await oneScreen(page, "amounts that do not fit, with payouts to come", 4);
    await keeper.finishRound().catch(() => []);
  });

  test("after the settlement a member sees their own amount in their own row, and nobody else's; and the sentence says what was given to the page", async ({ page }) => {
    const [ana, ben, cy] = [wallet(), wallet(), wallet()];
    for (const who of [ana, cy]) await gas(who.address);
    await giveBalance(ben.account, 100n);
    await emptyRound();
    // Amounts that no round or block number on this chain can be taken for.
    await joinAs(ana.account, 461n);
    await joinAs(cy.account, 443n);
    await (await as(ben.account)).leave(await inShares(30n));
    const { id } = await openRound();
    const labels = Object.fromEntries([[ana, "Ana"], [ben, "Ben"], [cy, "Cy"]].map(([who, label]) => [(who as typeof ana).address, { label: label as string, team: "test wallet" }]));

    // A key counts from the next load of the page.
    const use = async (key: Parameters<typeof useTestKey>[1]) => (await useTestKey(page, key), await page.reload());

    // Ana and Ben both open theirs in this browser; nothing is given to the page.
    await visitor(page, useTestKey, ana.key, { labels, disclosed: {} });
    await openRoundPage(page);
    const main = roundPage(page);
    await main.getByTestId("show-mine").click();
    await expect(page.locator("h1")).toContainText("461.00");
    await use(ben.key);
    await openRoundPage(page);
    await main.getByTestId("show-mine").click();
    await expect(page.locator("h1")).toContainText("30.00");
    await main.getByTestId("close-round").click();

    const sum = main.locator(".ui-sum > li");
    const sealed = [/^in\s*sealed$/, /^out\s*sealed$/, /874\.00$/];
    await expect(main.getByTestId("round-headline")).toHaveText(new RegExp(`^Round ${id} is settled`));
    await expect(memberRow(page, ben.address).getByTestId("own-pending")).toHaveText("30.00");
    await expect(memberRow(page, ben.address)).toContainText("Ben, you");
    await expect(memberRow(page, ben.address).getByTestId("moving")).toHaveText("left");
    await expect(main.getByTestId("member-row"), "one row, so that the page stays one screen").toHaveCount(1);
    await expect(sum).toHaveText(sealed);
    await expect(page.locator("[data-money]")).toHaveText(["874.00", "30.00"]);
    for (const gone of ["disclosed-label", "not-adding", "show-mine"]) await expect(main.getByTestId(gone)).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage })), "what Ana opened is kept here").toContain(ana.address.toLowerCase());
    await expectNoAmount(page.locator("main"), /\b(461|443|904)(\.00)?\b/);
    // Measured once everyone is paid: until then the button to pay out may stand there for a moment.
    await expect(roundPage(page).getByTestId("round-headline")).toContainText("paid out");
    await oneScreen(page, "the result, with only this wallet's own amount");
    await pictures(page, "result-own");

    // The details page: the same row, and no figures for the two sums.
    await main.getByTestId("round-details").click();
    const rows = page.getByTestId("member-row");
    await expect(rows).toHaveCount(3);
    await expect(page.getByTestId("own-pending")).toContainText("Your 30.00 out");
    await expect(rows.getByTestId("sealed-amount").filter({ hasText: /^\s*sealed$/ })).toHaveCount(2);
    await expect(page.getByTestId("moved-vs-seen")).toHaveCount(0);
    await expectNoAmount(page.locator("main"), /\b(461|443|904)(\.00)?\b/);
    await shot(page, "r3-details-own-1920");

    // Cy opened nothing here, so there is nothing to show; the same without a wallet.
    await use(cy.key);
    await openRoundPage(page, id);
    await expect(sum).toHaveText(sealed);
    await page.waitForTimeout(2_000);
    await expect(page.locator("[data-money]")).toHaveText(["874.00"]);
    await expect(rows).toHaveCount(0);

    // All amounts given to the page. Cy read none of them; Ana read a part of one side; Ben the whole of his.
    await disclose(page, d.pool, id, { joins: { [ana.address]: 461, [cy.address]: 443 }, exits: { [ben.address]: 30 } });
    const label = main.getByTestId("disclosed-label");
    await expect(label).toHaveText(`904 and 30 add up amounts we chose and gave to this page; it did not read them from the chain. ${IT_CHECKED}`);
    await oneScreen(page, "the result, all given to the page");
    await pictures(page, "result-given");
    await use(ana.key);
    await openRoundPage(page, id);
    await expect(label).toHaveText(`904 and 30 are made of amounts we chose. This wallet's own amount, 461, was read here; we gave the others to this page, and it did not read them from the chain. ${IT_CHECKED}`);
    await expect(rows).toHaveCount(0);
    await oneScreen(page, "the result, a part read here");
    await pictures(page, "result-part");
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(sum).toHaveText(sealed);
    await expect(rows).toHaveCount(0);
    await expect(page.locator("[data-money]")).toHaveText(["874.00"]);
  });

  test("an even round: the little that went to Venus is shown in full, and a net of zero went nowhere", async ({ page }) => {
    const ben = wallet();
    await giveBalance(ben.account, 100n);
    await emptyRound();
    for (const dollars of [30n, 20n]) {
      const { account } = wallet();
      await gas(account.address);
      await joinAs(account, dollars);
    }
    await (await as(ben.account)).leave(await inShares(50n));
    const { id } = await openRound();
    await (await as(PAYER)).finishRound();
    const { netSupply, netRedeem } = await readRound(pc, d, id);
    expect(netRedeem).toBe(0n);
    expect(netSupply! > 0n && netSupply! < 5_000n, `${netSupply} went in, by rounding`).toBe(true);
    const tiny = (Number(netSupply) / 1e6).toFixed(6).replace(/0+$/, "");
    await openRoundPage(page, id);
    const net = roundPage(page).getByTestId("round-net");
    await expect(net).toHaveText(new RegExp(`^Venus saw into Venus\\s*${tiny.replace(".", "\\.")}$`));
    await oneScreen(page, "an even round");
    await pictures(page, "result-even");
    await openRoundDetails(page, id);
    await expect(panelOf(page, id).getByTestId("round-net")).toContainText(`Net ${tiny} U into Venus`);

    // Simulated: the mock chain always rounds up a little, so the node's answer for this round is changed on its way.
    await page.route(isRpc, async (route) => {
      const answer = await route.fetch();
      const call = encodeFunctionData({ abi: abis.pool, functionName: "rounds", args: [BigInt(id)] }).slice(2);
      const text = await answer.text();
      if (!(route.request().postData() ?? "").includes(call)) return route.fulfill({ response: answer, body: text });
      const word = (n: bigint) => n.toString(16).padStart(64, "0");
      return route.fulfill({ response: answer, body: text.replace(word(netSupply!), word(0n)) });
    });
    await page.reload();
    await expect(panelOf(page, id).getByTestId("round-net")).toContainText("Net 0.00 U, nothing went to Venus");
    await expect(panelOf(page, id).locator(".stepper")).toContainText("Nothing went to Venus");
    await expect(page.locator("main")).not.toContainText(/Sent to Venus|into Venus/);
    await openRoundPage(page, id);
    await expect(net).toHaveText(/^Venus saw nothing went to Venus\s*0\.00$/);
    await pictures(page, "result-zero");
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });

  test("the node answers the sending with an error of its own: no raw words, and that it may have gone through", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "50.00");
    const { id } = await openRound();
    await openRoundPage(page);
    // With too little gas the close fails in its block, and the mock node then answers the sending with an error although it took it.
    await page.route(isRpc, (route) => {
      const call = JSON.parse(route.request().postData() ?? "{}");
      return call.method === "eth_estimateGas" ? route.fulfill({ contentType: "application/json", body: JSON.stringify({ jsonrpc: "2.0", id: call.id, result: "0x11170" }) }) : route.continue();
    });
    await page.getByTestId("close-round").click();
    const error = roundPage(page).getByTestId("action-error");
    await expect(error).toHaveText(/^No confirmation of the last step came from .+\. The last step may have gone through all the same\. Check your balance and the list of transactions before you try again\.$/);
    await expect(page.locator("main")).not.toContainText(/Missing or invalid|parameters/);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.getByTestId("close-round").click();
    await expect(roundPage(page)).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("a failed press is said beside the button, and the button can be pressed again", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await openRoundPage(page);
    let refuse = true;
    await page.route(isRpc, (route) => (refuse && /eth_(sendRawTransaction|estimateGas)/.test(route.request().postData() ?? "") ? route.abort() : route.continue()));
    await page.getByTestId("close-round").click();
    await expect(roundPage(page).getByTestId("action-error")).toBeInViewport({ ratio: 1 });
    // On a phone as well: with one's own amount open, and after a reload, when it is sealed and has a button of its own.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const sealed of [false, true]) {
      if (sealed) {
        await page.goto("about:blank");
        await openRoundPage(page);
        await expect(page.getByTestId("show-mine")).toBeVisible();
        await page.getByTestId("close-round").click();
      }
      await expect(roundPage(page).getByTestId("action-error")).toBeVisible();
      await page.evaluate(() => scrollTo(0, 0));
      await expect(roundPage(page).getByTestId("action-error"), sealed ? "own amount sealed" : "own amount open").toBeInViewport({ ratio: 1 });
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    }
    refuse = false;
    await page.getByTestId("close-round").click();
    await expect(roundPage(page)).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("a refused press on a closed round, on a phone: what went wrong is on the first screen, under the button", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    await openRoundPage(page, id);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(isRpc, (route) => (/eth_(sendRawTransaction|estimateGas)/.test(route.request().postData() ?? "") ? route.abort() : route.continue()));
    await page.getByTestId("finish-round").click();
    const error = roundPage(page).getByTestId("action-error");
    await expect(error).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => scrollTo(0, 0));
    await shot(page, "closed-refused-390");
    await expect(error).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("finish-round")).toBeInViewport({ ratio: 1 });
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.getByTestId("finish-round").click();
    await expect(roundPage(page)).toContainText(`Round ${id} is settled and paid out.`, { timeout: 60_000 });
  });

  // Last: it moves the chain's clock an hour ahead.
  test("closed, then late, then rescued: each with its sentence, and rescue from the page", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "12.00");
    const { id } = await openRound();
    await (await as(PAYER)).close();
    await openRoundPage(page);
    const main = roundPage(page);
    await expect(main).toContainText(`Round ${id} is closed. Next: try to finish it.`);
    await expect(main.getByTestId("round-state")).toHaveText("closed");
    await pictures(page, "closed");
    await advance(3_700);
    await expect(main.getByTestId("rescue-round")).toHaveText("Rescue this round", { timeout: 45_000 });
    await pictures(page, "late");
    await main.getByTestId("rescue-round").click();
    await expect(main.getByTestId("round-state")).toHaveText("rescued");
    await expect(main.getByTestId("rescued-note")).toContainText("choose a different amount");
    for (const press of ["rescue-round", "finish-round", "close-round"]) await expect(main.getByTestId(press)).toHaveCount(0);
    await expect(page.locator(".ui-sum"), "nothing went to Venus").toHaveCount(0);
    await pictures(page, "rescued");
  });
});

// Reads only: no wallet is used, and nothing is pressed but links and the look-up.
test.describe("the page of a round on the testnet", () => {
  test.skip(LOCAL, "about chain 97");
  test.use({ viewport: { width: 1920, height: 1080 } });
  const SLOW = { timeout: 90_000 };
  const chain = createPublicClient({ chain: bscTestnet, transport: http(WEB_RPCS_97[0]) }) as PublicClient;
  const d97 = getDeployment("main", 97);
  /** The open round, and the last one that was settled. */
  const rounds = async () => {
    const open = await readRound(chain, d97, Number(await chain.readContract({ address: d97.pool, abi: abis.pool, functionName: "currentRound" })));
    for (let id = open.id - 1; id > 0; id--) {
      const round = await readRound(chain, d97, id);
      if (round.state === "settled") return { open, settled: round };
    }
    throw new Error("no settled round");
  };

  test("the open round with its handles, and a settled one with what Venus saw and its transaction", async ({ page }) => {
    const { open, settled } = await rounds();
    await openRoundPage(page, open.id);
    await expect(roundPage(page).getByTestId("round-state")).toHaveText("open", SLOW);
    await expect(page.getByTestId("member-row")).toHaveCount(open.members.length, SLOW);
    await expect(page.getByTestId("close-round"), "not without a wallet").toHaveCount(0);
    for (const who of open.members) {
      const pair = (await chain.readContract({ address: d97.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(open.id), who] })) as readonly string[];
      const there = pair.filter((h) => !/^0x0*$/.test(h));
      await expect(memberRow(page, who).getByTestId("handle")).toHaveCount(there.length, SLOW);
      for (const [i, handle] of there.entries()) await expect(memberRow(page, who).getByTestId("handle").nth(i)).toHaveAttribute("title", handle);
    }
    await pictures(page, "97-open");
    await openRoundPage(page, settled.id);
    await expect(page.getByTestId("round-net")).toContainText(formatDollars(venusNet(settled).dollarUnits), SLOW);
    const line = page.getByTestId("tx-line");
    await expect(line).toContainText(`block ${settled.settledBlock!.toLocaleString("en-US")}`, SLOW);
    const hash = (await line.locator("a").first().getAttribute("title")) as Address;
    expect(Number((await chain.getTransactionReceipt({ hash })).blockNumber)).toBe(settled.settledBlock);
    await expect(line.getByRole("link", { name: "View on BscScan" })).toHaveAttribute("href", new RegExp(hash));
    await pictures(page, "97-result");
    await openRoundDetails(page, settled.id);
    await expect(page.getByTestId("seal-proof")).toContainText("Net: publicly decryptable, on purpose.", SLOW);
    await page.waitForTimeout(3_000);
    const screens = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
    console.log(`      details of round ${settled.id}: ${screens.toFixed(2)} screens`);
    expect(screens).toBeLessThanOrEqual(2.2);
    await pictures(page, "97-details");
  });

  test("private mode: the block of the settlement is there at once, its transaction only when it is asked for", async ({ page }) => {
    // The stand-in for the mixnet of private-network.spec.ts: it passes reads on, and notes the ones for a whole block.
    const { settled } = await rounds();
    const blocks: string[] = [];
    await page.exposeFunction("askNode", async (url: string, body: string) => {
      if (/"eth_getTransactionReceipt"|"eth_getBlockByNumber","params":\["0x[\da-f]+",true\]/.test(body)) blocks.push(body);
      return (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).text();
    });
    await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `export const setupMixTunnel = async () => {};
          export const getTunnelState = async () => ({ state: "ready" });
          export const mixFetch = async (url, init) => new Response(await window.askNode(String(url), String(init?.body ?? "")), { headers: { "content-type": "application/json" } });`,
      }));
    await page.goto(`/?route=nym#/round/${settled.id}`);
    const line = page.getByTestId("settled-block");
    await expect(line).toContainText(`block ${settled.settledBlock!.toLocaleString("en-US")}`, SLOW);
    await expect(page.getByTestId("tx-line")).toHaveCount(0);
    expect(blocks, "nothing was looked up for a receipt").toEqual([]);
    await line.getByRole("button", { name: "See the receipt" }).click();
    await expect(page.getByTestId("tx-line")).toContainText(`block ${settled.settledBlock!.toLocaleString("en-US")}`, SLOW);
    expect(blocks.length).toBeGreaterThan(0);
    const hash = (await page.getByTestId("tx-line").locator("a").first().getAttribute("title")) as Address;
    expect(Number((await chain.getTransactionReceipt({ hash })).blockNumber)).toBe(settled.settledBlock);
  });
});
