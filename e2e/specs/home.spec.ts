// The first page: one recorded payment, the claim, who it is for, the way in; and what moved from it to "How this works".
import { readdirSync, readFileSync } from "node:fs";
import { abis, type EvidenceRun } from "@float/core";
import type { Locator } from "@playwright/test";
import { type Address, encodeFunctionResult, toFunctionSelector } from "viem";
import { expect, isRpc, LOCAL, test } from "../fixtures";
import { shot } from "../local";
import { layoutFaults, openPayment, PAID, payment, paymentFixture, readAs, stubPayment } from "../pages/home";
import { card, closeCard } from "../pages/tx";

const settle = JSON.parse(readFileSync(new URL("../../packages/core/test/fixtures/settle-receipt.json", import.meta.url), "utf8"));
const TX = `0x${"5e".repeat(32)}`;
/** Wholly inside the window without scrolling. */
const inView = (l: Locator) => l.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
});
const RUNS = new URL("../../evidence/runs/", import.meta.url);
const runs = readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, RUNS), "utf8")) as EvidenceRun);
const eliAlone = runs.find((r) => r.name === "publicexit-01")!.steps.find((s) => s.kind === "publicExitRedeem")!;
const benInRound = runs.find((r) => r.name === "netted-07")!.steps.find((s) => s.kind === "leave")!;

const HEADLINE = "Pay from money still earning on Venus. BscScan can't read the payment amount.";
const WHO_FOR = "Picture a small studio that pays its freelancers in stablecoins. Ana runs it, Ben works for her. The studio is an example; both are test wallets of ours.";
const CHOSEN = "We chose and published this amount. The chain shows it sealed.";
const BLOCKS = ".home h1, .home .tx-line, .home-switch, .home-said, .home-headline, .home-claim > p, .cta > *, .frame-foot";
const contracts = JSON.parse(readFileSync(new URL("../../packages/core/deployments/97.json", import.meta.url), "utf8")).deployments[0];

