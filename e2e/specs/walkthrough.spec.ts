// Not a test run: `pnpm walkthrough <folder>` plays the demo script on the local mock chain and photographs it for readers
// who will not run the app (e2e/pictures.ts).
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { abis, getDeployment, readRound } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installInjectedWallet, isRpc, RPC, useTestKey } from "../fixtures";
import { addToPool, as, dev, finish, gas, giveBalance, joinAs, onLocalChain, openRound, PAYER, pc, seatHouse, openHistory, tab, visitor } from "../local";
import { picture as shot } from "../pictures";
import { expect, keyFile, nettedRound, openBalance, payBen, pool, roundPanel, script, SLOW, test, withKeeper } from "../stage";
import { lookOutside } from "../pages/outside";
import { openBalance as openCashOutBalance } from "../pages/cash-out";
import { go } from "../pages/entry";
import { disclose, openRoundDetails, openRoundPage, roundPage } from "../pages/round";
import { openPosition, openWallet } from "../pages/wallet";
import { card, closeCard } from "../pages/tx";

const DIR = process.env.FLOAT_WALKTHROUGH_DIR!;
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
async function openCard(page: Page, button: Locator) {
  await button.click();
  await expect(card(page).locator(".rows .row").first()).toBeVisible(SLOW);
}

