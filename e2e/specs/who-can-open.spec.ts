// "Who can open this?" on the card of a sealed payment. On chain 97 read only; on the mock chain with a payment made here.
import type { Page } from "@playwright/test";
import { abis, explainTx, letRead, readMember, stopReading, type Address, type Hash } from "@float/core";
import { createPublicClient, createWalletClient, decodeFunctionData, encodeFunctionData, encodeFunctionResult, http, multicall3Abi, pad, parseAbi, toHex, type Account } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet, hardhat } from "viem/chains";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { as, DOLLAR, gas, giveBalance, HOUSE, onLocalChain, openRound, PAYER, pc, visitor } from "../local";
import { inCorner, viewer } from "../pages/frame";
import { openPayment } from "../pages/home";
import { card, others } from "../pages/tx";
import { pool } from "../stage";

const SHORT = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const row = (page: Page, name: string | RegExp) => page.getByTestId("who-row").filter({ has: page.locator("strong", { hasText: name }) });
const said = (page: Page, name: string | RegExp) => row(page, name).getByTestId("who-answer");
// Before anybody has typed an address: the leading rows and the others behind their line.
const everyAnswer = (page: Page) => page.getByTestId("who-panel").getByTestId("who-answer").allTextContents();

const MEANING = "A wallet on the list can ask Zama's key network to open the amount for it, with its key. A contract on the list can compute with it, but has no key to open it with.";

/** The links that would show BscScan an address, anywhere in the page itself. The foot's three lead to our contracts. */
const addressLinks = (page: Page) => page.locator('main a[href*="/address/"]');

/** "Close" is not covered by "sealed", and a click would reach it. */
async function closeIsFree(page: Page, what: string) {
  const close = card(page).getByRole("button", { name: "Close", exact: true });
  // Whoever came by a link has nothing to go back to.
  if (!(await page.evaluate(() => history.state?.usr?.back))) return void (await expect(close, what).toHaveCount(0));
  const [a, b] = [(await card(page).locator("h1 .seal").boundingBox())!, (await close.boundingBox())!];
  expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${what}: "sealed" and "Close" apart`).toBe(true);
  await close.click({ trial: true }); // fails when something else would take the click
}

/** "X paid Y" on one line, inside its heading: only "sealed" may stand below it. */
async function oneLine(page: Page, what: string) {
  const said = card(page).locator("h1 .said");
  await expect(said).toBeVisible();
  expect(await said.evaluate((e) => [new Set([...e.getClientRects()].map((r) => Math.round(r.top))).size, Math.max(0, Math.ceil(e.getBoundingClientRect().right - e.closest("h1")!.getBoundingClientRect().right))]), what).toEqual([1, 0]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${what}: sideways`).toBeLessThanOrEqual(0);
  await closeIsFree(page, what);
}

const SIZES = [[1920, 1080], [1440, 900], [390, 844]] as const;
const guest = (n: number) => ({ label: `Guest ${n}`, role: "shared guest wallet" });
/** Names that these tests give to wallets, as a staged recording does. */
const stage = (page: Page, labels: object) => page.addInitScript((c) => sessionStorage.setItem("float.cast", c), JSON.stringify({ labels, disclosed: {} }));

/** Home, two clicks. */
async function openPanel(page: Page, path = "/#/") {
  await page.goto(path);
  await openPayment(page);
  await card(page).getByTestId("who-can-open").click();
}

/** Zama's access list asked by itself, without the page's code or Multicall3. */
const acl = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";
const abi = parseAbi(["function persistAllowed(bytes32 handle, address account) view returns (bool)", "function isAllowedForDecryption(bytes32 handle) view returns (bool)"]);
async function askDirectly(data: Hash) {
  const answer = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: acl, data }, "latest"] }) });
  return BigInt(((await answer.json()) as { result: Hash }).result) === 1n ? "yes" : "no";
}

