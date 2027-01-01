// /app: the ways to choose a wallet, and the length of the page.
import { readFileSync } from "node:fs";
import { abis, getDeployment } from "@float/core";
import type { Page } from "@playwright/test";
import { createPublicClient, encodeFunctionResult, http, toFunctionSelector } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { cornerAfterScrolling, sidewaysScroll } from "../pages/frame";
import { expect, installInjectedWallet, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { addToPool, advance, as, finish, giveBalance, joinAs, onLocalChain, openRound, PAYER, seatHouse, shot, tab, visitor } from "../local";
import { openAdd } from "../pages/add";
import { standInForNym } from "../pages/network";
import { go, inUse, signedIn } from "../pages/entry";
import { openRoundDetails } from "../pages/round";
import { openPosition, openWallet } from "../pages/wallet";
import { viewer } from "../pages/frame";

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
    await signedIn(page, privateKeyToAccount(key).address);
    await expect(notice).toHaveCount(0);
  });

  test("signers: the test key and an injected wallet", async ({ page, browser, baseURL }) => {
    const key = generatePrivateKey();
    await useTestKey(page, key);
    await page.goto("/#/app");
    await signedIn(page, privateKeyToAccount(key).address);
    await expect(page.getByTestId("no-gas-note").or(page.getByText("The pool is not on the testnet yet"))).toBeVisible();

    const other = generatePrivateKey();
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await installInjectedWallet(second, other);
    await second.goto("/#/app");
    await signedIn(second, privateKeyToAccount(other).address);
    await context.close();
  });
});

test.describe("entry on the local chain", () => {
  onLocalChain();

  test("three ways in, each one line and one button, and the guest's key warning behind no click", async ({ page }) => {
    const privateKey = generatePrivateKey();
    const { address } = privateKeyToAccount(privateKey);
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address, privateKey, label: "Guest 1" }] }));
    await page.goto("/#/app");
    await expect(page.locator("main")).toContainText("Choose a wallet");
    const rows = page.locator(".ways > li");
    await expect(rows).toHaveCount(3);
    for (let n = 0; n < 3; n++) await expect(rows.nth(n).getByRole("button")).toHaveCount(1);
    await expect(rows.locator("button")).toHaveText(["Use a guest wallet", "Connect my wallet", "Create one in this tab"]);
    await expect(rows.first().getByText("Its key is published on this site, so anyone can empty it.")).toBeVisible();
    await expect(page.getByTestId("limits-line")).toContainText("Testnet only, not audited.");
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
    await expect(page).toHaveURL(/#\/pay$/); // money in the pool: the way in leads to paying
    await openAdd(page);
    await openWallet(page);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    expect(await page.evaluate(() => (window as any).railSeen ?? false)).toBe(false);
  });

  test("the way in and the pages of a round stay about two screens long while a round that can close waits above a settled one", async ({ browser, baseURL }) => {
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
      // The way in never jumps to the round: a guest with money in the pool pays, one without puts money in.
      if (account) {
        await expect(page).toHaveURL(/#\/(pay|add)$/);
        await expect(page.getByTestId("viewer-note")).toHaveText("its key is published");
      } else await expect(page.locator(".wallets")).toContainText("Its key is published on this site, so anyone can empty it");
      lengths[`${who}, the way in`] = await screens(page);
      await shot(page, `n2-length-${who.replace(/\W+/g, "-")}`);
      await openRoundDetails(page, id);
      await expect(page.getByTestId("round-state")).toHaveText("open");
      await expect(page.getByTestId("recent-rounds").first()).toBeVisible();
      await expect(page.getByTestId("round-status").first()).toContainText("nobody has closed it for 5 h.");
      // Nothing that somebody has to know before a press is folded away for it.
      await expect(page.getByText("Once it closes, nobody can take their part back.").filter({ visible: true })).not.toHaveCount(0);
      lengths[`${who}, the open round`] = await screens(page);
      await openRoundDetails(page, id - 1);
      await expect(page.getByTestId("round-state")).toHaveText("settled");
      lengths[`${who}, the settled round`] = await screens(page);
      await context.close();
    }
    console.log(`      at 1440 x 900, a ready round above a settled one: ${Object.entries(lengths).map(([who, l]) => `${who} ${l.toFixed(2)}`).join(", ")}`);
    for (const [who, length] of Object.entries(lengths)) expect(length, who).toBeLessThanOrEqual(2.2);
    await (await as(PAYER)).finishRound(); // later specs count on an open round without members
  });

  test("put money in and the wallet page are about two screens long, the way in one, also after a settled round", async ({ page }) => {
    await giveBalance(privateKeyToAccount(generatePrivateKey()), 100n); // on an empty chain the page is short
    await page.setViewportSize({ width: 1920, height: 1080 });
    const privateKey = generatePrivateKey(); // the way in at its longest: with guest wallets to choose from
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address: privateKeyToAccount(privateKey).address, privateKey, label: "Guest 1" }] }));
    await page.goto("/#/app");
    await expect(page.locator(".wallets")).toContainText("Its key is published on this site");
    await screens(page);
    await shot(page, "r8-entry-nobody-to-finish-with-1920");
    expect(await screens(page), "the way in at 1920 x 1080").toBeLessThanOrEqual(1);
    await page.setViewportSize({ width: 1440, height: 900 });
    const before = await screens(page);
    await shot(page, "ux-app-0");
    await page.goto("about:blank"); // so that the wallet below is there from the first load on
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await finish(page);
    await tab(page, "add");
    await expect(page.getByTestId("add-to-pool")).toBeVisible();
    const adding = await screens(page);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    const after = await screens(page);
    await shot(page, "ux-app-1");
    console.log(`      at 1440 x 900: ${before.toFixed(2)} screens for the way in, ${adding.toFixed(2)} to put money in, ${after.toFixed(2)} for the wallet after a settled round`);
    // Each run has a random wallet, and a wide address must not push "Public dollars" onto a second line. The second was the
    // wallet of a run that failed for it, the third is the widest of 6,000.
    const heights = await page.getByTestId("signer-address").evaluate((e) =>
      ["0x1111111111111111111111111111111111111111", "0xb7DA8324Ca284784E4d7Da9220BF9744EeEF41C5", "0xA12CDD1BDE629b18E8dB58DF3aD6BDa73C669C98"].map((address) => {
        e.textContent = address;
        return e.parentElement!.offsetHeight;
      }));
    console.log(`      the wallet's line with a narrow and two wide addresses: ${heights.join(", ")} px`);
    expect(new Set(heights).size, heights.join(", ")).toBe(1);
    for (const length of [before, adding, after]) expect(length).toBeLessThanOrEqual(2.2);
  });

  test("390 px: the forms fit", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.setViewportSize({ width: 390, height: 844 });
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await visitor(page, useTestKey, key);
    expect(await sideways()).toBeLessThanOrEqual(0);
    await openAdd(page);
    expect(await sideways()).toBeLessThanOrEqual(0);
    await openWallet(page);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("100.00 U");
    expect(await sideways()).toBeLessThanOrEqual(0);
    await shot(page, "phone");
  });
});

