// WP-20: the shell. Home, the two columns, the explorer card, phone width, the capture layout and the signers.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { encodeFunctionResult, toFunctionSelector, type Address } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { abis } from "@float/core";
import { expect, installInjectedWallet, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";

const settle = JSON.parse(readFileSync(new URL("../../packages/core/test/fixtures/settle-receipt.json", import.meta.url), "utf8"));
const TX = `0x${"5e".repeat(32)}`;

/** Serves the recorded (simulated) settlement receipt for TX; every other call goes to the real RPC. */
async function stubSettlement(page: Page) {
  await page.addInitScript((d) => sessionStorage.setItem("float.fixtureDeployment", d), JSON.stringify(settle.deployment));
  const block = "0x8fa0000";
  const receipt = {
    transactionHash: TX, transactionIndex: "0x0", blockHash: `0x${"11".repeat(32)}`, blockNumber: block, status: "0x1", type: "0x0",
    from: settle.people.ana, to: settle.deployment.pool, contractAddress: null, logsBloom: `0x${"0".repeat(512)}`,
    gasUsed: "0x1", cumulativeGasUsed: "0x1", effectiveGasPrice: "0x1",
    logs: settle.logs.map((log: object, i: number) => ({
      ...log, logIndex: `0x${i.toString(16)}`, blockNumber: block, blockHash: `0x${"11".repeat(32)}`, transactionHash: TX,
      transactionIndex: "0x0", removed: false,
    })),
  };
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (body?.method === "eth_getTransactionReceipt" && body.params[0] === TX)
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: receipt } });
    return route.continue();
  });
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** Text, controls and surfaces that reach into the face-cam rectangle (x 1440 to 1920, y 0 to 300 of the frame). */
const underFaceCam = (page: Page) =>
  page.evaluate(() => {
    const hits: string[] = [];
    const inBox = (r: DOMRect) => r.width > 0 && r.height > 0 && r.right > 1440 && r.left < 1920 && r.top < 300 && r.bottom > 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || !node.parentElement?.checkVisibility()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if ([...range.getClientRects()].some(inBox)) hits.push(node.textContent.trim().slice(0, 60));
    }
    const boxes = "button, a.button, img, svg, input, table, .panel, .pay-card, .outsider, .card-dialog, .topbar .badge, .seal";
    for (const el of document.querySelectorAll(boxes))
      if (el.checkVisibility() && inBox(el.getBoundingClientRect())) hits.push(el.className.toString() || el.tagName);
    return hits;
  });

