// What the second review of the running app asked for: the page says what is true at that moment, and the recorded runs
// read as a story. One test for each thing.
import { readdirSync, readFileSync } from "node:fs";
import { WEB_RPCS_97, type EvidenceRun } from "@float/core";
import type { Page } from "@playwright/test";
import { createWalletClient, http, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { addToPool, as, d, DOLLAR, emptyRound, gas, giveBalance, HOUSE, onLocalChain, openRound, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";

const opacity = (page: Page, id: string) => page.getByTestId(id).evaluate((e) => {
  let o = 1;
  for (let x: Element | null = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
  return o;
});

test.describe("clarity", () => {
  onLocalChain();

  test("a settled round is not called closed, and paying out is offered only when nobody does it", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const keeper = await as(PAYER);
    await keeper.close();
    const next = page.getByTestId("next-step");
    await expect(next).toContainText(`Round ${id} is closed.`);
    await keeper.settle(id, await keeper.decryptNet(id));
    await expect(next).toContainText(`Round ${id} is settled. 0 of 3 members paid out; yours is still to come.`);
    await expect(next).not.toContainText(/closed|finish it/);
    await expect(page.getByTestId("next-finish")).toHaveCount(0);
    // It scrolls away with the page instead of covering the result.
    expect(await next.evaluate((e) => getComputedStyle(e).position)).toBe("static");
    await shot(page, "settled-unpaid");
    await expect(page.getByTestId("next-finish")).toHaveText("Pay out this round");
    await expect(page.getByTestId("next-finish")).toHaveClass(/secondary/);
    await keeper.claim(id, HOUSE[0].address);
    await expect(next).toContainText("1 of 3 members paid out");
    await page.getByTestId("next-finish").click();
    await expect(next).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("while a new balance is opened the old one is dimmed and called old", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await (await as(PAYER)).pay(address, 80n * DOLLAR);
    await seatHouse();
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "slow:6"));
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("bal-updating")).toContainText("Updating");
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    for (const id of ["bal-total", "bal-pool"]) expect(await opacity(page, id), id).toBeCloseTo(0.35, 2);
    await expect(page.locator(".balance")).toContainText("These are the figures from before the last change.");
    // The old figure still counts what now waits in the round, so the page must not say that it does not.
    await expect(page.getByTestId("bal-waiting")).toHaveCount(0);
    await shot(page, "updating", page.locator(".balance"));
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await expect(page.getByTestId("bal-waiting")).toBeVisible();
    await emptyRound();
  });

  test("somebody who has money never sees the first steps, also while the page loads", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () =>
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="rail-step-1"]')) (window as any).railSeen = true;
      }).observe(document.body, { subtree: true, childList: true })));
    await page.route(isRpc, async (route) => (await new Promise((r) => setTimeout(r, 400)), route.continue()));
    await visitor(page, useTestKey, key);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    expect(await page.evaluate(() => (window as any).railSeen ?? false)).toBe(false);
  });

  test("interest: what is waited for is said until a cent is there, then the cent is shown", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await (await as(PAYER)).finishRound();
    await page.getByTestId("show-balance").click();
    const card = page.getByTestId("position-card");
    await expect(card.getByTestId("interest-waiting")).toContainText("No interest to show yet.");
    await expect(card).not.toContainText("+0.00");
    // The mock market pays interest only when its rate is moved: by 0.5% here, and back again.
    const market = { address: d.vToken, abi: parseAbi(["function setExchangeRate(uint256)", "function exchangeRateStored() view returns (uint256)"]) } as const;
    const rate = await pc.readContract({ ...market, functionName: "exchangeRateStored" });
    const wc = createWalletClient({ account: PAYER, chain: hardhat, transport: http(RPC) });
    const move = async (to: bigint) => pc.waitForTransactionReceipt({ hash: await wc.writeContract({ ...market, functionName: "setExchangeRate", args: [to] }) });
    await move((rate * 1005n) / 1000n);
    try {
      await expect(card.getByTestId("interest")).toHaveText(/^Interest earned: \+0\.(49|50) U in less than a day\.$/);
      await expect(card.getByTestId("interest-waiting")).toHaveCount(0);
      await shot(page, "interest", page.locator(".balance"));
    } finally {
      await move(rate);
    }
  });

  test("capture mode keeps the tabs and is larger", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await useTestKey(page, key);
    const widths: number[] = [];
    for (const url of ["/#/app", "/?capture=1#/app"]) {
      await page.goto(url);
      await expect(page.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("leave-all")).toBeHidden();
      widths.push((await page.getByTestId("tab-pay").boundingBox())!.height);
    }
    expect(widths[1]! / widths[0]!).toBeGreaterThan(1.3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test("a guest pays another guest and sees it as the person paid", async ({ page, context }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    await giveBalance(privateKeyToAccount(guests[0]!.privateKey), 50n);
    await gas(guests[1]!.address);
    await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto(`/?guest=${guests[0]!.address}#/app`);
    await expect(page.getByTestId("signer-address")).toHaveText(guests[0]!.address);
    await expect(page.getByTestId("tab-pay"), "paying comes first").toHaveAttribute("aria-selected", "true");
    await page.getByTestId("pay-another-guest").click();
    await page.getByTestId("pay-amount").fill("7");
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toHaveText("Sent 7.00 U to Guest 2");
    const [payee] = await Promise.all([context.waitForEvent("page"), page.getByTestId("see-as-payee").click()]);
    await expect(payee.getByTestId("signer-address")).toHaveText(guests[1]!.address);
    await payee.getByTestId("show-balance").click();
    await expect(payee.getByTestId("received-amount")).toHaveText("Received from Guest 1: 7.00 U");
    await expect(page.getByTestId("signer-address"), "the first tab stays who it was").toHaveText(guests[0]!.address);
  });
});