/** Words cut in two by a line break (an address may be), and pieces of text drawn over each other. */
const badLayout = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const drawn: { text: string; r: DOMRect }[] = [];
  const walker = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent!.trim() || !node.parentElement!.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    for (const word of node.textContent!.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const rects = [...range.getClientRects()];
      if (rects.length > 1 && !/0x|-/.test(word[0])) found.push(`broken: ${word[0]}`);
      drawn.push(...rects.map((r) => ({ text: word[0], r })));
    }
  }
  drawn.forEach((a, i) => drawn.slice(i + 1).forEach((b) => {
    if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 2 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 6) found.push(`over: ${a.text} / ${b.text}`);
  }));
  return found;
});

test.describe("entry, put money in and wallet: the layout", () => {
  onLocalChain();

  test("no word is cut, nothing is drawn over anything, no sideways scroll, and the camera's corner is free", async ({ page }) => {
    const privateKey = generatePrivateKey();
    const account = privateKeyToAccount(privateKey);
    await giveBalance(account, 100n);
    await seatHouse();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address: account.address, privateKey, label: "Guest 1" }] }));
    const holds = async (name: string) => {
      for (const [width, height] of [[1920, 1080], [1440, 900], [390, 844]] as const) {
        await page.setViewportSize({ width, height });
        await screens(page);
        const what = `${name} at ${width}`;
        expect(await badLayout(page), what).toEqual([]);
        expect(await sidewaysScroll(page), what).toBe(0);
        if (width === 1920) expect(await cornerAfterScrolling(page), what).toEqual([]);
        await shot(page, `r8-${name}-${width}`);
      }
      await page.setViewportSize({ width: 1920, height: 1080 });
    };
    await page.goto("/#/app");
    await expect(page.getByTestId("wallet-guest")).toBeEnabled();
    await holds("entry");
    for (const width of [1920, 1440]) {
      await page.setViewportSize({ width, height: width * 0.5625 });
      const buttons = await page.locator(".ways .button").evaluateAll((all) => all.map((e) => [e.getBoundingClientRect().left, e.getBoundingClientRect().width].map(Math.round).join()));
      expect(new Set(buttons).size, `one column of ${buttons.length} buttons at ${width}: ${buttons.join(" | ")}`).toBe(1);
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.getByTestId("wallet-guest").click();
    await signedIn(page, account.address);
    await openAdd(page);
    await holds("add");
    await openWallet(page);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    await holds("wallet-sealed");
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-total")).toHaveText(/ U$/);
    await holds("wallet-open");
    await openPosition(page);
    await holds("wallet-position");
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
    await expect(page).toHaveURL(/#\/pay$/, { timeout: 60_000 });
    await expect(page.getByTestId("pay")).not.toHaveClass(/secondary/);
    await expect(replay).toHaveCount(0);
    await openAdd(page);
    await expect(page.getByTestId("first-step")).toContainText("A join would only wait right now", { timeout: 60_000 });
    await expect(page.getByTestId("add-to-pool")).toHaveClass(/secondary/);
    await expect(page.getByTestId("house-returning")).toContainText(/Round \d+ cannot be finished right now: it has 0 of 3 members\..*Paying someone needs no round\./);
    await shot(page, "replay-instead-guest");
    await page.getByRole("button", { name: "Disconnect" }).click();
    await go(page, "#/app");
    await replay.click();
    await expect(page.getByTestId("replay-story")).toBeVisible();
  });

  test("on a full screen no address and no seal is smaller than 18 px, on a visitor's pages and a member's", async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width: 1920, height: 1080 });
    const d = getDeployment("main", 97);
    const current = Number(await createPublicClient({ transport: http(RPC) }).readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }));
    const [guest] = JSON.parse(readFileSync(new URL("../../web/public/guest-wallets.json", import.meta.url), "utf8")) as { address: string }[];
    const measured: Record<string, number> = {};
    const measure = async (name: string, url: string) => {
      await page.goto(url);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForTimeout(2_000); // the first reads
      await screens(page);
      const sizes = await page.locator("main code, main .seal, main .seal-face").evaluateAll((all) =>
        all.filter((e) => e.checkVisibility()).map((e) => ({ what: e.className || e.tagName, size: parseFloat(getComputedStyle(e).fontSize) })));
      expect(sizes.filter((x) => x.size < 18), name).toEqual([]);
      measured[name] = sizes.length;
    };
    for (const path of ["outside", `round/${current - 1}`, `round/${current - 1}/details`]) await measure(path, `/#/${path}`);
    await page.goto(`/?guest=${guest!.address}&paid=1#/app`);
    await expect(viewer(page)).not.toHaveText("No wallet", { timeout: 60_000 });
    for (const path of ["received", "pay", "add", "wallet", "round", `round/${current - 1}/details`, "take-out", "cash-out"])
      await measure(`${path}, a member`, `/?guest=${guest!.address}&paid=1#/${path}`);
    console.log(`      addresses and seals measured: ${JSON.stringify(measured)}`);
    for (const name of ["outside", `round/${current - 1}/details`, "wallet, a member"]) expect(measured[name], name).toBeGreaterThan(0);
  });
});

