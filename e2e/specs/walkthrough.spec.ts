// Not a test run: `pnpm walkthrough <folder>` plays the demo script on the local mock chain and photographs it for readers
// who will not run the app. The sentences in index.md are read off the page at the moment of the shot, never typed here.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { abis, getDeployment, readRound } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { installInjectedWallet, RPC, useTestKey } from "../fixtures";
import { addToPool, as, dev, finish, gas, giveBalance, joinAs, onLocalChain, openRound, panelOf, PAYER, pc, seatHouse, openHistory, tab, visitor } from "../local";
import { expect, keyFile, nettedRound, openBalance, payBen, roundPanel, script, SLOW, test, withKeeper } from "../stage";

const DIR = process.env.FLOAT_WALKTHROUGH_DIR!;
const DESK = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const lines: string[] = [];
const card = (page: Page) => page.getByTestId("explorer-card");
const closeCard = (page: Page) => card(page).getByRole("button", { name: "Close", exact: true }).click();
async function openCard(page: Page, button: Locator) {
  await button.click();
  await expect(card(page).locator(".rows .row").first()).toBeVisible(SLOW);
}

/** `says`: the parts of the page whose words matter in this shot. */
async function shot(page: Page, beat: string, name: string, did: string, says: Locator[]) {
  const words: string[] = [];
  for (const part of says) {
    await expect(part.first()).toBeVisible(SLOW);
    words.push((await part.first().innerText()).replace(/\s*\n\s*/g, " / ").replace(/\s+/g, " ").trim());
  }
  await expect(page.getByTestId("local-mock-badge")).toBeVisible();
  const cardOpen = await card(page).isVisible();
  if (!cardOpen) await page.evaluate(() => scrollTo(0, 0));
  const file = `${String(lines.length + 1).padStart(2, "0")}-${beat.replace(/\W+/g, "-")}-${name}.png`;
  // A card is a dialog over the window, so it is photographed as the window shows it.
  await page.screenshot({ path: join(DIR, file), fullPage: !cardOpen, animations: "disabled" });
  lines.push(`${lines.length + 1}. [${file}](${file}) | **${beat}** | ${did} | ${words.map((w) => `"${w}"`).join(" · ")}`);
  writeFileSync(
    join(DIR, "index.md"),
    [
      "# Float walkthrough",
      "",
      `Taken ${new Date().toISOString().slice(0, 10)} by \`pnpm walkthrough\` on the LOCAL MOCK CHAIN: nothing in these pictures is encrypted for real, no market pays interest, and none of it is evidence about BSC testnet. All wallets are ours and all amounts are seeded. The page, the contracts and every click are the real ones.`,
      "",
      "Each line: picture | beat of the demo script | what the user did | the words on screen that matter, read from the page (/ is a line break). Pictures show the whole page, except explorer cards, which show the window. On a phone the dark 'What an outsider sees' button stays at the bottom of the window; in a picture of the whole page it lies across the middle.",
      "",
      ...lines,
      "",
    ].join("\n"),
  );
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
    await expect(page.getByTestId("live-numbers")).toContainText(/\d U/, SLOW);
    await shot(page, "A1", "home", "Opens the site", [page.getByTestId("headline"), page.getByTestId("subhead"), page.getByTestId("trust-line"), page.getByTestId("plain-card"), page.getByTestId("float-card")]);

    const g = await golden.at("staged");
    const { staged, netted } = g.rounds;
    const desk = async (who: Parameters<typeof g.open>[0]) => {
      const p = await g.open(who);
      await p.setViewportSize(DESK);
      return p;
    };
    const ana = await desk("ana");
    await openBalance(ana);
    await expect(roundPanel(ana, netted)).toBeVisible(SLOW);
    await shot(ana, "A2", "ana-balance", "Ana presses Show my balance", [ana.getByTestId("bal-total"), ana.locator(".split"), roundPanel(ana, staged).getByTestId("round-lines")]);
    await payBen(g, ana);
    await shot(ana, "A2", "ana-paid", "Ana pays Ben 80", [ana.locator("p.done", { has: ana.getByTestId("sent-amount") })]);
    await openCard(ana, ana.locator("p.done", { has: ana.getByTestId("sent-amount") }).getByRole("button"));
    await shot(ana, "A2", "payment-card", "Ana presses What the explorer shows", [card(ana)]);
    await closeCard(ana);
    const ben = await g.open("ben", true);
    await openBalance(ben);
    await shot(ben, "A2", "ben-phone", "Ben, on his phone, presses Show my balance", [ben.getByTestId("bal-total"), ben.getByTestId("received-amount"), ben.getByTestId("earning")]);

    await shot(ana, "A3", "before", "Nothing yet: Cy's join waits in the open round", [roundPanel(ana, netted).getByTestId("round-members")]);
    await nettedRound(g, ana, ben);
    const round = roundPanel(ana, netted);
    await expect(round.getByTestId("moved-vs-seen")).toBeVisible(SLOW);
    await shot(ana, "A3", "netted-round", "Ben leaves with 80, Ana joins with 200, the keeper closes and settles", [round.getByTestId("round-lines"), round.getByTestId("moved-vs-seen")]);
    await openCard(ana, round.getByRole("button", { name: /^Sent to Venus/ }));
    await round.evaluate((e) => e.scrollIntoView()); // the page still scrolls beside the card
    await shot(ana, "A3", "settlement-card", "Ana opens the settlement's receipt", [card(ana)]);
    await closeCard(ana);

    const row = round.getByTestId("member-row").filter({ hasText: "Ben" });
    await expect(row.getByRole("button", { name: "Receipt" })).toBeEnabled(SLOW);
    await openCard(ana, row.getByRole("button", { name: "Receipt" }));
    await shot(ana, "A4", "ben-leave-card", "Ana opens the receipt of Ben's leave", [card(ana)]);
    await closeCard(ana);
    await round.locator("details.technical summary").click();
    await expect(round.getByTestId("seal-proof")).toContainText("checked on chain at", SLOW);
    await shot(ana, "A4", "technical-details", "Ana opens Technical details", [round.getByTestId("seal-proof"), round.getByTestId("delta-table")]);
    await round.locator("details.technical summary").click();

    const dee = await desk("dee");
    await tab(dee, "leave");
    await dee.getByTestId("leave-all").click();
    await expect(dee.getByTestId("leaving")).toBeVisible(SLOW);
    await dee.getByTestId("close-round").first().click();
    const held = dee.getByTestId("round-held");
    await shot(dee, "A5", "round-held", "Dee leaves alone and presses Close round", [held]);
    await held.getByTestId("take-back").click();
    await expect(held).toHaveCount(0, SLOW);
    await expect(dee.getByTestId("pending-state")).toHaveCount(0, SLOW);
    await openHistory(dee);
    await shot(dee, "A5", "taken-back", "Dee presses Take it back", [dee.locator(".round-empty"), dee.getByTestId("activity-row")]);

    await openBalance(ana);
    await expect(ana.getByTestId("outsider-worked-out").locator(".about li").filter({ hasText: "Ben" })).toContainText("nothing yet", SLOW);
    await shot(ana, "A6", "outsider", "Ana reads her balance beside what an outsider sees", [
      ana.getByTestId("bal-pool"), ana.getByTestId("outsider-public").locator(".nets"), ana.getByTestId("outsider-hidden"), ana.getByTestId("outsider-worked-out"),
    ]);

    const fay = await desk("fay");
    await openBalance(fay);
    const position = fay.getByTestId("position-value").or(fay.locator(".balance").getByTestId("position-card"));
    await expect(position).toContainText("Put in: 500.00 U", SLOW);
    await shot(fay, "A7", "position", "Fay presses Show my balance (the mock market pays no interest)", [position]);

    await ben.getByTestId("cash-out").click();
    await ben.getByTestId("cash-out-amount").fill("80");
    await shot(ben, "A8", "cash-out-warning", "Ben presses Cash out and types 80, everything he was paid", [ben.getByTestId("cash-out-warning"), ben.getByTestId("reveal-warning")]);
    await ben.getByTestId("cash-out-amount").fill("30");
    await expect(ben.getByTestId("reveal-warning")).toHaveCount(0);
    await shot(ben, "A8", "cash-out-30", "Ben changes it to 30", [ben.getByTestId("cash-out-warning")]);
    await ben.getByTestId("cash-out-confirm").click();
    await expect(ben.getByTestId("cashed-out")).toBeVisible(SLOW);
    await expect(ben.getByTestId("bal-private-dollars")).toHaveText(/^(49\.9\d|50\.00)$/, SLOW);
    await shot(ben, "A8", "cashed-out", "Ben confirms", [ben.getByTestId("cashed-out"), ben.getByTestId("bal-total"), ben.locator(".split")]);
    const about = ana.getByTestId("worked-out").locator(".about li").filter({ hasText: "Ben" });
    await expect(about).toContainText("was paid at least 30.00", SLOW);
    await openHistory(ana);
    await shot(ana, "A8", "worked-out-and-payments", "Ana looks at the outsider column and at My payments", [about, ana.getByTestId("my-payments")]);

    await ana.getByTestId("limits-link").click();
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
      const top = page.locator(".round", { has: page.getByTestId("house-note") }).first();
      await expect(top.getByTestId("house-note")).toContainText("2 house members", SLOW);
      await expect(page.getByTestId("add-to-pool")).toBeVisible(SLOW);
      const { id } = await openRound();
      await tab(page, "add");
      await page.getByTestId("add-to-pool-amount").fill("100.00");
      await shot(page, beat, "guest-in", "Takes a guest wallet and types 100", [page.getByTestId("guest-note"), top.locator(".house > p").first(), top.getByTestId("independent-members")]);
      await page.getByTestId("add-to-pool").click();
      const mine = roundPanel(page, id);
      await expect(mine.getByTestId("own-pending")).toContainText("Your 100.00 in", SLOW);
      await expect(page.getByTestId("added")).toBeVisible(SLOW);
      await shot(page, beat, "joined", "Presses Add to the pool", [page.getByTestId("next-step"), page.getByTestId("added"), mine.locator(".house > p").first(), mine.getByTestId("independent-members")]);
      await mine.getByTestId("finish-round").click({ timeout: 20_000 }).catch(() => {}); // the keeper may be faster
      await expect(mine.getByTestId("round-state")).toHaveText("settled", SLOW);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await expect(page.getByTestId("tab-pay")).toBeVisible(SLOW);
      await expect.poll(() => openBalance(page), SLOW).toBeGreaterThan(99);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await shot(page, beat, "settled", "Presses Finish this round, then Show my balance", [page.getByTestId("bal-total"), page.locator(".split"), mine.getByTestId("round-lines")]);
      await tab(page, "pay");
      await page.getByTestId("pay-to").fill(privateKeyToAccount(generatePrivateKey()).address);
      await page.getByTestId("pay-amount").fill("10");
      const before = await page.getByTestId("bal-total").innerText();
      await page.getByTestId("pay").click();
      await expect(page.getByTestId("sent-amount")).toBeVisible(SLOW);
      await expect(page.getByTestId("bal-total")).not.toHaveText(before, SLOW);
      await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
      await shot(page, beat, "paid", "Pays a new address 10", [page.locator("p.done", { has: page.getByTestId("sent-amount") }), page.getByTestId("bal-total")]);
      await page.getByTestId("cash-out").click();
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
    await shot(page, EDGE, "wrong-network", "Comes with a wallet set to another chain and declines to switch", [page.locator(".you > [role=alert]")]);
  });

  test("the RPC is down", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await visitor(page, useTestKey, key);
    await openBalance(page);
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dev(5).address);
    await page.getByTestId("pay-amount").fill("10");
    await page.route(`${new URL(RPC).origin}/**`, (route) => route.abort());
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
    await expect(page.getByTestId("live-numbers")).toContainText(/\d U/);
    const narrow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    expect(await narrow()).toBe(true);
    await shot(page, "Phone 390 px", "home", "Opens the site on a phone", [page.getByTestId("headline")]);
    await page.goto("/#/app");
    await expect(page.locator(".round").first()).toBeVisible();
    expect(await narrow()).toBe(true);
    await shot(page, "Phone 390 px", "app", "Opens the app on a phone", [page.locator(".wallets"), page.locator(".drawer-toggle")]);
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
    const round = panelOf(page, id);
    await expect(round.getByTestId("round-state")).toHaveText("closed");
    // The two minutes, on the mock chain's clock.
    await pc.request({ method: "evm_increaseTime", params: [125] } as never);
    await pc.request({ method: "evm_mine", params: [] } as never);
    await expect(round.getByTestId("rescue-round")).toBeVisible();
    await shot(page, "Edge rescue", "past-the-deadline", "Opens the rescue demo pool; three joined, someone closed the round, nobody settled it for two minutes", [page.getByTestId("rescue-demo-note"), round.locator(".warn"), round.getByTestId("rescue-round")]);
    await round.getByTestId("rescue-round").click();
    await expect(round.getByTestId("round-state")).toHaveText("rescued");
    expect((await readRound(pc, demo, id)).rescued).toBe(true);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-private-dollars")).toHaveText("1000.00");
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await shot(page, "Edge rescue", "rescued", "Presses Rescue this round, then Show my balance", [round.getByTestId("round-net"), round.getByTestId("rescued-note"), page.locator(".private-line")]);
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
    await expect(page.getByTestId("activity-row").filter({ hasText: "Left in public" })).toBeAttached(SLOW);
    await openHistory(page);
    const about = page.getByTestId("worked-out").locator(".about li", { has: page.locator(".tag-you") });
    await expect(about).toContainText("left alone, in public", SLOW);
    await expect(page.getByTestId("pending-state")).toHaveCount(0);
    await shot(page, "Edge public exit", "done", "Confirms", [page.getByTestId("activity-row").filter({ hasText: "Left in public" }), about]);
    await openCard(page, page.getByTestId("activity-row").filter({ hasText: "Left in public" }).getByRole("button"));
    await shot(page, "Edge public exit", "card", "Opens its receipt", [card(page)]);
  });
});
