// The shell: every address of the app, what every page has around it, and what holds on every page.
import { readFileSync } from "node:fs";
import { readRound, WEB_RPCS_97 } from "@float/core";
import type { Page } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, isRpc, LOCAL, test, useTestKey } from "../fixtures";
import { addToPool, d, finish, giveBalance, HOUSE, onLocalChain, openRound, pc, seatHouse, shot, visitor } from "../local";
import { openRoundDetails } from "../pages/round";
import { cornerAfterScrolling, foot, inCorner, menu, ROUTES, sidewaysScroll, viewer } from "../pages/frame";
import { card } from "../pages/tx";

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

/** Hands the page two guest wallets that nobody else has. */
const withGuests = async (page: Page) => {
  const guests = [1, 2].map((n) => {
    const privateKey = generatePrivateKey();
    return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
  });
  await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
  return guests[0]!.address;
};

test.describe("shell", () => {
  test("QA2 N9: the local build does not say BSC testnet, and nothing links to an empty replay", async ({ page }) => {
    for (const path of ["/#/", "/#/app"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      if (LOCAL) await expect(page.locator("body")).not.toContainText("BSC testnet");
      else await expect(foot(page)).toContainText("BSC testnet, test dollars, unaudited.");
      const links = await page.locator('a[href="#/replay"]').count();
      await page.goto("/#/replay");
      const empty = page.getByTestId("replay-empty");
      await expect(empty.or(page.getByTestId("replay-run")).first()).toBeVisible();
      if (links) await expect(empty).toHaveCount(0);
    }
    if (LOCAL) await expect(page.getByTestId("replay-empty")).toContainText("This is the local mock build");
  });

  test("390 px: no horizontal scroll, the outsider view is a page of its own", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubSettlement(page);
    for (const path of ROUTES.map((route) => `/#${route}`)) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await sidewaysScroll(page), path).toBeLessThanOrEqual(0);
    }
    await page.goto("/#/app");
    await expect(page.getByTestId("outsider-panel")).toHaveCount(0);
    await page.getByRole("link", { name: "What an outsider sees" }).click();
    await expect(page.getByTestId("outsider-hidden")).toBeVisible();
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await page.goto(`/#/app?tx=${TX}`);
    await expect(page.getByTestId("explorer-venus-row")).toBeVisible();
    expect(await sidewaysScroll(page), "card").toBeLessThanOrEqual(0);
  });

  for (const who of ["a visitor", "a guest"])
    test(`nothing in the corner of the camera, also after scrolling, on any route: ${who}`, async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      await stubSettlement(page);
      const guest = await withGuests(page);
      if (who === "a guest") {
        await page.goto(`/?guest=${guest}#/app`);
        await expect(viewer(page)).toHaveText("Guest 1");
      }
      for (const path of [...ROUTES, `/tx/${TX}`, `/tx/${TX}?who=1`, "/round/1", "/round/1/details"]) {
        await page.goto(`/#${path}`);
        await expect(page.locator("main")).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(await cornerAfterScrolling(page), path).toEqual([]);
      }
      // The old recording address is harmless.
      await page.goto("/?capture=1#/app");
      await expect(page.locator("main")).toBeVisible();
      expect(await cornerAfterScrolling(page), "capture").toEqual([]);
    });

  test("the corner check sees what is drawn there without a word in it, and nothing else", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/#/limits");
    await expect(page.getByTestId("limits-panel")).toBeVisible();
    const plant = (style: string) => page.evaluate((css) => {
      document.querySelector("#planted")?.remove();
      const box = Object.assign(document.createElement("div"), { id: "planted", className: "planted" });
      box.style.cssText = `position: fixed; left: 1500px; top: 100px; width: 200px; height: 100px; ${css}`;
      document.body.append(box);
    }, style);
    for (const style of ["background: #eee", "background: linear-gradient(red, blue)", "border: 1px solid red", "border-left: 4px solid red", "background: #0001; height: 2000px"]) {
      await plant(style);
      expect(await inCorner(page), style).toEqual(["DIV planted"]);
    }
    for (const style of ["", "background: transparent", "border: 1px solid transparent", "background: red; visibility: hidden", "background: red; top: 300px", "background: red; left: 1240px", "border-bottom: 1px solid red; height: 400px"]) {
      await plant(style);
      expect(await inCorner(page), style || "nothing drawn").toEqual([]);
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

  test("a link opens the next page at its top", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 500 }); // short, so that the link is below the first screen
    await page.goto("/#/how");
    const link = page.getByTestId("how-wrong").getByRole("link");
    await link.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await link.click();
    await expect(page.getByTestId("limits-panel")).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test("on a large screen nothing a visitor reads is smaller than 18 px, labels 16", async ({ page }) => {
    for (const [path, loaded] of [["/#/app", page.locator(".wallets")], ["/#/round", page.getByTestId("round-id").first()]] as const) {
      await page.goto(path);
      await expect(loaded).toBeVisible({ timeout: 60_000 });
      const small = await page.evaluate(() => [...document.querySelectorAll("p, li, button, summary, span")].filter((e) =>
        e.checkVisibility() && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim().length > 25) && parseFloat(getComputedStyle(e).fontSize) < 18)
        .map((e) => `${getComputedStyle(e).fontSize} ${e.textContent!.slice(0, 60)}`));
      expect(small, path).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path).toBe(true);
    }
    if (process.env.FLOAT_SHOTS_DIR) await page.screenshot({ path: `${process.env.FLOAT_SHOTS_DIR}/large-app.png`, fullPage: true });
  });

  test("the chain does not answer: the page says so", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByTestId("chain-down")).toBeVisible({ timeout: 15_000 });
    await page.goto("/#/how");
    await expect(page.getByTestId("chain-silent").first()).toBeVisible({ timeout: 15_000 });
    await page.goto("/#/app"); // the way in: said above the choice of a wallet
    await expect(page.getByTestId("chain-down")).toBeVisible({ timeout: 15_000 });
    await page.goto("/#/round"); // and where a figure is missing, in its place
    if (LOCAL) await expect(page.locator("main").getByTestId("chain-silent")).toBeVisible({ timeout: 15_000 });
  });

  for (const who of ["a visitor", "a guest"])
    test(`every route opens for ${who}, with the frame around it`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await stubSettlement(page);
      const guest = await withGuests(page);
      const [name, note] = who === "a guest" ? ["Guest 1", "its key is published"] : ["Outsider", "no wallet"];
      if (who === "a guest") {
        await page.goto(`/?guest=${guest}#/app`);
        await expect(viewer(page)).toHaveText(name);
        // The way in leads on once the wallet's balance handle is read; a route opened before that would be left again.
        await expect(page).toHaveURL(/#\/(pay|add)$/);
      }
      for (const path of [...ROUTES, "/replay/nothing-of-that-name", `/tx/${TX}`, `/tx/${TX}?who=1`, "/round/1", "/round/1/details"]) {
        await page.evaluate((hash) => void (location.hash = hash), `#${path}`).catch(() => {});
        if (!page.url().startsWith("http")) await page.goto(`/#${path}`);
        // The way in leads a wallet on to the page for its first task.
        const on = path === "/app" && who === "a guest" ? /#\/(pay|add)$/ : new RegExp(`#${path.replace(/[?/]/g, "\\$&")}$`);
        await expect(page).toHaveURL(on);
        await expect(page.locator("main"), path).toHaveCount(1);
        await expect(page.locator("main"), path).toContainText(/\w/);
        const outside = path === "/outside" || path.startsWith("/tx/");
        // The front of the book has no name on it until there is a wallet; the entry page is not yet anybody's.
        const front = path === "/" && who === "a visitor";
        const entry = path === "/app" && who === "a visitor";
        if (front) await expect(viewer(page), path).toHaveCount(0);
        else await expect(viewer(page), path).toHaveText(outside ? "Outsider" : entry ? "No wallet" : name);
        if (!front && !entry && (!outside || who === "a visitor")) await expect(page.getByTestId("viewer-note"), path).toHaveText(note);
        else await expect(page.getByTestId("viewer-note"), path).toHaveCount(0);
        await expect(page.locator(".topbar").getByRole("link", { name: "Float" }), path).toHaveAttribute("href", "#/");
        await expect(page.getByTestId("network-line"), path).toContainText(LOCAL ? "Local mock chain, chain 31337" : "BSC testnet, chain 97");
        // A signed-in wallet keeps its menu, and its way back, on a page that shows what an outsider sees; somebody without one has neither.
        await expect(menu(page), path).toHaveCount(who === "a guest" ? 1 : 0);
        await expect(page.getByTestId("own-wallet-link"), path).toHaveCount(outside && who === "a guest" ? 1 : 0);
        await expect(foot(page), path).toContainText(LOCAL ? "Local mock chain: nothing here is encrypted for real." : "BSC testnet, test dollars, unaudited.");
        await expect(foot(page).getByRole("link", { name: "How this works" }), path).toHaveAttribute("href", "#/how");
      }
      expect(errors).toEqual([]);
    });

  test("every old address leads to its page, and what stands before and after the hash is kept", async ({ page }) => {
    await stubSettlement(page);
    const guest = await withGuests(page);
    const old: [string, string][] = [
      ["#/app", "#/app"], ["#/limits", "#/limits"], ["#/reader", "#/reader"], ["#/replay", "#/replay"], ["#/replay/netted-07", "#/replay/netted-07"],
      [`#/?tx=${TX}`, `#/tx/${TX}`], [`#/app?tx=${TX}`, `#/tx/${TX}`],
      [`#/?tx=${TX}&who=1`, `#/tx/${TX}?who=1`], [`#/app?tx=${TX}&who=1`, `#/tx/${TX}?who=1`],
      [`?capture=1#/app?tx=${TX}`, `?capture=1#/tx/${TX}`],
      // Read once and then taken out of the address, as before: a reload must not bring the guest back.
      [`?guest=${guest}&paid=1#/app?tx=${TX}`, `#/tx/${TX}`],
      [`?guest=${guest}&paid=1#/app`, "#/received"], // a wallet that came to see a payment
      ["?pool=rescue-demo#/app", "?pool=rescue-demo#/app"],
    ];
    for (const [from, to] of old) {
      await page.goto("about:blank"); // or only the hash would change
      await page.goto(`/${from}`);
      await expect(page.locator("main")).toBeVisible();
      await expect.poll(() => page.evaluate(() => location.search + location.hash), from).toBe(to);
      if (from.includes("tx=")) await expect(page.getByTestId("explorer-venus-row"), from).toBeVisible();
      if (to === "#/received") {
        await expect(viewer(page), from).toHaveText("Guest 1");
        await page.getByRole("button", { name: "Disconnect" }).click();
      }
    }
    // That `who=1` opens "Who can open this?" is tested on a payment, in who-can-open.spec.ts.
    // The link to the private network keeps its place in front of the hash; what it does is tested in private-network.spec.ts.
    await page.goto("about:blank");
    await page.goto("/?route=nym#/app");
    await expect.poll(() => page.evaluate(() => location.search + location.hash)).toBe("?route=nym#/app");
    // Nothing was open before such a link, so there is nothing to close it to.
    await page.goto("about:blank");
    await page.goto(`/#/app?tx=${TX}`);
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  });
});