test.describe("clarity on recorded runs", () => {
  test.skip(LOCAL, "run files are chain 97");
  const RUNS = new URL("../../evidence/runs/", import.meta.url);
  const runs = readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, RUNS), "utf8")) as EvidenceRun);
  const CODE = /intendedDisclosure|secondsFromFirstClick|everythingYouWerePaid|equalsIncomingPayment|\w(Dollar|Share)Units|\d share units|0x[0-9a-fA-F]{64}/;

  test("Watch a real round lands on the netted round as a story, the result first", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("watch-replay").click();
    await expect(page.getByTestId("story-1")).toContainText("Ana paid Ben");
    await expect(page.getByTestId("story-1")).toContainText("80.00 U, an amount we chose (not readable on chain)");
    await expect(page.getByTestId("story-result")).toHaveText("300.00 in, 80.00 out, all sealed. Venus saw 220.00.");
    await expect(page.getByTestId("story-2")).toContainText("They add up to the net that the chain shows.");
    await expect(page.getByTestId("story-3")).toContainText("30.00 U, in public");
    expect(await page.getByTestId("story-result").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), "in the first screen").toBe(true);
    await expect(page.getByTestId("replay-step").first()).toBeHidden();
    await expect(page.getByTestId("replay-tally")).toContainText("0 contradict");
    await expect(page.getByTestId("replay-run").filter({ visible: true })).toHaveCount(3);
    await page.getByTestId("story-2").getByRole("button").click();
    await expect(page.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
  });

  for (const run of runs)
    test(`${run.name}: the result first, and no code names`, async ({ page }) => {
      await page.goto(`/#/replay/${run.name}`);
      await expect(page.getByTestId("run-result")).toBeVisible();
      await expect(page.getByTestId("run-story")).toBeVisible();
      expect((await page.getByTestId("run-result").boundingBox())!.y).toBeLessThan(400);
      await expect(page.getByTestId("replay-step")).toHaveCount(run.steps.length);
      expect(await page.locator("main").evaluate((e) => e.textContent)).not.toMatch(CODE);
      await expect(page.getByTestId("replay-audit")).not.toHaveAttribute("open");
    });

  test("the site goes on when the first node does not answer", async ({ page }) => {
    const first = new URL(WEB_RPCS_97[0]!).origin;
    let refused = 0;
    await page.route((url) => url.origin === first, (route) => (refused++, route.abort()));
    await page.goto("/");
    await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year.*\d+\.\d{2} U/, { timeout: 60_000 });
    await page.goto("/#/app");
    await expect(page.getByTestId("round-id").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("chain-down")).toHaveCount(0);
    expect(refused).toBeGreaterThan(0);
  });
});