test.describe("home", () => {
  test("home: the claim, who it is for, one main button, and no figure of the pool or the market", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("headline")).toHaveText(HEADLINE);
    await expect(page.getByTestId("who-for")).toHaveText(WHO_FOR);
    await expect(page.locator("main .button:not(.secondary)")).toHaveText(["Try it"]);
    await expect(page.getByTestId("try-it")).toHaveAttribute("href", "#/app");
    await expect(page.locator("main")).toContainText(/Ana (paid|pays) Ben/);
    await expect(page.locator("main").getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    // The first button never leads to an empty page: while no round is recorded it says so and does nothing.
    const watch = page.getByTestId("watch-replay");
    if (await watch.isEnabled()) await expect(watch).toHaveText("Watch a real round (no wallet)");
    else await expect(watch).toHaveText(LOCAL ? "No real rounds on the mock chain" : "No real round recorded yet");
    for (const id of ["subhead", "trust-line", "plain-card", "net-line", "live-numbers", "earned-line", "why-rounds", "demand"]) await expect(page.getByTestId(id), id).toHaveCount(0);
    if (LOCAL) {
      await expect(page.locator("main")).toContainText("An illustration, not a recorded payment.");
      await expect(page.getByTestId("check-payment")).toHaveCount(0);
      await expect(page.getByTestId("local-mock-badge")).toBeVisible();
    } else await expect(page.getByTestId("local-mock-badge")).toHaveCount(0);
  });

  test("how this works: the subhead word for word, the trust line, the public payment, the live figures and the quotes", async ({ page }) => {
    await page.goto("/#/how");
    await expect(page.getByTestId("subhead")).toHaveText("Inside the pool, what each person holds or pays is sealed. Addresses, each round's net and cash-outs are public.");
    await expect(page.getByTestId("trust-line")).toHaveText("Testnet only. Not real money. Unaudited. You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus.");
    await expect(page.getByTestId("plain-card")).toContainText(/\d+\.\d{2} U/);
    await expect(page.getByTestId("plain-card")).not.toContainText("stopped earning");
    // The live numbers come from the chain, not from the page.
    if (!LOCAL) await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year/);
    else await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2} U/);
    // No netted run is bundled yet, or it is: the line and its label always come together.
    if (!LOCAL) await expect(page.getByTestId("net-line")).toBeVisible();
    expect(await page.getByTestId("net-line-label").count()).toBe(LOCAL ? 0 : 1);
    await page.getByText("For people who are paid, or pay others, in dollars on a public chain").click();
    const quotes = page.getByTestId("user-quote");
    await expect(quotes).toHaveCount(3);
    for (const [i, source] of [/ycombinator\.com\/item\?id=32816517/, /ycombinator\.com\/item\?id=34926521/, /cointelegraph\.com\/news\/cz-privacy/].entries())
      await expect(quotes.nth(i).getByRole("link")).toHaveAttribute("href", source);
    await expect(page.getByTestId("demand")).toContainText("we found no BNB user asking for private yield, and know of no outside Float user");
  });

  test("the recorded payment: its transaction line with the block of the receipt, and two ways of reading it", async ({ page }) => {
    await stubPayment(page, 1234567);
    await page.addInitScript((runs) => sessionStorage.setItem("float.fixtureRuns", runs), JSON.stringify(paymentFixture(contracts)));
    await page.goto("/");
    await expect(payment(page).getByRole("heading")).toHaveText("Ana paid Ben sealed");
    await expect(payment(page)).toContainText("Test fixture, not a real run.");
    await expect(payment(page).getByTestId("tx-line")).toContainText("block 1,234,567");
    await expect(payment(page).getByTestId("chosen-by-us")).toHaveCount(0);
    await expect(page.getByTestId("check-payment")).toHaveAttribute("href", `#/tx/${PAID}?who=1`);
    const lower = () => page.getByTestId("try-it").boundingBox();
    const before = await lower();
    await readAs(page, "Ben");
    await expect(payment(page).getByRole("heading")).toHaveText("Ana paid Ben 80.00U");
    await expect(payment(page).getByTestId("chosen-by-us")).toHaveText(CHOSEN);
    await expect(payment(page).getByTestId("sealed-amount")).toHaveCount(0);
    expect((await lower())!.y, "nothing under it moves").toBeCloseTo(before!.y, 0);
    await readAs(page, "BscScan");
    await expect(payment(page).getByTestId("sealed-amount")).toBeVisible();
  });

  test("home: the proof line is built from a netted run and its round on chain", async ({ page }) => {
    const address = (n: number) => `0x${String(n).repeat(40)}` as Address;
    const pool = address(9);
    const people = [address(1), address(2), address(3)];
    const step = (actor: string, kind: string, amount: Record<string, string>) => ({ kind, actor, round: 2, expectStatus: "success", disclosedByUs: amount });
    const run = {
      name: "netted-fixture", deployment: { ...settle.deployment, pool },
      wallets: people.map((a, i) => ({ label: `p${i}`, address: a })),
      steps: [step("p0", "join", { joinDollarUnits: "200000000" }), step("p1", "join", { joinDollarUnits: "100000000" }), step("p2", "leave", { exitDollarUnits: "80000000" })],
      rounds: [{ id: 2, members: people, settleTx: TX }],
    };
    const round = {
      state: 2, members: 3, closedAt: 1n, deadline: 2n, rateAtClose: 1n, sharesPerDollar: 1n, dollarsPerShare: 1n,
      netSupplyHandle: TX, netRedeemHandle: TX, netSupply: 220000000n, netRedeem: 0n, closedBlock: 1n, settledBlock: 2n,
    };
    await page.addInitScript((runs) => sessionStorage.setItem("float.fixtureRuns", runs), JSON.stringify([run]));
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      const call = body?.method === "eth_call" ? body.params[0] : null;
      if (call?.to?.toLowerCase() !== pool) return route.continue();
      const name = call.data.startsWith(toFunctionSelector("function rounds(uint256)")) ? "rounds" : "membersOf";
      const result = encodeFunctionResult({ abi: abis.pool, functionName: name, result: name === "rounds" ? round : people } as never);
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result } });
    });
    await page.goto("/#/how");
    await expect(page.getByTestId("net-line")).toContainText("three test wallets of ours in one round. Two put in 300.00 U, one took out 80.00");
    await expect(page.getByTestId("net-line")).toContainText("one deposit of 220.00");
    await expect(page.getByTestId("net-line-label")).toBeVisible();
  });

  for (const [width, height] of [[1920, 1080], [1440, 900], [1366, 768], [390, 844]] as const)
    test(`ux: home is one screen at ${width} x ${height}, with nothing on anything else, before and after its reads`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await stubPayment(page, 150847006);
      await page.addInitScript((runs) => sessionStorage.setItem("float.fixtureRuns", runs), JSON.stringify(paymentFixture(contracts)));
      await page.goto("/");
      const seen = async () => {
        for (const id of ["headline", "who-for", "recorded-payment", "try-it", "watch-replay", "check-payment"]) expect(await inView(page.getByTestId(id)), id).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), "one screen").toBeLessThanOrEqual(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect(await layoutFaults(page, BLOCKS)).toEqual([]);
      };
      await expect(page.getByTestId("try-it")).toBeVisible();
      await seen();
      const where = await page.getByTestId("try-it").boundingBox();
      await expect(payment(page).getByTestId("tx-line")).toContainText("block ");
      await page.waitForLoadState("networkidle");
      expect((await page.getByTestId("try-it").boundingBox())!.y, "it did not jump").toBeCloseTo(where!.y, 0);
      await seen();
      await readAs(page, "Ben");
      await seen();
      await shot(page, `home-${width}`);
    });

  // The real payment, not an invented one: the foot then also says whose wallets these are, and is a line longer.
  for (const [width, height] of [[1920, 1080], [1366, 768], [390, 844]] as const)
    test(`ux: home with what this build recorded is one screen at ${width} x ${height}, before and after its reads`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await expect(page.getByTestId("try-it")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const where = (await page.getByTestId("try-it").boundingBox())!.y;
      if (!LOCAL) await expect(payment(page).getByTestId("tx-line")).toContainText("block ", { timeout: 60_000 });
      await page.waitForLoadState("networkidle");
      expect(Math.abs((await page.getByTestId("try-it").boundingBox())!.y - where), "it did not jump").toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), "one screen").toBeLessThanOrEqual(0);
    });

  for (const [width, height] of [[1920, 1080], [1440, 900]] as const)
    test(`ux: with no node home is still one screen at ${width} x ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.route(isRpc, (route) => route.abort());
      await page.goto("/");
      await expect(page.getByTestId("chain-down")).toBeVisible({ timeout: 30_000 });
      if (!LOCAL) await expect(page.getByTestId("payment-recorded")).toBeVisible({ timeout: 30_000 });
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), "one screen").toBeLessThanOrEqual(0);
      await shot(page, `home-dead-${width}`);
    });

  test("the app does not repeat who needs this, and every limit is one click from it", async ({ page }) => {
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

test.describe("home on recorded runs", () => {
  test.skip(LOCAL, "run files are chain 97");

  test("home says whose wallets are on it before anything is opened", async ({ page }) => {
    await page.goto("/");
    // With the outside testers' round recorded, home speaks of people who are not us, so it claims only the named wallets.
    const outside = runs.some((r) => r.name === "independent-01");
    await expect(page.getByTestId("ours-label")).toHaveText(outside ? "Wallets with a name are ours (test wallets)." : "All wallets on this screen are ours (test wallets).");
    await page.goto("/#/how");
    await expect(page.getByTestId("net-line")).toContainText("four test wallets of ours in one round. Three put in 300.00 U, one took out 80.00");
  });

  test("no node answers: the recorded figures stay and are called recorded, and no sentence ends twice", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByTestId("payment-recorded")).toHaveText("Our record of 2026-12-26: the chain is not answering now.", { timeout: 30_000 });
    await expect(payment(page).getByTestId("tx-line")).not.toContainText("block ");
    await readAs(page, "Ben");
    await expect(payment(page).getByTestId("chosen-by-us")).toHaveText(CHOSEN);
    await page.goto("/#/how");
    await expect(page.getByTestId("net-line-recorded")).toContainText("Our record of 2026-12-27: the chain is not answering now.", { timeout: 30_000 });
    await expect(page.getByTestId("net-line")).toContainText("one deposit of 220.00");
    await expect(page.getByTestId("plain-card")).toContainText("80.00 U");
    await expect(page.getByTestId("plain-card")).toContainText("the chain is not answering now");
    await expect(page.getByTestId("live-numbers")).toContainText("not known, because the chain is not answering");
    await expect(page.getByTestId("live-numbers")).not.toContainText("just now");
    expect(await page.locator("main").innerText()).not.toMatch(/[^.]\.\.(?!\.)/);
    await shot(page, "chain-silent-home");
  });

  test("how this works: what moved and what Venus saw, why there are rounds, and that it earns", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/#/how");
    await expect(page.getByTestId("net-delta")).toHaveText("300.00 in, 80.00 out, Venus saw 220.00.");
    await expect(page.getByTestId("why-rounds")).toContainText("Paying inside the pool needs no round.");
    await expect(page.getByTestId("why-rounds")).toContainText("Zama's FHE (fully homomorphic encryption). Only the difference is decrypted.");
    // From the round's public share price and Venus's rate now. It can only grow: 500.0099 on 27 December.
    const earned = page.getByTestId("earned-line");
    await expect(earned).toContainText("500.00 U that we put into round 1 on 26 December");
    const now = Number(/is worth (\d+\.\d{4}) U at the shares/.exec(await earned.innerText())![1]);
    expect(now).toBeGreaterThanOrEqual(500.0099);
    expect(now).toBeLessThan(502);
    await page.goto("/#/replay");
    await expect(page.getByTestId("story-why")).toContainText("Leaving alone, Ben would have shown his 80.00.");
    await expect(page.getByTestId("story-why")).toContainText("Zama's FHE");
  });

  for (const [width, height] of [[1366, 768], [390, 844]] as const)
    test(`alone beside round at ${width} px: both cards on "How this works" and in the replay, and each opens its own transaction`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const [path, id] of [["/#/how", "why-rounds"], ["/#/replay", "story-why"]] as const) {
        await page.goto("about:blank");
        await page.goto(path);
        if (width === 390 && id === "why-rounds") await page.getByTestId("how-rounds").locator("summary").first().click(); // closed on a phone
        const why = page.getByTestId(id);
        const [alone, round] = [why.getByTestId("left-alone"), why.getByTestId("left-in-round")];
        await expect(alone).toContainText("Eli left alone140.00 UAnyone can read it.");
        await expect(round).toContainText("Ben left in a round");
        await expect(round.getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
        await expect(round).toContainText("Venus saw the net, 220.00 U.");
        await expect(round).not.toContainText("80.00");
        await expect(why.getByTestId("ways-label")).toHaveText("Recorded on BSC testnet: Eli on 26 December 2026, Ben on 27 December 2026. Both are test wallets of ours.");
        // Both in one look: the page above them may still move (a font, an answer) between two.
        const [a, b] = await why.evaluate((e) => ["left-alone", "left-in-round"].map((id) => e.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect().top));
        expect(Math.abs(a! - b!), "side by side").toBeLessThanOrEqual(1);
        // The paragraph is behind "How".
        await expect(why.getByText("Paying inside the pool needs no round.")).toBeHidden();
        await why.getByText("How", { exact: true }).click();
        await expect(why.getByText("Paying inside the pool needs no round.")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        for (const card of [alone, round]) expect(await card.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
        await shot(page, `alone-or-round-${id}-${width}`, why);

        const opened = page.getByTestId("explorer-card");
        await alone.getByRole("button", { name: "See Eli's transaction" }).click();
        await expect(opened.getByTestId("explorer-venus-row")).toContainText("Venus: 140.00 U withdrawn");
        expect(page.url()).toContain(eliAlone.tx);
        await closeCard(page);
        await round.getByRole("button", { name: "See Ben's transaction" }).click();
        await expect(opened.getByRole("heading")).toHaveText(`Left round ${benInRound.round}`);
        await expect(opened.getByTestId("sealed-amount").first()).toHaveAttribute("data-state", "sealed");
        await expect(opened).not.toContainText(/\d\.\d{2}/); // no amount at all
        expect(page.url()).toContain(benInRound.tx);
        await closeCard(page);
      }
    });

  test("the recorded payment on the testnet: Ana to Ben, the block of its receipt, and its page", async ({ page }) => {
    await page.goto("/");
    await expect(payment(page).getByRole("heading")).toHaveText("Ana paid Ben sealed");
    await expect(payment(page).getByTestId("tx-line")).toContainText(/block 150,739,094/, { timeout: 60_000 });
    await readAs(page, "Ben");
    await expect(payment(page).getByRole("heading")).toHaveText("Ana paid Ben 80.00U");
    await expect(page.getByTestId("check-payment")).toHaveAttribute("href", /#\/tx\/0x8eb8[0-9a-f]+\?who=1$/);
    await openPayment(page);
    await expect(card(page).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await expect(card(page)).not.toContainText("80.00");
  });

  test("no node answers: the two cards stand, as recorded figures", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    for (const [path, id] of [["/#/how", "why-rounds"], ["/#/replay", "story-why"]] as const) {
      await page.goto("about:blank");
      await page.goto(path);
      const why = page.getByTestId(id);
      await expect(why.getByTestId("left-alone")).toContainText("140.00 U");
      await expect(why.getByTestId("left-in-round")).toContainText("220.00 U");
      await expect(why).toContainText("Recorded on BSC testnet");
      await expect(why).not.toContainText(/just now|read from the chain|live/i);
    }
  });
});