test.describe("shell on the local chain", () => {
  onLocalChain();

  test("P0-2: 'all wallets are ours' only while no other wallet is on screen", async ({ page, browser, baseURL }) => {
    await seatHouse();
    const me = await visitor(page);
    await openRoundDetails(page, (await openRound()).id);
    await expect(page.locator(".round").first().getByTestId("member-row")).toHaveCount(2);
    await expect(page.getByTestId("ours-label")).toHaveText("Wallets with a name are ours (test wallets).");

    // The same screen once every wallet on it has a name of ours.
    const { id } = await openRound();
    const members = (await Promise.all(Array.from({ length: Math.min(6, id) }, (_, i) => readRound(pc, d, id - i)))).flatMap((r) => r.members);
    const labels = Object.fromEntries([...new Set([me.address, ...members])].map((a, i) => [a, { label: `Ours ${i + 1}` }]));
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await visitor(second, useTestKey, generatePrivateKey(), { labels });
    await openRoundDetails(second, id);
    await expect(second.getByTestId("ours-label")).toHaveText("Wallets with a name are ours (test wallets)."); // the signer is not
    await second.getByRole("button", { name: "Disconnect" }).click();
    await second.evaluate(() => sessionStorage.removeItem("float.testKey"));
    await expect(second.getByTestId("signer-address")).toHaveCount(0);
    await expect(second.getByTestId("ours-label")).toHaveText("All wallets on this screen are ours (test wallets).");
    await context.close();
  });

  test("the menu is on every page of a member, on the left, and beside what an outsider sees as well", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await useTestKey(page, key);
    const outsiders = ["/outside", "/tx"];
    for (const route of [...ROUTES, "/round/1", "/round/1/details"]) {
      await page.goto(`/#${route}`);
      await expect(page.locator("main")).toBeVisible();
      if (outsiders.includes(route)) {
        await expect(viewer(page)).toHaveText("Outsider");
        await expect(menu(page).getByRole("link"), route).toHaveText(["Pay", "Round", "Cash out", "Private network"]);
        await expect(page.getByTestId("account"), "the cover is an outsider's: no address on it").toHaveCount(0);
        await page.getByTestId("own-wallet-link").click();
        await expect(page).toHaveURL(/#\/wallet$/);
        await page.goBack();
        await expect(page.locator(".topbar").getByRole("link", { name: "Connect wallet" }), "a wallet is connected").toHaveCount(0);
        continue;
      }
      await expect(viewer(page), route).toHaveText("You");
      await expect(menu(page).getByRole("link")).toHaveText(["Pay", "Round", "Cash out", "Private network"]);
      const { x, width } = (await menu(page).boundingBox())!;
      expect(x + width, route).toBeLessThan(480);
    }
    await page.goto("/#/pay");
    await expect(menu(page).locator('[aria-current="page"]')).toHaveText("Pay");
    await expect(page.getByTestId("tab-leave"), "one form on this page").toHaveCount(0);
    await viewer(page).click();
    await expect(page).toHaveURL(/#\/wallet$/);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  });

  test("a payment from an address: nothing is sent for it, its step is said on other pages, and its result is there again until a reload", async ({ page }) => {
    const key = generatePrivateKey();
    const me = privateKeyToAccount(key);
    await giveBalance(me, 100n);
    await visitor(page, useTestKey, key);
    const sent = () => pc.getTransactionCount({ address: me.address });
    const before = await sent();
    const go = (hash: string) => page.evaluate((to) => void (location.hash = to), hash);
    await go(`#/pay?to=${HOUSE[0].address}`);
    await expect(page.getByTestId("pay-to")).toHaveValue("House 1");
    await page.getByTestId("pay-amount").fill("10");
    await page.waitForTimeout(1_000);
    expect(await sent(), "before the press").toBe(before);
    // The answers come slowly, so that there is time to leave the page.
    await page.route(isRpc, async (route) => (await new Promise((r) => setTimeout(r, 300)), route.continue().catch(() => {})));
    await page.getByTestId("pay").click();
    await go("#/limits");
    await expect(page.getByTestId("task-line")).toHaveText(/\w/);
    await expect(page.getByTestId("task-line")).toHaveCount(0, { timeout: 90_000 });
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await go("#/pay");
    await expect(page.getByTestId("sent-amount")).toHaveText("You paid House 1 10.00U");
    await page.reload();
    await expect(page.getByTestId("pay-amount")).toBeVisible();
    await expect(page.getByTestId("sent-amount")).toHaveCount(0);
  });

  test("a round of your own that waits for a press is said on every other page, and the line leads to it", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const line = page.getByTestId("round-reminder");
    await expect(line, "the page that added says it as well").toContainText(`You are in round ${id}.`);
    await page.evaluate(() => void (location.hash = "#/limits"));
    await expect(line).toContainText(`You are in round ${id}.`);
    await line.getByRole("link", { name: "See the round" }).click();
    await expect(page).toHaveURL(new RegExp(`#/round/${id}$`));
    await expect(page.getByTestId("round-page")).toBeVisible();
    await expect(line, "this page has the round itself").toHaveCount(0);
    await finish(page);
    await page.evaluate(() => void (location.hash = "#/limits"));
    await expect(page.getByTestId("limits-panel")).toBeVisible();
    await page.waitForTimeout(3_000);
    await expect(line, "nothing is left to press").toHaveCount(0);
  });
});

test.describe("shell on the testnet", () => {
  test.skip(LOCAL, "run files are chain 97");

  test("1920 px: the pages of reading stand beside the slim cover, and the corner is free", async ({ page }) => {
    for (const [path, selector] of [["/replay", ".replay"], ["/limits", ".limits-page"], ["/reader", ".reader-page"]] as const) {
      await page.goto(`/#${path}`);
      await expect(page.locator(selector)).toBeVisible();
      const { left, right } = await page.locator(selector).evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right }; });
      // Right beside the slim cover, which an outsider's page has too.
      const coverEnds = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().right);
      expect(coverEnds).toBe(300);
      expect(left).toBeGreaterThanOrEqual(coverEnds);
      expect(left).toBeLessThanOrEqual(coverEnds + 80);
      expect(right).toBeLessThanOrEqual(1440);
      await shot(page, `left-${selector.slice(1)}`);
    }
  });

  test("the site goes on when the first node does not answer", async ({ page }) => {
    const first = new URL(WEB_RPCS_97[0]!).origin;
    let refused = 0;
    await page.route((url) => url.origin === first, (route) => (refused++, route.abort()));
    await page.goto("/#/how");
    await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year.*\d+\.\d{2} U/, { timeout: 60_000 });
    await page.goto("/#/round");
    await expect(page.getByTestId("round-id").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("chain-down")).toHaveCount(0);
    expect(refused).toBeGreaterThan(0);
  });
});