test.describe("walkthrough", () => {
  test.describe.configure({ mode: "serial" });
  onLocalChain();
  test.use({ viewport: DESK, actionTimeout: 60_000 });
  test.beforeAll(() => {
    mkdirSync(DIR, { recursive: true });
    for (const f of readdirSync(DIR)) if (/^\d\d-.*\.png$|^index\.md$/.test(f)) rmSync(join(DIR, f));
  });

  test("golden path, A1 to A9", async ({ page, golden }) => {
    test.setTimeout(900_000);
    await page.goto("/");
    await shot(page, "A1", "home", "Opens the site", [page.getByTestId("headline"), page.getByTestId("who-for"), page.getByTestId("try-it")]);
    await page.goto("/#/how");
    await expect(page.getByTestId("live-numbers")).toContainText(/\d U/, SLOW);
    await shot(page, "A1", "how", "Opens How this works", [page.getByTestId("subhead"), page.getByTestId("trust-line"), page.getByTestId("plain-card")]);

    const g = await golden.at("staged");
    const { netted } = g.rounds;
    const desk = async (who: Parameters<typeof g.open>[0]) => {
      const p = await g.open(who);
      await p.setViewportSize(DESK);
      return p;
    };
    const ana = await desk("ana");
    await openBalance(ana);
    await shot(ana, "A2", "ana-balance", "Ana presses Show my balance", [ana.getByTestId("bal-total"), ana.locator(".split")]);
    await payBen(g, ana);
    await shot(ana, "A2", "ana-paid", "Ana pays Ben 80", [ana.getByTestId("sent-amount")]);
    await openHistory(ana);
    await openCard(ana, ana.getByTestId("activity-row").filter({ hasText: /Paid \d/ }).first().getByRole("button"));
    await shot(ana, "A2", "payment-card", "Ana presses What the explorer shows", [card(ana)]);
    await closeCard(ana);
    const ben = await g.open("ben", true);
    await openBalance(ben);
    await openPosition(ben);
    await shot(ben, "A2", "ben-phone", "Ben, on his phone, presses Show my balance", [ben.getByTestId("bal-total"), ben.getByTestId("received-amount"), ben.getByTestId("earning")]);

    await openRoundDetails(ana, netted);
    await shot(ana, "A3", "before", "Nothing yet: the joins of Cy and Dee wait in the open round", [roundPanel(ana, netted).getByTestId("round-members")]);
    await nettedRound(g, ana, ben);
    const round = roundPanel(ana, netted);
    await disclose(ana, pool().pool, netted, { joins: { [g.address("ana")]: 200 }, exits: { [g.address("ben")]: 80 } });
    await expect(round.getByTestId("moved-vs-seen")).toBeVisible(SLOW);
    await shot(ana, "A3", "netted-round", "Ben leaves with 80, Ana joins with 200, the keeper closes and settles", [round.getByTestId("round-lines"), round.getByTestId("moved-vs-seen")]);
    await openCard(ana, round.getByRole("button", { name: /^Sent to Venus/ }));
    await shot(ana, "A3", "settlement-card", "Ana opens the settlement's receipt", [card(ana)]);
    await closeCard(ana);

    const row = round.getByTestId("member-row").filter({ hasText: "Ben" });
    await expect(row.getByRole("button", { name: "Receipt" })).toBeEnabled(SLOW);
    await openCard(ana, row.getByRole("button", { name: "Receipt" }));
    await shot(ana, "A4", "ben-leave-card", "Ana opens the receipt of Ben's leave", [card(ana)]);
    await closeCard(ana);
    await expect(round.locator("details.technical")).toHaveAttribute("open", ""); // the page of the details has it open
    await expect(round.getByTestId("seal-proof")).toContainText("checked on chain at", SLOW);
    await shot(ana, "A4", "technical-details", "Ana opens Technical details", [round.getByTestId("seal-proof"), round.getByTestId("delta-table")]);

    const dee = await desk("dee");
    await tab(dee, "leave");
    await dee.getByTestId("leave-everything").click();
    await dee.getByTestId("leave-all").click();
    await expect(dee.getByTestId("leaving")).toBeVisible(SLOW);
    await openRoundPage(dee);
    await dee.getByTestId("close-round").first().click();
    const held = dee.getByTestId("round-held");
    await shot(dee, "A5", "round-held", "Dee leaves alone and presses Close round", [held]);
    await held.getByTestId("take-back").click();
    await expect(held).toHaveCount(0, SLOW);
    await expect(dee.getByTestId("pending-state")).toHaveCount(0, SLOW);
    await openHistory(dee);
    await shot(dee, "A5", "taken-back", "Dee presses Take it back", [dee.getByTestId("activity-row")]);

    await openBalance(ana);
    await lookOutside(ana, async () => {
      await expect(ana.getByTestId("outsider-worked-out").locator(".about li").filter({ hasText: "Ben" })).toContainText("nothing yet", SLOW);
      await shot(ana, "A6", "outsider", "Ana looks at what an outsider sees", [
        ana.getByTestId("outsider-public").locator(".nets"), ana.getByTestId("outsider-hidden"), ana.getByTestId("outsider-worked-out"),
      ]);
    });

    const fay = await desk("fay");
    await openBalance(fay);
    await openPosition(fay);
    const position = fay.getByTestId("position-value").or(fay.locator(".balance").getByTestId("position-card"));
    await expect(position).toContainText("Put in: 500.00 U", SLOW);
    await shot(fay, "A7", "position", "Fay presses Show my balance (the mock market pays no interest)", [position]);

    await go(ben, "#/cash-out");
    await openCashOutBalance(ben); // the page checks a cash-out against his own balance
    await ben.getByTestId("cash-out-amount").fill("80");
    await shot(ben, "A8", "cash-out-warning", "Ben presses Cash out and types 80, everything he was paid", [ben.getByTestId("reveal-warning")]);
    await ben.getByTestId("cash-out-amount").fill("30");
    await expect(ben.getByTestId("reveal-warning")).toHaveCount(0);
    await shot(ben, "A8", "cash-out-30", "Ben changes it to 30", [ben.getByTestId("cash-out-warning")]);
    await ben.getByTestId("cash-out-confirm").click();
    await expect(ben.getByTestId("cashed-out")).toBeVisible(SLOW);
    await shot(ben, "A8", "cashed-out", "Ben confirms", [ben.getByTestId("cashed-out")]);
    await openBalance(ben);
    await expect(ben.getByTestId("bal-private-dollars")).toHaveText(/^(49\.9\d|50\.00)$/, SLOW);
    const about = ana.getByTestId("worked-out").locator(".about li").filter({ hasText: "Ben" });
    await lookOutside(ana, async () => {
      await expect(about).toContainText("was paid at least 30.00", SLOW);
      await shot(ana, "A8", "worked-out", "Ana looks at what an outsider sees", [about]);
    });
    await openHistory(ana);
    await shot(ana, "A8", "payments", "Ana looks at My payments", [ana.getByTestId("my-payments")]);

    await go(ana, "#/limits");
    await shot(ana, "A9", "limits", "Ana opens All limits", [ana.getByTestId("if-fails"), ana.getByTestId("limits-panel").locator(":scope > ul"), ana.getByTestId("proof-links")]);
    await page.goto("/#/replay");
    await shot(page, "A9", "replay", "Opens the replay page; no run is recorded before the testnet deployment", [page.getByTestId("replay-empty")]);
  });

  test("judge alone: guest wallet, house keeper, nobody else", async ({ page }) => {
    test.setTimeout(600_000);
    await script(["tools/local-keys.mjs"]);
    await script(["scripts/guests.ts"]);
    const guests = JSON.parse(readFileSync(keyFile("guests/guest-wallets.json"), "utf8")) as { address: `0x${string}` }[];
    const d = getDeployment("main", 31337);
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await withKeeper(["--house", "--guests"], async () => {
      for (const { address } of guests) {
        await expect.poll(() => pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicIn", args: [address] }), { timeout: 120_000 }).toBeGreaterThan(0n);
        await gas(address);
      }
      await expect.poll(async () => (await openRound()).members.length, { timeout: 120_000 }).toBeGreaterThanOrEqual(2);
      const beat = "Judge alone";
      await page.goto("/");
      await page.getByTestId("try-it").click();
      await expect(page.getByTestId("wallet-guest")).toBeEnabled();
      await shot(page, beat, "choose-wallet", "Presses Try it on the home page", [page.locator(".wallets")]);
      await page.getByTestId("wallet-guest").click();
      await expect(page).not.toHaveURL(/#\/app$/);
      const { id } = await openRound();
      await openRoundDetails(page, id);
      const top = page.locator(".round", { has: page.getByTestId("house-note") }).first();
      await expect(top.getByTestId("house-note")).toContainText("2 house members", SLOW);
      await tab(page, "add"); // with a pool balance the page opens on paying
      await expect(page.getByTestId("add-to-pool")).toBeVisible(SLOW);
      await page.getByTestId("add-to-pool-amount").fill("100.00");
      await shot(page, beat, "guest-in", "Takes a guest wallet and types 100", [page.getByTestId("guest-note"), page.getByTestId("add-to-pool")]);
      await page.getByTestId("add-to-pool").click();
      await expect(page.getByTestId("added")).toBeVisible(SLOW);
      await openRoundDetails(page, id);
      const mine = roundPanel(page, id);
      await expect(mine.getByTestId("own-pending")).toContainText("Your 100.00 in", SLOW);
      await shot(page, beat, "joined", "Presses Add to the pool", [mine.locator(".house > p").first(), mine.getByTestId("independent-members")]);
      await openRoundPage(page, id);
      await page.getByTestId("close-round").or(page.getByTestId("finish-round")).click({ timeout: 20_000 }).catch(() => {}); // the keeper may be faster
      await expect(roundPage(page)).toContainText(`Round ${id} is settled`, SLOW);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await expect.poll(() => openBalance(page), SLOW).toBeGreaterThan(99);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await shot(page, beat, "settled", "Presses Finish this round, then Show my balance", [page.getByTestId("bal-total"), page.locator(".split")]);
      const before = await page.getByTestId("bal-total").innerText();
      await tab(page, "pay");
      await page.getByTestId("pay-to").fill(privateKeyToAccount(generatePrivateKey()).address);
      await page.getByTestId("pay-amount").fill("10");
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("sent-amount")).toBeVisible(SLOW);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await shot(page, beat, "paid", "Pays a new address 10", [page.getByTestId("sent-amount")]);
      await openBalance(page);
      await expect(page.getByTestId("bal-total")).not.toHaveText(before, SLOW);
      await go(page, "#/cash-out");
      await page.getByTestId("cash-out-amount").fill("25");
      await expect(page.getByTestId("cash-out-confirm")).toBeEnabled(SLOW);
      await page.getByTestId("cash-out-confirm").click();
      await expect(page.getByTestId("cashed-out")).toBeVisible(SLOW);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await shot(page, beat, "cashed-out", "Cashes out 25", [page.getByTestId("cashed-out")]);
    });
  });

  const EDGE = "Edge";
  test("no wallet in the browser, and an empty throwaway wallet", async ({ page }) => {
    await page.goto("/#/app");
    await page.getByTestId("wallet-connect").click();
    await shot(page, EDGE, "no-wallet", "Presses Connect my wallet in a browser without one", [page.locator(".you > [role=alert]")]);
    await page.getByTestId("wallet-throwaway").click();
    await shot(page, EDGE, "no-test-bnb", "Creates a throwaway wallet, which has no test BNB", [page.getByTestId("no-gas-note")]);
  });

  test("wrong network", async ({ page }) => {
    const key = generatePrivateKey();
    await gas(privateKeyToAccount(key).address);
    await installInjectedWallet(page, key, "0x1");
    await page.goto("/#/app");
    await shot(page, EDGE, "wrong-network", "Comes with a wallet set to another chain and declines to switch", [page.getByTestId("elsewhere")]);
  });

  test("the RPC is down", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await openBalance(page);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.route(isRpc, (route) => route.abort());
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("action-error")).toBeVisible({ timeout: 90_000 });
    await shot(page, EDGE, "rpc-down", "Presses Pay while the chain's node is unreachable", [page.getByTestId("chain-down"), page.getByTestId("action-error")]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.getByTestId("chain-retry").click();
    await expect(page.getByTestId("chain-down")).toHaveCount(0);
    await page.getByTestId("pay").click();
    await shot(page, EDGE, "rpc-back", "Presses Try again now once it is back, then Pay", [page.getByTestId("sent-amount")]);
  });

  test("phone width, 390 px", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    await expect(page.getByTestId("headline")).toBeVisible();
    const narrow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await narrow()).toBe(true);
    await shot(page, "Phone 390 px", "home", "Opens the site on a phone", [page.getByTestId("headline")]);
    await page.goto("/#/app");
    await expect(page.locator(".wallets")).toBeVisible();
    expect(await narrow()).toBe(true);
    await shot(page, "Phone 390 px", "app", "Opens the app on a phone", [page.locator(".wallets"), page.getByTestId("outside-link")]);
  });

  test("a rescued round, on the demo pool with the two-minute deadline", async ({ page }) => {
    const demo = getDeployment("rescue-demo", 31337);
    await visitor(page);
    await page.goto("/?pool=rescue-demo#/app");
    const id = Number(await pc.readContract({ address: demo.pool, abi: abis.pool, functionName: "currentRound" }));
    await joinAs(dev(5), 60n, demo);
    await joinAs(dev(6), 40n, demo);
    await addToPool(page, "12.00");
    await (await as(PAYER, demo)).close();
    await go(page, `#/round/${id}`); // the hash alone: ?pool stays
    await expect(roundPage(page).getByTestId("round-state")).toHaveText("closed");
    // The two minutes, on the mock chain's clock.
    await pc.request({ method: "evm_increaseTime", params: [125] } as never);
    await pc.request({ method: "evm_mine", params: [] } as never);
    await expect(page.getByTestId("rescue-round")).toBeVisible();
    await shot(page, "Edge rescue", "past-the-deadline", "Opens the rescue demo pool; three joined, someone closed the round, nobody settled it for two minutes", [roundPage(page).getByTestId("round-status"), page.getByTestId("rescue-round")]);
    await page.getByTestId("rescue-round").click();
    await expect(roundPage(page).getByTestId("round-state")).toHaveText("rescued");
    expect((await readRound(pc, demo, id)).rescued).toBe(true);
    await shot(page, "Edge rescue", "rescued-round", "Presses Rescue this round", [page.getByTestId("rescued-note")]);
    await openWallet(page);
    await expect(page.getByTestId("rescue-demo-note")).toBeVisible();
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await shot(page, "Edge rescue", "rescued", "Presses Show my balance", [page.getByTestId("rescue-demo-note"), page.locator(".private-line")]);
  });

  test("leaving alone, in public", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await openBalance(page);
    await tab(page, "leave");
    await page.getByTestId("leave-amount").fill("40");
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("leave-public-confirm")).toBeEnabled(SLOW);
    await shot(page, "Edge public exit", "warning", "Types 40 and presses Leave now, in public", [page.getByTestId("leave-public-warning")]);
    await page.getByTestId("leave-public-confirm").click();
    await openHistory(page);
    await expect(page.getByTestId("activity-row").filter({ hasText: "Left in public" })).toBeAttached(SLOW);
    await openHistory(page);
    const about = page.getByTestId("worked-out").locator(".about li", { has: page.locator(".tag-you") });
    await lookOutside(page, async () => {
      await expect(about).toContainText("left alone, in public", SLOW);
      await shot(page, "Edge public exit", "outside", "Looks at what an outsider sees", [about]);
    });
    await openHistory(page);
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await shot(page, "Edge public exit", "done", "Confirms", [page.getByTestId("activity-row").filter({ hasText: "Left in public" })]);
    await openCard(page, page.getByTestId("activity-row").filter({ hasText: "Left in public" }).getByRole("button"));
    await shot(page, "Edge public exit", "card", "Opens its receipt", [card(page)]);
  });
});