test.describe("entry, put money in and wallet in private mode", () => {
  test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");

  test("your own wallet is not offered, and why; nothing leaves the browser but through the mixnet, and the address is not linked", async ({ page, baseURL }) => {
    test.setTimeout(400_000);
    const stand = await standInForNym(page);
    const hosts = new Set<string>();
    const sockets: string[] = [];
    page.context().on("request", (r) => void (/^https?:/.test(r.url()) && hosts.add(new URL(r.url()).host)));
    page.on("websocket", (s) => sockets.push(s.url()));
    await page.goto("/?route=nym#/app");
    await expect(page.getByTestId("wallet-connect")).toBeDisabled();
    await expect(page.locator(".ways")).toContainText("Not while the private network is on: a browser wallet such as MetaMask sends through servers of its own, which see your internet address.");
    await page.getByTestId("wallet-throwaway").click();
    await expect(page).toHaveURL(/#\/add$/, { timeout: 180_000 });
    const me = await inUse(page);
    const notLinked = async () => expect((await page.locator("a[href]").evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))).filter((href) => !href.startsWith(baseURL!) && href.toLowerCase().includes(me.toLowerCase()))).toEqual([]);
    await expect(page.getByTestId("no-gas-note")).toContainText("This wallet has no test BNB for gas.", { timeout: 180_000 });
    await notLinked();
    await openWallet(page);
    await expect(page.getByTestId("signer-address")).toHaveText(me);
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("0.00", { timeout: 180_000 });
    await notLinked();
    // Everything that was asked of another host went through the mixnet's client: the browser itself knows this site and Nym's directory.
    expect([...hosts].filter((h) => h !== new URL(baseURL!).host && h !== "validator.nymtech.net")).toEqual([]);
    expect(sockets).toEqual([]);
    expect(stand.given.length).toBeGreaterThan(0);
  });
});