/** A stand-in for Nym's client that hands the page's reads to the node by way of this test, as in private-network.spec. */
async function standInMixnet(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.exposeFunction("askNode", async (url: string, body: string) => {
    asked.push(body.toLowerCase());
    return (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).text();
  });
  await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export const setupMixTunnel = async () => {};
        export const getTunnelState = async () => ({ state: "ready" });
        export const mixFetch = async (url, init) => new Response(await window.askNode(String(url), String(init?.body ?? "")), { headers: { "content-type": "application/json" } });`,
    }));
  return asked;
}

test.describe("who can open this, on BSC testnet", () => {
  test.skip(LOCAL, "about the recorded payment");

  test("home, two clicks, no wallet: payer and payee yes, nobody else, and the list says the same when asked directly", async ({ page }) => {
    await openPanel(page);
    await expect(said(page, "Ana")).toHaveText("yes");
    await expect(said(page, "Ben")).toHaveText("yes");
    await expect(said(page, "Pool balance contract")).toHaveText("on the list");
    await expect(page.getByTestId("who-meaning")).toHaveText(MEANING);
    await expect(page.getByTestId("who-panel")).not.toContainText("may open");
    await expect(row(page, "Cy")).toContainText("joined the pool, no part in this payment");
    for (const name of ["Cy", "Our keeper", "Our deployer"]) await expect(said(page, name)).toHaveText("no");
    await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await expect(page.getByTestId("who-read")).toContainText(/Read from the chain at \d\d:\d\d:\d\d, block [\d,]+\./);
    await expect(page.getByTestId("who-panel")).toContainText("We hold the keys of Ana and Ben: test wallets of ours.");
    const handle = (await page.getByTestId("who-read").locator("code[title]").getAttribute("title")) as Hash;
    const rows = await page.getByTestId("who-row").evaluateAll((all) => all.map((r) => [r.getAttribute("data-address")!, r.querySelector("[data-testid=who-answer]")!.textContent]));
    expect(rows).toHaveLength(6);
    for (const [address, answer] of rows) expect(await askDirectly(encodeFunctionData({ abi, functionName: "persistAllowed", args: [handle, address as Address] })), address!).toBe(answer === "on the list" ? "yes" : answer);
    expect(await askDirectly(encodeFunctionData({ abi, functionName: "isAllowedForDecryption", args: [handle] }))).toBe("no");
    // The handle is the one in the payment's own receipt.
    const tx = new URL(page.url()).hash.match(/\/tx\/(0x[0-9a-f]{64})/)![1] as Hash;
    const pc = createPublicClient({ chain: bscTestnet, transport: http(RPC) });
    expect((await explainTx(pc as never, pool(), tx))!.payment!.handle).toBe(handle);
  });

  test("any address: a stranger gets no, the payer yes, and one that is no address is not asked about", async ({ page }) => {
    await openPanel(page);
    await expect(said(page, "Ana")).toHaveText("yes");
    const ana = (await row(page, "Ana").getAttribute("data-address"))!;
    const ask = async (text: string) => {
      await page.getByTestId("who-address").fill(text);
      await page.getByTestId("who-ask").click();
    };
    await ask("Ana");
    await expect(page.getByTestId("who-wrong")).toHaveText("That is not a complete address: it should be 0x and 40 more characters.");
    const typo = ana.replace(/[a-f]/, (c) => c.toUpperCase());
    await ask(typo);
    await expect(page.getByTestId("who-wrong")).toContainText("This address has a typo");
    await expect(page.getByTestId("who-typed")).toHaveCount(0);
    const stranger = privateKeyToAccount(generatePrivateKey()).address;
    await ask(` ${stranger} `);
    const typed = page.getByTestId("who-typed");
    await expect(typed.getByTestId("who-answer")).toHaveText("no");
    await expect(typed).toContainText(stranger); // all of it, so that it can be read back
    await expect(typed).toContainText(/Not on the list for this amount at \d\d:\d\d:\d\d, block [\d,]+\./);
    await expect(page.getByTestId("who-wrong")).toHaveCount(0);
    await expect(page.getByTestId("ours-label")).toHaveText("Wallets with a name are ours (test wallets).");
    await ask(ana.toLowerCase());
    await expect(typed.getByTestId("who-answer")).toHaveText("yes");
    await expect(typed).toContainText("On the list for this amount");
    // The contract that holds the amount is on the list as well, and gets no "yes" here either.
    await ask(pool().shares);
    await expect(typed.getByTestId("who-answer")).toHaveText("on the list");
  });

  test("a node that does not answer is \"no answer\", never \"no\", and it can be asked again", async ({ page }) => {
    await page.goto("/#/");
    await openPayment(page);
    await expect(card(page).getByTestId("who-can-open")).toBeVisible();
    await page.route(isRpc, (route) => route.abort());
    await card(page).getByTestId("who-can-open").click();
    expect([...new Set(await everyAnswer(page))]).toEqual(["…"]);
    await expect(page.getByTestId("who-no-answer")).toContainText("The chain did not answer.", { timeout: 90_000 });
    expect([...new Set(await everyAnswer(page))]).toEqual(["no answer"]);
    await expect(page.getByTestId("who-read")).toHaveCount(0);
    await expect(page.getByTestId("who-panel")).not.toContainText(/We hold|A contract on the list/);
    await page.unroute(isRpc);
    await page.getByTestId("who-no-answer").getByRole("button", { name: "Ask again" }).click();
    await expect(said(page, "Ana")).toHaveText("yes");
  });

  test("a node that is behind the payment is \"not read yet\", never \"no\"", async ({ page }) => {
    await page.goto("/#/");
    await openPayment(page);
    await expect(card(page).getByTestId("who-can-open")).toBeVisible();
    // As one a block behind the payment (150739094) answers: nobody is on the list yet.
    let behind = true;
    await page.route(isRpc, async (route) => {
      const ask = JSON.parse(route.request().postData() ?? "{}");
      if (!behind || !JSON.stringify(ask).toLowerCase().includes(acl.slice(2).toLowerCase())) return route.continue();
      const { args } = decodeFunctionData({ abi: multicall3Abi, data: ask.params[0].data });
      const answers = (args![0] as unknown[]).map((_, i) => ({ success: true, returnData: pad(toHex(i === 0 ? 150739093n : i === 1 ? 1798300000n : 0n)) }));
      await route.fulfill({ json: { jsonrpc: "2.0", id: ask.id, result: encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: answers }) } });
    });
    await card(page).getByTestId("who-can-open").click();
    await expect(page.getByTestId("who-no-answer")).toContainText("The node answered from block 150,739,093, before this payment's block 150,739,094.");
    expect([...new Set(await everyAnswer(page))]).toEqual(["not read yet"]);
    await expect(page.getByTestId("who-read")).toHaveCount(0);
    behind = false;
    await page.getByTestId("who-no-answer").getByRole("button", { name: "Ask again" }).click();
    await expect(said(page, "Ana")).toHaveText("yes");
  });

  test("the answers stay when the names of the guest wallets come in later", async ({ page }) => {
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route("**/guest-wallets.json", (route) => held.then(() => route.continue()));
    await openPanel(page);
    await expect(said(page, "Ana")).toHaveText("yes");
    const read = await page.getByTestId("who-read").innerText();
    const names = page.waitForResponse("**/guest-wallets.json");
    answer();
    await names;
    await page.waitForTimeout(2_000);
    expect(await page.getByTestId("who-read").innerText()).toBe(read);
  });

  test("a payment between two guest wallets: names stay whole, and the opened page is one screen", async ({ page }) => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.goto("about:blank");
      await page.goto("/#/tx/0xc9e4a8c8a1c777b6eaaea805aaecd3b9c073501e2d9d7508f39bcac6407bbf26");
      await expect(card(page).getByRole("heading", { level: 1 })).toHaveText("Guest 1 paid Guest 2 sealed");
      await oneLine(page, `${width}`);
      await page.getByTestId("who-can-open").click();
      await expect(said(page, "Guest 2")).toHaveText("yes");
      await expect(page.getByTestId("who-guest-keys")).toHaveText("The keys of Guest 1 and Guest 2 are published, so anyone can use them to open this amount.");
      await oneLine(page, `${width}, opened`);
      if (width === 1920) expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), "one screen").toBeLessThanOrEqual(0);
      await page.screenshot({ path: test.info().outputPath(`guest-${width}.png`), fullPage: true });
    }
  });

  test("the payment of Ana to Ben: \"sealed\" covers nothing, closed and opened", async ({ page }) => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.goto("about:blank");
      await page.goto("/#/tx/0x6d86922fdf85513963c7685c18b5df9c950e01050c9206b0602abb95bca1ab3e");
      await expect(card(page).getByRole("heading", { level: 1 })).toHaveText("Ana paid Ben sealed");
      await oneLine(page, `${width}`);
      await page.screenshot({ path: test.info().outputPath(`pay-closed-${width}.png`), fullPage: true });
      await page.getByTestId("who-can-open").click();
      await expect(said(page, "Ben")).toHaveText("yes");
      await oneLine(page, `${width}, opened`);
      if (width === 1920) expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), "one screen").toBeLessThanOrEqual(0);
      await page.screenshot({ path: test.info().outputPath(`pay-opened-${width}.png`), fullPage: true });
    }
  });

  test("no such button on a public payment, a join or a settlement", async ({ page }) => {
    await page.goto("/#/how");
    await page.getByTestId("plain-card").getByRole("button", { name: "What the explorer shows" }).click();
    await expect(card(page).getByTestId("tx-line")).toContainText("block ");
    await expect(card(page).getByTestId("who-can-open")).toHaveCount(0);
    // netted-07: Ana's join and the settlement.
    for (const tx of ["0x890025c4a6000e7a2a64a0d8981316abdcf3c1b4bbdf80a733907fe69863c049", "0xb0f85c9e6091cb916aafaada2e238a17c986626a248c3a2f0674becf76f86ee0"]) {
      await page.goto(`/#/app?tx=${tx}`);
      await expect(card(page).getByTestId("tx-line")).toContainText("block ");
      await expect(card(page).getByTestId("who-can-open")).toHaveCount(0);
    }
  });

  test("private mode: this read goes through the mixnet client as well, and none goes to a node directly", async ({ page }) => {
    const asked = await standInMixnet(page);
    const direct: string[] = [];
    page.context().on("request", (r) => {
      const url = new URL(r.url());
      if (isRpc(url) || url.host.endsWith("zama.org")) direct.push(url.host);
    });
    await openPanel(page, "/?route=nym#/");
    await expect(page.getByTestId("network-strip")).toHaveAttribute("data-phase", "ready");
    await expect(said(page, "Ana")).toHaveText("yes", { timeout: 90_000 });
    await expect(said(page, "Our keeper")).toHaveText("no");
    const stranger = privateKeyToAccount(generatePrivateKey()).address;
    await page.getByTestId("who-address").fill(stranger);
    await page.getByTestId("who-ask").click();
    await expect(page.getByTestId("who-typed").getByTestId("who-answer")).toHaveText("no", { timeout: 90_000 });
    expect(asked.filter((b) => b.includes(acl.slice(2).toLowerCase())).length).toBeGreaterThanOrEqual(2);
    expect(asked.some((b) => b.includes(stranger.slice(2).toLowerCase()))).toBe(true);
    // Any of these addresses may be the visitor's own: none of them leads to BscScan in this mode.
    await expect(page.getByTestId("who-panel").locator("a")).toHaveCount(0);
    await expect(addressLinks(page)).toHaveCount(0);
    expect(direct).toEqual([]);
  });

  test("private mode: no address on the outsider's page leads to BscScan, signed in or not", async ({ browser, page }) => {
    const open = async (p: Page, path: string) => {
      await p.goto(path);
      await p.getByTestId("worked-out-fold").locator(":scope > summary").click();
      await expect(p.getByTestId("worked-out").locator(".about li").first()).toBeAttached({ timeout: 90_000 });
      await expect(p.locator(".outside-wallets li").first()).toBeVisible({ timeout: 90_000 });
    };
    await standInMixnet(page);
    await open(page, "/?route=nym#/outside");
    await expect(addressLinks(page)).toHaveCount(0);
    // The visitor's own wallet: marked as before, and not linked either.
    const key = generatePrivateKey();
    const own = privateKeyToAccount(key).address;
    await useTestKey(page, key);
    await page.goto("about:blank");
    await open(page, "/?route=nym#/outside");
    const line = page.getByTestId("worked-out").locator(".about li", { has: page.locator(".tag-you") });
    await expect(line).toContainText(SHORT(own), { timeout: 90_000 });
    await expect(addressLinks(page)).toHaveCount(0);
    // Without private mode the addresses are links, as before.
    const direct = await browser.newPage({ baseURL: new URL(page.url()).origin });
    await open(direct, "/#/outside");
    expect(await addressLinks(direct).count()).toBeGreaterThan(0);
    await direct.close();
  });

  test("it fits: 1366 and 390 px without sideways scroll, and nothing under the face cam", async ({ page }) => {
    for (const [width, height] of [[1366, 768], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await openPanel(page);
      await expect(said(page, "Ana")).toHaveText("yes");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
      expect(await card(page).evaluate((c) => c.scrollWidth - c.clientWidth), `${width}, the card`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: test.info().outputPath(`who-${width}.png`) });
    }
    await page.setViewportSize({ width: 1920, height: 1080 });
    for (const path of ["/?capture=1#/", "/#/"]) {
      await openPanel(page, path);
      await expect(said(page, "Ana")).toHaveText("yes");
      await page.screenshot({ path: test.info().outputPath(path.includes("capture") ? "who-capture.png" : "who-1920.png") });
      expect(await inCorner(page)).toEqual([]);
      if (!path.includes("capture")) continue;
      await page.getByTestId("who-ask").scrollIntoViewIfNeeded();
      expect(await inCorner(page)).toEqual([]);
      await page.screenshot({ path: test.info().outputPath("who-capture-end.png") });
    }
  });
});