test.describe("shell", () => {
  test("home: headline and both cards with numbers", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("headline")).toHaveText("Pay from money still earning on Venus. BscScan can't read the payment amount.");
    await expect(page.getByTestId("subhead")).toHaveText("Inside the pool, what each person holds or pays is sealed. Addresses, each round's net and cash-outs are public.");
    await expect(page.getByTestId("trust-line")).toHaveText("Testnet only. Not real money. Unaudited. You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus.");
    await expect(page.getByTestId("plain-card")).not.toContainText("stopped earning");
    // No netted run is bundled yet, or it is: the line and its label always come together.
    expect(await page.getByTestId("net-line-label").count()).toBe(await page.getByTestId("net-line").count());
    await expect(page.getByTestId("plain-card")).toContainText(/\d+\.\d{2} U/);
    await expect(page.getByTestId("float-card").getByTestId("sealed-amount")).toBeVisible();
    // The live numbers come from the chain, not from the page.
    if (!LOCAL) await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year/);
    else await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2} U/);
    await expect(page.getByTestId("watch-replay")).toBeVisible();
    // The first button never leads to an empty page: while no round is recorded it says so and does nothing.
    const watch = page.getByTestId("watch-replay");
    if (await watch.isEnabled()) await expect(watch).toHaveText("Watch a real round (no wallet)");
    else await expect(watch).toHaveText(LOCAL ? "No real rounds on the mock chain" : "No real round recorded yet");
    await expect(page.getByTestId("try-it")).toBeVisible();
    await expect(page.getByTestId("user-quote").first()).toContainText("they'd know my salary");
    if (LOCAL) await expect(page.getByTestId("local-mock-badge")).toBeVisible();
    else await expect(page.getByTestId("local-mock-badge")).toHaveCount(0);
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
    await page.goto("/");
    await expect(page.getByTestId("net-line")).toContainText("three test wallets of ours in one round. Two put in 300.00 U, one took out 80.00");
    await expect(page.getByTestId("net-line")).toContainText("one deposit of 220.00");
    await expect(page.getByTestId("net-line-label")).toBeVisible();
  });

  test("app: two columns, outsider panel, who can read what, limits", async ({ page }) => {
    await page.goto("/#/app");
    await expect(page.getByTestId("outsider-panel")).toBeVisible();
    await expect(page.getByTestId("outsider-public")).toContainText("Public");
    await expect(page.getByTestId("outsider-hidden")).toContainText("Every payment amount");
    await expect(page.getByTestId("outsider-panel")).toContainText("What can be worked out");
    await expect(page.getByTestId("decrypt-table").locator("tr")).toHaveCount(5);
    await page.getByTestId("limits-link").click();
    await expect(page.getByTestId("decrypt-table")).toBeVisible();
    for (const sentence of ["Testnet only", "three addresses, not three independent people", "shows what you were paid", "it can be stuck", "including the person being paid", "Venus's own risks apply"])
      await expect(page.getByTestId("limits-panel")).toContainText(sentence);
    await expect(page.getByTestId("decrypt-table")).toContainText("A member alone on a side can publish that side's total");
    await expect(page.getByTestId("decrypt-table")).not.toContainText(/nobody/i);
    // For a payment the other side can let somebody read as well (packages/core/test/chain.test.ts, "what a permission covers").
    await expect(page.getByTestId("decrypt-table")).toContainText("A wallet you give a permission to and, for a payment, one that the other side gave a permission to.");
    await expect(page.getByTestId("proof-links")).toContainText("README");
    await page.goto("/#/app");
    await expect(page.getByTestId("live-rate")).toBeVisible();
    // The steps are for an empty wallet of the visitor's own. Without one, and with a guest wallet, there is no bar.
    await expect(page.locator(".rail")).toHaveCount(0);
    await page.getByTestId("wallet-throwaway").click();
    for (const n of [1, 2, 3]) await expect(page.getByTestId(`rail-step-${n}`)).toBeVisible();
  });

  test("QA2 N9: the local build does not say BSC testnet, and nothing links to an empty replay", async ({ page }) => {
    for (const path of ["/#/", "/#/app"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      if (LOCAL) await expect(page.locator("body")).not.toContainText("BSC testnet");
      else await expect(page.locator(".topbar")).toContainText("BSC testnet. Test dollars (U). Not real money.");
      const links = await page.locator('a[href="#/replay"]').count();
      await page.goto("/#/replay");
      const empty = page.getByTestId("replay-empty");
      await expect(empty.or(page.getByTestId("replay-run")).first()).toBeVisible();
      if (links) await expect(empty).toHaveCount(0);
    }
    if (LOCAL) await expect(page.getByTestId("replay-empty")).toContainText("This is the local mock build");
  });

  test("explorer card: a settlement is one Venus row and 3 internal moves", async ({ page }) => {
    await stubSettlement(page);
    await page.goto(`/#/app?tx=${TX}`);
    const card = page.getByTestId("explorer-card");
    await expect(card.getByTestId("explorer-venus-row")).toHaveCount(1);
    await expect(card.getByTestId("explorer-venus-row")).toContainText(/Venus: \d+\.\d{2} U supplied/);
    await expect(card.getByTestId("explorer-internal")).toHaveText("3 internal moves");
    await card.getByTestId("explorer-internal").click();
    await expect(card.locator(".rows-internal li")).toHaveCount(3);
    await expect(card).toContainText("not a real transaction");
    await page.screenshot({ path: test.info().outputPath("card.png") });
  });

  test("390 px: no horizontal scroll, the outsider view is a drawer", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubSettlement(page);
    for (const path of ["/#/", "/#/app", "/#/limits", "/#/replay"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await noSidewaysScroll(page), path).toBeLessThanOrEqual(0);
    }
    await page.goto("/#/app");
    await expect(page.getByTestId("outsider-panel")).toBeHidden();
    await page.getByRole("button", { name: "What an outsider sees" }).click();
    await expect(page.getByTestId("outsider-hidden")).toBeVisible();
    expect(await noSidewaysScroll(page)).toBeLessThanOrEqual(0);
    await page.goto(`/#/app?tx=${TX}`);
    await expect(page.getByTestId("explorer-venus-row")).toBeVisible();
    expect(await noSidewaysScroll(page), "card").toBeLessThanOrEqual(0);
  });

  test("capture: nothing under the face cam, also after scrolling", async ({ page }) => {
    await stubSettlement(page);
    for (const path of ["/?capture=1#/", "/?capture=1#/app", `/?capture=1#/app?tx=${TX}`, "/?capture=1#/replay"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await underFaceCam(page), path).toEqual([]);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(300);
      // The top bar and the home column scroll, but stay left of the rectangle.
      expect(await underFaceCam(page), `${path} scrolled`).toEqual([]);
    }
  });

  test("no page error where service workers are blocked, as they are in this browser", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByTestId("headline")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("signers: no wallet in this browser is said in plain words", async ({ page }) => {
    await page.goto("/#/app");
    await page.getByTestId("wallet-connect").click();
    await expect(page.getByRole("alert").filter({ hasText: "No wallet found in this browser" })).toBeVisible();
  });

  test("signers: a wallet on another network gets a way on", async ({ page }) => {
    const key = generatePrivateKey();
    await installInjectedWallet(page, key, "0x1");
    await page.goto("/#/app");
    const notice = page.getByRole("alert").filter({ hasText: "Your wallet is on another network (chain 1)" });
    await expect(notice).toBeVisible(); // it refused the switch asked for on load
    await page.getByTestId("wallet-connect").click();
    await expect(page.locator("main")).not.toContainText("already connected");
    await expect(notice).toBeVisible();
    // Accepted without moving, as some wallets do: still not silent.
    await page.evaluate(() => ((window as any).floatSwitch = "ignore"));
    await page.getByTestId("wallet-connect").click();
    await expect(notice).toBeVisible();
    await page.evaluate(() => ((window as any).floatSwitch = "accept"));
    await page.getByTestId("wallet-connect").click();
    await expect(page.getByTestId("signer-address")).toHaveText(privateKeyToAccount(key).address);
    await expect(notice).toHaveCount(0);
  });

  test("a link opens the next page at its top", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    const link = page.getByTestId("live-numbers").getByRole("link");
    await link.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await link.click();
    await expect(page.getByTestId("limits-panel")).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test("on a large screen nothing a visitor reads is smaller than 18 px, labels 16", async ({ page }) => {
    await page.goto("/#/app");
    await expect(page.getByTestId("round-id").first()).toBeVisible({ timeout: 60_000 });
    const small = await page.evaluate(() => [...document.querySelectorAll("p, li, button, summary, span")].filter((e) =>
      e.checkVisibility() && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim().length > 25) && parseFloat(getComputedStyle(e).fontSize) < 18)
      .map((e) => `${getComputedStyle(e).fontSize} ${e.textContent!.slice(0, 60)}`));
    expect(small).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.FLOAT_SHOTS_DIR) await page.screenshot({ path: `${process.env.FLOAT_SHOTS_DIR}/large-app.png`, fullPage: true });
  });

  test("the chain does not answer: the page says so", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByTestId("chain-silent").first()).toBeVisible({ timeout: 15_000 });
    await page.goto("/#/app");
    if (LOCAL) await expect(page.locator(".you").getByTestId("chain-silent")).toBeVisible({ timeout: 15_000 });
  });

  test("signers: the test key and an injected wallet", async ({ page, browser, baseURL }) => {
    const key = generatePrivateKey();
    await useTestKey(page, key);
    await page.goto("/#/app");
    await expect(page.getByTestId("signer-address")).toHaveText(privateKeyToAccount(key).address);
    await expect(page.getByTestId("no-gas-note").or(page.getByText("The pool is not on the testnet yet"))).toBeVisible();

    const other = generatePrivateKey();
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await installInjectedWallet(second, other);
    await second.goto("/#/app");
    await expect(second.getByTestId("signer-address")).toHaveText(privateKeyToAccount(other).address);
    await context.close();
  });
});
