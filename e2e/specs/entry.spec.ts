// /app: the ways to choose a wallet, and the length of the page.
import { abis } from "@float/core";
import type { Page } from "@playwright/test";
import { encodeFunctionResult, toFunctionSelector } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, installInjectedWallet, isRpc, LOCAL, test, useTestKey } from "../fixtures";
import { addToPool, advance, as, finish, giveBalance, joinAs, onLocalChain, openRound, PAYER, seatHouse, shot, visitor } from "../local";

/** The page's length once it has been the same for a second: what is read from the chain comes in piece by piece. */
const screens = (page: Page) => page.evaluate(async () => {
  const height = () => document.documentElement.scrollHeight;
  for (let was = height(), since = performance.now(); performance.now() - since < 1_000; ) {
    await new Promise((r) => setTimeout(r, 50));
    if (height() !== was) [was, since] = [height(), performance.now()];
  }
  return height() / innerHeight;
});

test.describe("entry", () => {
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
    await page.getByTestId("switch-network").click();
    await expect(page.locator("main")).not.toContainText("already connected");
    await expect(notice).toBeVisible();
    // Accepted without moving, as some wallets do: still not silent.
    await page.evaluate(() => ((window as any).floatSwitch = "ignore"));
    await page.getByTestId("switch-network").click();
    await expect(notice).toBeVisible();
    await page.evaluate(() => ((window as any).floatSwitch = "accept"));
    await page.getByTestId("switch-network").click();
    await expect(page.getByTestId("signer-address")).toHaveText(privateKeyToAccount(key).address);
    await expect(notice).toHaveCount(0);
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

test.describe("entry on the local chain", () => {
  onLocalChain();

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

  test("390 px: the forms fit", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.setViewportSize({ width: 390, height: 844 });
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, "phone");
  });
});

test.describe("entry on the testnet", () => {
  test.skip(LOCAL, "run files are chain 97");

  test("with nobody to finish a round with, watching a recorded one is the first thing to do", async ({ page }) => {
    const members = toFunctionSelector("function membersOf(uint256)");
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      if (body?.method !== "eth_call" || !(body.params[0].data ?? body.params[0].input)?.startsWith(members)) return route.continue();
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: encodeFunctionResult({ abi: abis.pool, functionName: "membersOf", result: [] } as never) } });
    });
    await page.goto("/#/app");
    const replay = page.getByTestId("replay-instead");
    await expect(replay).toHaveText("Watch a real round (no wallet)", { timeout: 60_000 });
    await expect(replay).toHaveClass("button");
    await expect(page.getByTestId("wallet-guest")).toHaveClass(/secondary/);
    await shot(page, "replay-instead");
    // A guest wallet can pay without a round: that is its main button, one line stands for the panel, and a join is not offered as the main thing.
    await page.getByTestId("wallet-guest").click();
    await expect(page.getByTestId("first-step")).toContainText("A join would only wait right now", { timeout: 60_000 });
    await expect(page.getByTestId("add-to-pool")).toHaveClass(/secondary/);
    await expect(page.getByTestId("house-returning")).toContainText(/Round \d+ cannot be finished right now: it has 0 of 3 members\..*Paying someone needs no round\./);
    await expect(page.getByTestId("pay")).not.toHaveClass(/secondary/);
    await expect(replay).toHaveCount(0);
    await shot(page, "replay-instead-guest");
    await page.getByRole("button", { name: "Disconnect" }).click();
    await replay.click();
    await expect(page.getByTestId("replay-story")).toBeVisible();
  });

  test("on a full screen no address and no seal on /app is smaller than 18 px", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/#/app");
    await expect(page.locator(".app .seal").first()).toBeVisible();
    const small = await page.locator(".app code, .app .seal, .app .seal-face").evaluateAll((all) =>
      all.filter((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) < 18).map((e) => `${e.className || e.tagName}: ${getComputedStyle(e).fontSize}`));
    expect(small).toEqual([]);
  });
});