test.describe("who can open this, on the mock chain", () => {
  onLocalChain();

  test("the page of a payment: the chain's handle and block, three rows, and a stranger's no without scrolling", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const { hash } = await (await as(PAYER)).pay(privateKeyToAccount(generatePrivateKey()).address, 25n * DOLLAR);
    const { handle } = (await explainTx(pc, pool(), hash))!.payment!;
    const block = Number((await pc.getTransactionReceipt({ hash })).blockNumber).toLocaleString("en-US");
    await page.goto(`/#/tx/${hash}`);
    await expect(card(page).getByRole("heading", { level: 1 })).toContainText(/ paid 0x.* sealed$/);
    await expect(card(page).getByTestId("sealed-amount")).toHaveCount(1);
    await expect(card(page).getByTestId("handle")).toHaveText(`ciphertext handle ${handle.slice(0, 14)}…`);
    await expect(card(page).getByTestId("handle")).toHaveAttribute("title", handle);
    await expect(card(page).getByTestId("tx-line")).toContainText(`block ${block}`);
    await expect(card(page).locator("[data-money]")).toHaveCount(0);

    for (const [width, height] of [[1920, 1080], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("about:blank");
      await page.goto(`/#/tx/${hash}`);
      // Closed: the kit's space between two parts of a page (--space-6), under the ink and above the button.
      const open = page.getByTestId("who-can-open");
      await expect(open).toBeVisible();
      const [underInk, aboveButton, least] = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const ruler = document.body.appendChild(document.createElement("div"));
        ruler.style.width = "var(--space-6)";
        const least = ruler.getBoundingClientRect().width;
        ruler.remove();
        return [box(".explorer .handle").top - box(".explorer .seal").bottom, box('[data-testid="who-can-open"]').top - box(".explorer .tx-line").bottom, least] as const;
      });
      expect(least, "the kit's space").toBeGreaterThan(20);
      expect(underInk, `${width}: under the ink`).toBeGreaterThanOrEqual(least - 0.5);
      expect(aboveButton, `${width}: above the button`).toBeGreaterThanOrEqual(least - 0.5);
      await open.click();
      const leading = page.locator(".who-lead > .ui-rows > li");
      await expect(leading.getByTestId("who-answer")).toHaveText(["yes", "yes", "no"]);
      await expect(leading.filter({ visible: true })).toHaveCount(3);
      await expect(said(page, "Pool balance contract")).toBeHidden();
      await page.getByTestId("who-address").fill(privateKeyToAccount(generatePrivateKey()).address);
      await page.getByTestId("who-ask").click();
      const answer = page.getByTestId("who-typed").getByTestId("who-answer");
      await expect(answer).toHaveText("no");
      await expect(page.getByTestId("who-typed")).toContainText("Not on the list for this amount");
      expect(await page.evaluate(() => [scrollY, document.documentElement.scrollHeight - innerHeight]), `${width}: one screen`).toEqual([0, 0]);
      await expect(answer).toBeInViewport({ ratio: 1 });
      if (width === 1920) expect(await inCorner(page)).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`tx-${width}.png`) });
    }
    await others(page).click();
    await expect(said(page, "Pool balance contract")).toBeVisible();
    await expect(said(page, "Pool balance contract")).toHaveText("on the list");
  });

  test("a payment between named, guest or unnamed wallets: who paid whom stays on one line, and with the answers open it is one screen", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const payee = privateKeyToAccount(generatePrivateKey()).address;
    const { hash } = await (await as(PAYER)).pay(payee, 25n * DOLLAR);
    const casts = [
      ["Ana and Ben", { [PAYER.address]: { label: "Ana", team: "test wallet" }, [payee]: { label: "Ben", team: "test wallet" } }, null],
      ["guests", { [PAYER.address]: guest(1), [payee]: guest(2) }, "The keys of Guest 1 and Guest 2 are published, so anyone can use them to open this amount."],
      ["one guest", { [PAYER.address]: guest(1) }, "The key of Guest 1 is published, so anyone can use it to open this amount."],
      ["unnamed", {}, null],
    ] as const;
    for (const [name, labels, keys] of casts) {
      const view = await page.context().newPage();
      await stage(view, labels);
      for (const [width, height] of SIZES) {
        await view.setViewportSize({ width, height });
        await view.goto("about:blank");
        await view.goto(`/#/tx/${hash}`);
        await oneLine(view, `${name}, ${width}`);
        await view.screenshot({ path: test.info().outputPath(`${name.replaceAll(" ", "-")}-closed-${width}.png`), fullPage: true });
        await view.getByTestId("who-can-open").click();
        await expect(view.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
        if (keys) await expect(view.getByTestId("who-guest-keys")).toHaveText(keys);
        const stranger = privateKeyToAccount(generatePrivateKey()).address;
        await view.getByTestId("who-address").fill(stranger);
        await view.getByTestId("who-ask").click();
        await expect(view.getByTestId("who-typed").getByTestId("who-answer")).toHaveText("no");
        await expect(view.getByTestId("who-typed")).toContainText(stranger);
        await oneLine(view, `${name}, ${width}, opened`);
        if (width === 1920) {
          expect(await view.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${name}: one screen`).toBeLessThanOrEqual(0);
          expect(await inCorner(view)).toEqual([]);
        }
        await view.screenshot({ path: test.info().outputPath(`${name.replaceAll(" ", "-")}-${width}.png`), fullPage: true });
      }
      await view.close();
    }
  });

  test("with no node, the page of a transaction says so and can ask again", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const { hash } = await (await as(PAYER)).pay(privateKeyToAccount(generatePrivateKey()).address, 25n * DOLLAR);
    await page.route(isRpc, (route) => route.abort());
    await page.goto(`/#/tx/${hash}`);
    const lost = page.getByTestId("explorer-no-answer");
    await expect(lost).toHaveText("The RPC did not answer. Ask again", { timeout: 90_000 });
    await expect(card(page)).not.toContainText(/card/i);
    await page.unroute(isRpc);
    await lost.getByRole("button", { name: "Ask again" }).click();
    await expect(card(page).getByRole("heading", { level: 1 })).toContainText("sealed");
  });

  test("a signed-in wallet changes nothing on the page of a transaction", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const { hash } = await (await as(PAYER)).pay(privateKeyToAccount(generatePrivateKey()).address, 25n * DOLLAR);
    const read = async () => {
      await page.goto("about:blank");
      await page.goto(`/#/tx/${hash}?who=1`);
      await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
      await expect(viewer(page)).toHaveText("Outsider");
      const rows = await page.getByTestId("who-row").evaluateAll((all) => all.map((r) => `${r.getAttribute("data-address")} ${r.querySelector("[data-testid=who-answer]")!.textContent}`));
      return [await card(page).getByRole("heading", { level: 1 }).innerText(), ...rows];
    };
    // The name of the payer comes with the cast, not with a wallet: the same names both times.
    await page.addInitScript((c) => sessionStorage.setItem("float.cast", c), JSON.stringify({ labels: { [PAYER.address]: { label: "Payer", team: "test wallet" } }, disclosed: {} }));
    const outside = await read();
    await page.goto("about:blank"); // from a hash of the site itself a new address would not load the page again
    await visitor(page, useTestKey, generatePrivateKey());
    expect(await read()).toEqual(outside);
  });

  test("a join and a public payment have their transaction line and no such button", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const id = (await openRound()).id - 1;
    const join = (await readMember(pc, pool(), id, PAYER.address)).actionTx!;
    const payer = createWalletClient({ account: PAYER, chain: hardhat, transport: http(RPC), pollingInterval: 100 });
    const paid = await payer.writeContract({ address: pool().underlying, abi: abis.erc20, functionName: "transfer", args: [HOUSE[0].address, 1n] });
    await pc.waitForTransactionReceipt({ hash: paid });
    for (const [tx, title] of [[join, `Joined round ${id}`], [paid, "Public transfer"]] as const) {
      await page.goto(`/#/tx/${tx}`);
      await expect(card(page).getByRole("heading", { level: 1 })).toHaveText(title);
      await expect(card(page).getByTestId("tx-line")).toContainText("block ");
      await expect(card(page).getByTestId("who-can-open")).toHaveCount(0);
    }
  });

  test("a visitor's own payment: both sides yes, a house wallet and a stranger no", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const payee = privateKeyToAccount(generatePrivateKey()).address;
    const { hash } = await (await as(PAYER)).pay(payee, 25n * DOLLAR);
    await page.goto(`/#/app?tx=${hash}`);
    await card(page).getByTestId("who-can-open").click();
    const answer = (address: string) => page.locator(`[data-testid=who-row][data-address="${address}" i]`).getByTestId("who-answer");
    await expect(answer(PAYER.address)).toHaveText("yes");
    await expect(answer(payee)).toHaveText("yes");
    await expect(answer(pool().shares)).toHaveText("on the list");
    await expect(said(page, /^House/)).toHaveText("no");
    await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await expect(page.getByTestId("who-panel")).toContainText("stand-in for Zama's access list");
    await page.getByTestId("who-address").fill(privateKeyToAccount(generatePrivateKey()).address);
    await page.getByTestId("who-address").press("Enter");
    await expect(page.getByTestId("who-typed").getByTestId("who-answer")).toHaveText("no");

    // The button after a payment leads here: the panel is open already. Opened by its address, there is nothing to close it to.
    await page.goto("about:blank");
    await page.goto(`/#/app?tx=${hash}&who=1`);
    await expect(answer(payee)).toHaveText("yes");
    await expect(card(page).getByTestId("who-can-open")).toHaveAttribute("aria-expanded", "true");
    await expect(card(page).getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  });

  test("somebody whom a side lets read gets yes and by whom, and no again after the stop", async ({ page }) => {
    // Wallets of this test only: a permission that stays behind would change what other tests read.
    const [payer, payee, readerOfPayer, readerOfPayee] = [1, 2, 3, 4].map(() => privateKeyToAccount(generatePrivateKey()));
    await giveBalance(payer!, 100n);
    const { hash } = await (await as(payer!)).pay(payee!.address, 10n * DOLLAR);
    await gas(payee!.address);
    const by = (account: Account) => ({ pc, d: pool(), wc: createWalletClient({ account, chain: hardhat, transport: http(RPC), pollingInterval: 100 }) });
    await letRead(by(payer!), readerOfPayer!.address, 7);
    await letRead(by(payee!), readerOfPayee!.address, 7);
    await letRead(by(payer!), HOUSE[0].address, 7); // one of the fixed rows
    await page.goto(`/#/app?tx=${hash}`);
    await card(page).getByTestId("who-can-open").click();
    await expect(said(page, /^House/)).toHaveText("yes");
    await expect(row(page, /^House/)).toContainText("Not on the list itself: the payer lets it read.");
    const typed = page.getByTestId("who-typed");
    const ask = async (address: string) => {
      await page.getByTestId("who-address").fill(address);
      await page.getByTestId("who-ask").click();
    };
    for (const [reader, side] of [[readerOfPayer!, "payer"], [readerOfPayee!, "payee"]] as const) {
      await ask(reader.address);
      await expect(typed.getByTestId("who-answer")).toHaveText("yes");
      await expect(typed).toContainText(`Not on the list itself: the ${side} lets it read.`);
    }
    await expect(page.getByTestId("who-panel")).toContainText("Either side can let other wallets read for it; this panel knows only the ones it asked about.");
    await pc.request({ method: "evm_mine", params: [] } as never);
    await stopReading(by(payer!), readerOfPayer!.address);
    await ask(readerOfPayer!.address);
    await expect(typed.getByTestId("who-answer")).toHaveText("no");
    await stopReading(by(payer!), HOUSE[0].address);
  });

  test("paid to a contract: it is on the list, and the panel says that a contract has no key to open it with", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const { hash } = await (await as(PAYER)).pay(pool().dollars, DOLLAR); // any contract can be paid; the page's own form refuses this one
    await page.goto(`/#/app?tx=${hash}`);
    await card(page).getByTestId("who-can-open").click();
    const answer = (address: string) => page.locator(`[data-testid=who-row][data-address="${address}" i]`).getByTestId("who-answer");
    await expect(answer(pool().dollars)).toHaveText("yes");
    await expect(answer(pool().shares)).toHaveText("on the list");
    await expect(page.getByTestId("who-list-name")).toHaveText("Who is on the mock chain's stand-in for Zama's access list for this amount");
    await expect(page.getByTestId("who-meaning")).toHaveText(MEANING);
    await expect(page.getByTestId("who-panel")).not.toContainText("may open");
  });
});
