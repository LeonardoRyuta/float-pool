// Private network mode (docs/NYM.md). On the chain-97 build, read only: nothing here sends a transaction. Some tests put a
// stand-in in Nym's place; the others use the real mixnet, so they are slow, and the one that sends everything through it
// writes the routing report of the run to test-results/routing-report.md.
// Against the public site: FLOAT_SITE_URL, and FLOAT_SITE_COMMIT=<commit that site was built from> for the report's head.
// Leave FLOAT_KEYS_DIR unset there, so the page is as a visitor gets it.
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { connect, type AddressInfo } from "node:net";
import type { Page, Request } from "@playwright/test";
import { abis, getDeployment, LOGS_RPC_97 } from "@float/core";
import { createPublicClient, http, toFunctionSelector } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { directRow } from "../mask";
import { deployedCommit } from "../send-checks";
import { cornerAfterScrolling, lastBlock, ROUTES, sidewaysScroll } from "../pages/frame";
import { counts, openNetwork, standInForNym, strip, turnOff } from "../pages/network";
import { lookOutside } from "../pages/outside";

const RELAYER = "https://relayer.testnet.zama.org/v2/keyurl";
const DIRECTORY = "validator.nymtech.net";
const SLOW = { timeout: 180_000 };
const PENDING_OF = toFunctionSelector("function pendingOf(uint256,address)").slice(2);
const CANNOT_TELL = "The browser connected to this site. This page cannot tell whether it also reached Nym's directory or a gateway.";
/** Neither the chain's node nor Zama's. The stand-in answers for it; nobody is asked. */
const THIRD = "https://ethereum-sepolia-rpc.publicnode.com/";
const SHOTS = process.env.FLOAT_SHOTS_DIR;
const shot = async (page: Page, name: string) => void (SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` })));

/** Every host the browser asks from now on, workers included, and every WebSocket. `only`: this tab, not the whole browser. */
function contacts(page: Page, only = false) {
  const hosts = new Map<string, number>();
  const sockets: string[] = [];
  (only ? page : page.context()).on("request", (r: Request) => {
    const url = new URL(r.url());
    if (/^https?:$/.test(url.protocol)) hosts.set(url.host, (hosts.get(url.host) ?? 0) + 1);
  });
  page.on("websocket", (s) => sockets.push(new URL(s.url()).host));
  return { hosts, sockets };
}
/** The round before the open one: what the line about the first answers names is about the last two, and this one has members. */
async function previousRound() {
  const d = getDeployment("main", 97);
  return Number(await createPublicClient({ transport: http(RPC) }).readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" })) - 1;
}
const rpcs = (hosts: Map<string, number>) => [...hosts.keys()].filter((h) => isRpc(new URL(`https://${h}`)) || h.endsWith("zama.org"));
/** Keeps the browser's own fetch where only this test can find it, as a careless library would. */
const keepNativeFetch = (page: Page) => page.addInitScript(() => ((window as any).nativeFetch = window.fetch.bind(window)));

/**
 * Ways to a BSC node's WebSocket that do not use the page's own `WebSocket`: a frame, a window and a worker each bring a
 * new one. "WENT OUT" unless the browser reports that the page's Content-Security-Policy refused it.
 */
const socketsAround = async (page: Page) => page.evaluate(async (zamaFile) => {
  const node = "wss://bsc-testnet.drpc.org";
  const out: Record<string, string> = {};
  const seen = (told: Promise<unknown>) => Promise.race([told.then(() => "blocked by the browser"), new Promise<string>((done) => setTimeout(() => done("WENT OUT"), 5_000))]);
  const inWindow = async (name: string, w: any) => {
    const told = new Promise((done) => w.document.addEventListener("securitypolicyviolation", done));
    const socket = new w.WebSocket(node);
    out[name] = await seen(told);
    socket.close();
  };
  const frame = document.body.appendChild(document.createElement("iframe"));
  await inWindow("WebSocket of an empty frame", frame.contentWindow);
  const popup = window.open("about:blank")!;
  await inWindow("WebSocket of an empty window", popup);
  popup.close();
  const code = `addEventListener("securitypolicyviolation", () => postMessage("blocked")); new WebSocket(${JSON.stringify(node)})`;
  const file = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  for (const [name, Own] of [["WebSocket in a worker of its own", Worker], ["WebSocket in a frame's worker", (frame.contentWindow as any).Worker]] as const) {
    const worker = new Own(file);
    out[name] = await seen(new Promise((done) => (worker.onmessage = done)));
    worker.terminate();
  }
  // Zama's worker, from this site's own file: started from its address it has no policy. It takes commands by message
  // (Comlink); these two make a function from text in it and run it.
  const plain: Worker = new (frame.contentWindow as any).Worker(zamaFile, { type: "module" });
  out["Zama's worker file, started through a frame"] = await new Promise((done) => {
    setTimeout(() => done("no answer"), 20_000);
    plain.onerror = () => done("blocked by the browser");
    plain.onmessage = ({ data }) => {
      const text = `return new Promise((ok) => { const s = new WebSocket(${JSON.stringify(node)}); s.onopen = () => { s.close(); ok("WENT OUT"); }; s.onerror = () => ok("no answer from the node"); })`;
      if (data === "zama-encrypt-worker-ready") plain.postMessage({ id: "1", type: "CONSTRUCT", path: ["init", "constructor"], argumentList: [{ type: "RAW", value: text }] });
      else if (data?.id === "1") {
        const made: MessagePort = data.value;
        made.onmessage = (m) => done(String(m.data.value));
        made.postMessage({ id: "2", type: "APPLY", path: [], argumentList: [] });
      }
    };
  });
  plain.terminate();
  // A script written into a frame, and one that asks the browser to load an address ahead: both are inline scripts.
  const ran = new Promise((done) => addEventListener("message", (e) => e.data === "ran" && done(0)));
  const written = document.createElement("iframe");
  written.srcdoc = `<script>parent.postMessage("ran", "*")<\/script>`;
  document.body.append(written);
  out["a script written into a frame"] = await Promise.race([ran.then(() => "WENT OUT"), new Promise<string>((done) => setTimeout(() => done("blocked by the browser"), 3_000))]);
  const told = new Promise((done) => document.addEventListener("securitypolicyviolation", done, { once: true }));
  const ahead = document.createElement("script");
  ahead.type = "speculationrules";
  ahead.textContent = JSON.stringify({ prefetch: [{ urls: ["https://bsc-testnet.bnbchain.org/"] }] });
  document.head.append(ahead);
  out["loading an address ahead (speculation rules)"] = await seen(told);
  frame.remove();
  written.remove();
  return out;
}, await zamaWorkerFile(page));

/** The address of Zama's encryption worker, read from the site's own scripts. */
async function zamaWorkerFile(page: Page) {
  const get = async (url: string) => (await page.request.get(url)).text();
  const main = (await page.evaluate(() => [...document.scripts].map((s) => s.src))).find((src) => /assets\/index-/.test(src))!;
  for (const [file] of (await get(main)).matchAll(/encrypt\.worker-[\w-]+\.js/g)) {
    const url = new URL(file, main).href;
    if ((await get(url)).includes("zama-encrypt-worker-ready")) return url;
  }
  throw new Error("Zama's worker is not among the site's files");
}

type Seen = { host: string; what: string; done: boolean };
/** The page's own list of what went through the mixnet. `done`: an answer came. */
const flowsOf = (page: Page): Promise<Seen[]> =>
  page.evaluate(() => (window as any).floatRouteState().flows.filter((f: any) => f.via === "mixnet").map((f: any) => ({ host: f.host, what: f.what, done: f.ms !== undefined && !f.error })));
/** The figures on the page are the answers in that list, for each server and in all. */
const sameAsFlows = (page: Page) =>
  expect.poll(async () => {
    const [done, shown] = [(await flowsOf(page)).filter((f) => f.done), await counts(page)];
    const real = { total: done.length, node: done.filter((f) => /bnbchain\.org(:|$)/.test(f.host)).length, zama: done.filter((f) => f.host.endsWith(".zama.org")).length };
    return JSON.stringify(real) === JSON.stringify(shown) || { real, shown };
  }).toBe(true);

test.describe("private network", () => {
  test.afterEach(async ({ page }, info) => {
    if (info.status === info.expectedStatus) return;
    const state = await page.evaluate(() => (window as any).floatRouteState?.()).catch(String);
    console.log(JSON.stringify(state, null, 1)); // host, kind of request, sizes and times; no parameters
  });

  test("the local mock build does not offer it", async ({ page }) => {
    test.skip(!LOCAL, "about the mock build");
    await page.goto("/?route=nym#/app");
    await expect(page.getByTestId("wallet-guest")).toBeVisible();
    await expect(strip(page)).toHaveCount(0);
    await expect(page.getByTestId("network-choice")).toHaveCount(0);
    await openNetwork(page);
    await expect(page.getByTestId("network-not-offered")).toHaveText("It is not offered here: the mock chain runs on this computer, where the mixnet cannot reach it.");
    for (const id of ["network-on", "network-off", "network-total", "network-ask-again"]) await expect(page.getByTestId(id), id).toHaveCount(0);
  });

  test("without the mixnet nothing is sent, and the page asks before it goes back to a direct connection", async ({ page, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(240_000);
    await page.route(`https://${DIRECTORY}/**`, (route) => route.abort());
    const { hosts, sockets } = contacts(page);
    await page.goto("/?route=nym#/app");
    await expect(strip(page)).toHaveAttribute("data-phase", "failed", SLOW);
    await expect(strip(page)).toContainText("nothing was sent and nothing can be read");
    await page.waitForTimeout(3_000);
    expect([...hosts.keys()].filter((h) => h !== new URL(baseURL!).host && h !== DIRECTORY)).toEqual([]);
    expect(sockets).toEqual([]);
    // The choice stays through a reload without the address saying so, until the visitor changes it.
    await page.goto("/#/limits");
    await expect(strip(page)).toBeVisible();
    await expect(strip(page)).toHaveAttribute("data-phase", "failed", SLOW);
    await page.goto("/#/app");
    await page.getByTestId("wallet-throwaway").click();
    const me = (await page.getByTestId("signer-address").innerText()).toLowerCase();
    // BscScan would see this wallet together with the internet address of this computer.
    await expect(page.getByTestId("account")).toHaveAttribute("href", "#/wallet");
    await expect(page.getByTestId("foot")).toContainText("BscScan links open outside the mixnet.");
    // Turning it off asks first, names the wallet, and signs it out: the nodes do not get it with the address of this computer.
    const bodies: string[] = [];
    page.on("request", (r) => bodies.push((r.postData() ?? "").toLowerCase()));
    await page.getByTestId("network-off").click();
    await expect(page.getByTestId("network-ask")).toContainText("the BSC nodes this page asks and Zama's relayer see your internet address");
    await expect(page.getByTestId("network-ask-wallet")).toContainText(me.slice(0, 6), { ignoreCase: true });
    await page.getByTestId("network-stay").click();
    await expect(page.getByTestId("network-ask")).toHaveCount(0);
    await expect(strip(page)).toBeVisible();
    expect(rpcs(hosts)).toEqual([]);
    await turnOff(page);
    await expect(strip(page)).toHaveCount(0);
    await expect.poll(() => rpcs(hosts).length).toBeGreaterThan(0);
    await expect(page.getByTestId("last-block"), "the chain is read again").toBeVisible();
    await expect(page.getByTestId("signer-address")).toHaveCount(0);
    expect(bodies.length).toBeGreaterThan(3);
    expect(bodies.filter((b) => b.includes(me.slice(2))), "nothing is asked for the wallet").toEqual([]);
    expect(new URL(page.url()).search).toBe("");
  });

  test("without a connection the strip says so in plain words, and the raw error is in a fold", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(240_000);
    await page.route(`https://${DIRECTORY}/**`, (route) => route.abort());
    await page.goto("/?route=nym#/app");
    await expect(strip(page)).toHaveAttribute("data-phase", "failed", SLOW);
    await expect(strip(page).getByRole("status")).toHaveText("Private network is on. There is no connection to the Nym mixnet, so nothing was sent and nothing can be read. This page tried 4 times.");
    const error = page.getByTestId("network-error").locator("p");
    await expect(error).toBeHidden();
    await page.getByTestId("network-error").locator("summary").click();
    await expect(error).toBeVisible();
    await expect(error).toHaveText(/\w/);
    const raw = await error.innerText();
    console.log(`      the error in the fold: ${raw}`);
    expect(await strip(page).getByRole("status").innerText()).not.toContain(raw);
  });

  test("a frame, a window or a worker brings no direct WebSocket to a BSC node", async ({ page, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    await page.route(`https://${DIRECTORY}/**`, () => {}); // held: the mixnet is not needed for this
    const { hosts, sockets } = contacts(page);
    await page.goto("/?route=nym#/limits");
    await expect(strip(page)).toBeVisible();
    const tried = await socketsAround(page);
    expect(Object.entries(tried).filter(([, result]) => result !== "blocked by the browser")).toEqual([]);
    expect(Object.keys(tried)).toHaveLength(7);
    expect([...hosts.keys()].filter((h) => h !== new URL(baseURL!).host && h !== DIRECTORY)).toEqual([]);
    expect(sockets).toEqual([]);
  });

  /** The three pages with figures from the chain, each with the places that say why a figure is missing. */
  async function missing(page: Page) {
    const said: string[] = [];
    await page.goto("/?route=nym#/how");
    for (const id of ["live-numbers", "plain-card", "net-line"]) said.push(await page.getByTestId(id).innerText());
    await page.goto("/?route=nym#/app");
    await expect(page.getByTestId("wallet-guest")).toBeVisible();
    said.push(await page.locator("main").innerText());
    await expect(page.getByTestId("still-reading")).toHaveCount(0); // only while the connection stands
    await page.goto("/?route=nym#/replay");
    said.push(await page.getByTestId("replay-story").innerText());
    return said;
  }

  test("while it connects, the figures wait for the private connection; without one, that is what is missing", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(300_000);
    let cut = () => {};
    const held = new Promise<void>((done) => (cut = done));
    await page.route(`https://${DIRECTORY}/**`, (route) => held.then(() => route.abort()).catch(() => {}));
    await page.goto("/?route=nym#/");
    await expect(strip(page)).toHaveAttribute("data-phase", "connecting", SLOW);
    await page.waitForTimeout(12_000); // longer than the patience of the direct mode
    for (const text of await missing(page)) {
      expect(text).toMatch(/waiting for the private connection/i);
      expect(text).not.toMatch(/not answering|did not answer/);
    }
    await expect(strip(page)).toHaveAttribute("data-phase", "connecting");
    cut();
    await expect(strip(page)).toHaveAttribute("data-phase", "failed", SLOW);
    await page.waitForTimeout(12_000);
    for (const text of await missing(page)) {
      expect(text).toMatch(/no private connection/);
      expect(text).not.toMatch(/not answering|did not answer|waiting for the private/);
    }
    await page.goto("/?route=nym#/app");
    await expect(page.getByTestId("chain-down")).toContainText("no working private connection", SLOW);
  });

  test("once it is connected, the chain is called silent only after a patience that fits the mixnet", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    // A stand-in for Nym's client: the connection check is answered, and nothing after it. No mixnet in this test.
    const { hosts } = contacts(page);
    await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `export const setupMixTunnel = async () => {};
          export const getTunnelState = async () => ({ state: window.stoodIn ?? "ready" });
          export const mixFetch = (url, init) => String(init?.body ?? "").length >= 4000 ? Promise.resolve(new Response("{}")) : new Promise(() => {});`,
      }));
    await page.clock.install();
    await page.goto("/?route=nym#/how");
    await expect(strip(page)).toHaveAttribute("data-phase", "ready");
    const live = page.getByTestId("live-numbers");
    await page.clock.runFor(40_000);
    await expect(live).toContainText("being read now");
    await expect(page.getByTestId("net-line-recorded")).toContainText("waiting for the chain's answer through the private connection");
    expect(await page.locator("main").innerText()).not.toMatch(/not answering/);
    await page.clock.runFor(6_000);
    await expect(live).toContainText("not known, because the chain is not answering through the private connection");
    await expect(page.getByTestId("net-line-recorded")).toContainText("the chain is not answering through the private connection now.");
    await expect(page.getByTestId("plain-card")).toContainText("the chain is not answering through the private connection now.");
    // The connection stops: from then on it is the reason, not the chain.
    await page.evaluate(() => ((window as any).stoodIn = "failed"));
    await page.clock.runFor(6_000);
    await expect(strip(page)).toHaveAttribute("data-phase", "silent");
    await expect(live).toContainText("not known, because the private connection has stopped");
    expect(await page.locator("main").innerText()).not.toMatch(/not answering/);
    expect(rpcs(hosts)).toEqual([]);
  });

  test("an encryption runs in Zama's worker, not in the page, which stays usable", async ({ page }) => {
    test.skip(LOCAL, "the mock chain has no encryption worker");
    // The stand-in once more: it passes every request of the page and of the worker on, by way of this test. The self-test
    // encrypts a number for a wallet made in memory and sends no transaction.
    await page.exposeFunction("askHost", async (url: string, method: string, headers: Record<string, string>, body?: string) => {
      const r = await fetch(url, { method, headers, body });
      return { status: r.status, type: r.headers.get("content-type") ?? "", body: Buffer.from(await r.arrayBuffer()).toString("base64") };
    });
    await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `export const setupMixTunnel = async () => {};
          export const getTunnelState = async () => ({ state: "ready" });
          export const mixFetch = async (url, init) => {
            const q = new Request(url, init);
            const a = await window.askHost(q.url, q.method, Object.fromEntries(q.headers), q.method === "GET" ? undefined : await q.text());
            return new Response(Uint8Array.from(atob(a.body), (c) => c.charCodeAt(0)), { status: a.status, headers: { "content-type": a.type } });
          };`,
      }));
    const said: string[] = [];
    page.on("console", (m) => said.push(m.text()));
    await page.addInitScript(() => {
      let last = performance.now();
      (window as any).longestStop = 0;
      setInterval(() => {
        const now = performance.now();
        (window as any).longestStop = Math.max((window as any).longestStop, now - last);
        last = now;
      }, 50);
    });
    await page.goto("/?route=nym#/selftest");
    await expect(page.getByTestId("selftest-encrypt-ms")).toContainText("proof of", SLOW);
    const stop = Math.round(await page.evaluate(() => (window as any).longestStop));
    console.log(`longest stop of the page: ${stop} ms`);
    // The SDK goes on in the page when its worker does not start, and only says so in the console.
    expect(said.filter((text) => /encrypt offload|calling thread/i.test(text))).toEqual([]);
    expect(stop, "longest stop of the page, in ms").toBeLessThan(2_000);
  });

  test("while the first answers are on their way, the page of a round says that more will appear, and stops when they are in", async ({ page, context }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    // The stand-in again. This one passes the page's reads on to the chain's node, by way of this test, while the page lets it.
    await page.exposeFunction("askNode", async (url: string, body: string) => (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).text());
    await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `export const setupMixTunnel = async () => {};
          export const getTunnelState = async () => ({ state: "ready" });
          export const mixFetch = async (url, init) => {
            const body = String(init?.body ?? "");
            if (body.length >= 4000 && !window.answers) return new Response("{}");
            while (!window.answers) await new Promise((next) => setTimeout(next, 50));
            return new Response(await window.askNode(String(url), body), { headers: { "content-type": "application/json" } });
          };`,
      }));
    const answers = (on: boolean) => page.evaluate((v) => void ((window as any).answers = v), on);
    const note = page.getByTestId("still-reading");
    await page.goto(`/?route=nym#/round/${await previousRound()}/details`);
    await expect(strip(page)).toHaveAttribute("data-phase", "ready");
    await expect(note).toHaveText(/^Still reading through the mixnet: [1-9]\d* s\. Not here yet: the rounds, who joined or left, where each round stands and earlier rounds\.$/); // how long rounds take is asked for once a round is read
    await expect(page.locator(".outside-wallets")).toHaveCount(0);
    await answers(true);
    await expect(note).toHaveCount(0, SLOW);
    // Only now, with everything on the page: nothing comes after the line has gone.
    await expect(page.getByTestId("recent-rounds").first()).toBeVisible({ timeout: 500 });
    const length = () => page.locator("main").evaluate((e) => (e as HTMLElement).innerText.length);
    const whole = await length();
    await page.waitForTimeout(4_000);
    expect(Math.abs((await length()) - whole), "figures may change by a digit, no part may come").toBeLessThan(20);
    await lookOutside(page, () => expect(page.getByTestId("outsider-public").getByText("in Venus for the whole pool")).toBeVisible());
    // It does not come back for later reads, and a wallet has first reads of its own.
    await answers(false);
    await page.waitForTimeout(3_000);
    await expect(note).toHaveCount(0);
    await page.evaluate(() => void (location.hash = "#/app"));
    await page.getByTestId("wallet-throwaway").click();
    await expect(note).toContainText("Not here yet: what this wallet can do");
    await expect(note, "what is on the page already is not named").not.toContainText(/who joined|earlier rounds/);
    await page.evaluate(() => void (location.hash = "#/add")); // the page that puts money in offers nothing yet
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByTestId("get-test-dollars")).toHaveCount(0);
    await expect(page.getByTestId("add-to-pool")).toHaveCount(0);
    await answers(true);
    await expect(page.getByTestId("get-test-dollars")).toBeVisible(SLOW); // on the page that puts money in, where the way in leads
    await expect(note).toHaveCount(0, SLOW);
    // The default mode never says it, however long a read takes.
    const direct = await context.browser()!.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: "block" });
    const other = await direct.newPage();
    await other.route((url) => isRpc(url), () => {});
    await other.goto("/#/app");
    await expect(other.getByTestId("wallet-guest")).toBeVisible();
    await other.waitForTimeout(4_000);
    await expect(other.getByTestId("still-reading")).toHaveCount(0);
    await direct.close();
  });

  test("who joined or left shows before any transaction or older round is looked up; a receipt is looked up when it is asked for", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    // The stand-in once more, passing reads on. Whole blocks, receipts and the large question about old rounds wait for `letGo`.
    const slow: string[] = [];
    let letGo = () => {};
    const held = new Promise<void>((done) => (letGo = done));
    await page.exposeFunction("askNode", async (url: string, body: string) => {
      // Who is still to be paid is asked for each round, the earlier ones too: long enough to see what the line says meanwhile.
      if (body.length <= 40_000 && body.includes(PENDING_OF)) await new Promise((later) => setTimeout(later, 2_000));
      if (/"eth_getTransactionReceipt"|"eth_getBlockByNumber","params":\["0x[\da-f]+",true\]/.test(body)) slow.push("transaction");
      else if (body.length > 40_000) slow.push("old rounds");
      else return (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).text();
      await held;
      return (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body })).text();
    });
    await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `export const setupMixTunnel = async () => {};
          export const getTunnelState = async () => ({ state: "ready" });
          export const mixFetch = async (url, init) => {
            const body = String(init?.body ?? "");
            return new Response(await window.askNode(String(url), body), { headers: { "content-type": "application/json" } });
          };`,
      }));
    await page.goto(`/?route=nym#/round/${await previousRound()}/details`);
    // Every text of the line while a round's status is on the page, from the first one on.
    await page.evaluate(() => {
      const seen = ((window as any).lines = new Set<string>());
      new MutationObserver(() => {
        const line = document.querySelector("[data-testid=still-reading]")?.textContent?.split("Not here yet: ")[1];
        if (line && document.querySelector(".round [data-testid=round-state]")) seen.add(line);
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    const rows = page.getByTestId("member-row");
    await expect(rows.first()).toBeAttached(SLOW);
    const did = rows.locator(".did");
    await expect.poll(async () => (await did.allTextContents()).every((t) => /^(joined|left|joined and left)$/.test(t)), SLOW).toBe(true);
    expect(slow.filter((s) => s === "transaction"), "nothing was looked up for a receipt").toEqual([]);
    await lookOutside(page, () => expect(page.locator(".outside-wallets li").first()).toContainText(/(joined|left) round \d+/, SLOW));
    const note = page.getByTestId("still-reading");
    await expect(note, "it names what is still missing").toContainText("earlier rounds");
    await expect(note, "and not what is on the page").not.toContainText(/the rounds,|who joined or left/);
    // One row's receipt, wherever it is on the page.
    const row = rows.filter({ visible: true }).first();
    await row.getByRole("button", { name: "Receipt" }).click();
    await expect(row.getByRole("button", { name: "Looking it up…" })).toBeDisabled();
    await expect.poll(() => slow).toContain("transaction");
    letGo();
    await expect(page.getByTestId("explorer-card").getByRole("link", { name: /BscScan/ }).first()).toBeVisible(SLOW);
    await page.getByTestId("explorer-card").getByRole("button", { name: "Close" }).click();
    await expect(row.getByRole("button", { name: "Receipt" })).toBeEnabled();
    await lookOutside(page, async () => {
      await page.getByTestId("earlier-rounds").locator("summary").click();
      await expect(page.getByTestId("earlier-rounds").locator("li").first()).toContainText(/Round \d+: \d+ member/, SLOW);
    });
    await expect(note).toHaveCount(0, SLOW);
    const lines = await page.evaluate(() => [...(window as any).lines] as string[]);
    console.log(lines.map((line) => `      ${line}`).join("\n"));
    expect(lines.filter((line) => /earlier rounds/.test(line)), "the slow reads were waited for").not.toEqual([]);
    for (const line of lines) expect(line, "where a round stands is on its card").not.toContain("where each round stands");
  });

  test("the count is of answers that came: held and refused requests do not raise it, and one press asks the node once", async ({ page, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    const { hosts, sockets } = contacts(page);
    const nym = await standInForNym(page, "hold");
    await page.goto("/?route=nym#/network");
    await expect(strip(page)).toHaveAttribute("data-phase", "ready");
    await expect(strip(page)).toBeHidden();
    await expect(page.locator("main h1")).toHaveText("Private network is On");
    await expect.poll(() => nym.given.length).toBeGreaterThan(0);
    await page.waitForTimeout(2_000);
    await expect(page.getByTestId("network-node")).toHaveText("waiting for an answer");
    await expect(page.getByTestId("network-zama")).toHaveText("nothing asked yet");
    expect(await counts(page)).toEqual({ total: 0, node: 0, zama: 0 });
    await expect(page.locator(".ui-aside"), "no way is named before an answer came by it").toHaveCount(0);

    nym.mood = "answer";
    const answered = (server: RegExp) => nym.given.filter((g) => g.answered && server.test(g.host)).length;
    const equal = () => expect.poll(async () => {
      const [shown, node, zama] = [await counts(page), answered(/bnbchain\.org/), answered(/zama\.org/)];
      return JSON.stringify(shown) === JSON.stringify({ total: node + zama, node, zama }) || { shown, node, zama };
    }).toBe(true);
    await expect.poll(async () => (await counts(page)).node).toBeGreaterThan(0);
    await equal();
    await expect(page.locator(".ui-aside")).toHaveText(["through the Nym mixnet"]);
    await expect(page.getByTestId("network-direct-hosts")).toHaveText("Reached directly: this site, Nym's directory, one Nym gateway.");

    // One press, one question for the block, and the cover has the same answer. Zama's server is not asked by it.
    await expect.poll(() => nym.given.every((g) => g.answered)).toBe(true);
    const before = await counts(page);
    const blocks = () => nym.given.filter((g) => g.what === "eth_blockNumber").length;
    const asked = blocks();
    await page.getByTestId("network-ask-again").click();
    await expect(page.getByTestId("network-asked")).toHaveText(/^The last block read is [\d,]+\.$/);
    expect(await page.getByTestId("network-asked").innerText()).toBe(`The last block read is ${(await lastBlock(page)).toLocaleString("en-US")}.`);
    expect(blocks()).toBe(asked + 1);
    await expect.poll(async () => (await counts(page)).node).toBeGreaterThanOrEqual(before.node + 1);
    expect((await counts(page)).zama).toBe(0);
    await equal();

    // A question to Zama's server is counted there.
    await page.evaluate(async (url) => void (await fetch(url)), RELAYER);
    await expect(page.getByTestId("network-zama")).toHaveText("1");
    await equal();

    // Refused: nothing rises, however often it is tried, and the page says that no answer came.
    nym.mood = "fail";
    await page.waitForTimeout(1_000);
    const last = await counts(page);
    const tries = nym.given.length;
    await page.getByTestId("network-ask-again").click();
    await expect(page.getByTestId("network-asked")).toHaveText("BNB Chain's node gave no block.", SLOW);
    expect(nym.given.length).toBeGreaterThan(tries);
    expect(await counts(page)).toEqual(last);
    await expect(page.locator("main")).not.toContainText(/payment|round|everyone/i);

    expect([...hosts.keys()], "the browser asked nobody but this site").toEqual([new URL(baseURL!).host]);
    expect(sockets).toEqual([]);
  });

  test("a node that refuses is not asked in a storm, and what the page says of it goes when a block came", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    const nym = await standInForNym(page);
    await page.goto("/?route=nym#/network");
    await expect(page.getByTestId("last-block")).toBeVisible();
    const says = page.getByTestId("network-asked");
    for (const mood of ["429", "limit"] as const) {
      await expect.poll(async () => (await counts(page)).total === nym.given.length).toBe(true);
      nym.mood = mood;
      const [asked, shown] = [nym.given.length, (await counts(page)).total];
      await page.getByTestId("network-ask-again").click();
      await expect(says).toHaveText("BNB Chain's node gave no block.");
      await page.waitForTimeout(12_000);
      const more = nym.given.length - asked;
      console.log(`      ${mood}: ${more} requests in the 12 s after the press`);
      // The press is given twice to each of the two addresses. The page's own reads may fall into the same time, with as many.
      expect(more, "requests after one press").toBeLessThanOrEqual(12);
      expect((await counts(page)).total - shown, "each refusal is an answer, and nothing else is counted").toBe(more);
      await expect(says).toHaveText("BNB Chain's node gave no block.");
      // Without another press: the next regular read brings a block, and then that is said.
      nym.mood = "answer";
      await expect(says).toHaveText(/^The last block read is [\d,]+\.$/, { timeout: 60_000 });
      expect(await says.innerText()).toBe(`The last block read is ${(await lastBlock(page)).toLocaleString("en-US")}.`);
    }
    // And it goes on with the cover, not with the press.
    const then = await lastBlock(page);
    await expect.poll(() => lastBlock(page), { timeout: 60_000 }).toBeGreaterThan(then);
    await expect(says).toHaveText(`The last block read is ${(await lastBlock(page)).toLocaleString("en-US")}.`);
    // A press that takes long says so.
    nym.mood = "hold";
    await page.getByTestId("network-ask-again").click();
    await expect(says).toHaveText(/^Asking BNB Chain's node: \d s\.$/);
    await expect(says).toHaveText(/^BNB Chain's node has not answered for 1\d s\.$/);
  });

  test("the count goes on after the 2,000 requests that the page keeps a list of", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    const nym = await standInForNym(page);
    await page.goto("/?route=nym#/limits"); // where no count is shown
    await expect(page.getByTestId("last-block")).toBeVisible();
    nym.mood = "empty";
    await page.evaluate(async (url) => {
      for (let i = 0; i < 21; i++) await Promise.all(Array.from({ length: 100 }, () => fetch(url)));
    }, RELAYER);
    nym.mood = "answer";
    await openNetwork(page);
    await expect(page.getByTestId("network-zama")).toHaveText("2,100");
    expect((await flowsOf(page)).length).toBeLessThanOrEqual(2_000);
    await expect.poll(async () => { const c = await counts(page); return c.total - c.node; }).toBe(2_100);
    // The page's own reads go on, so both numbers are read anew in each look.
    await expect.poll(async () => (await counts(page)).total - nym.given.filter((g) => g.answered).length).toBe(0);
    await page.getByTestId("network-more").click();
    await expect(page.getByTestId("network-hosts").locator("caption")).toContainText("The last 2,000 requests");
  });

  test("turning it on: with the site's service worker at work, no direct request ends after the private page was asked for", async ({ browser, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(240_000);
    // The other tests block service workers. This one lets the site's own finish what a page has left behind.
    const context = await browser.newContext({ baseURL, serviceWorkers: "allow", viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    await context.route(`https://${DIRECTORY}/**`, () => {}); // held: the mixnet is not needed for this
    type Direct = { host: string; from: string; began: number; ended?: number };
    const direct = new Map<Request, Direct>();
    context.on("request", (r) => {
      const url = new URL(r.url());
      if (isRpc(url) || url.host.endsWith("zama.org")) direct.set(r, { host: url.host, from: r.serviceWorker() ? "service worker" : "page", began: Date.now() });
    });
    const ended = (r: Request) => { const one = direct.get(r); if (one) one.ended = Date.now(); };
    context.on("requestfinished", ended);
    context.on("requestfailed", ended);
    // Slow enough that reads are always under way at the press.
    await context.route(isRpc, async (route) => {
      await new Promise((later) => setTimeout(later, 400));
      await route.continue().catch(() => {});
    });
    await page.goto("/#/network");
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller).catch(() => false), "it reloads the page once").toBe(true);
    let through = 0;
    for (let i = 0; i < 4; i++) {
      await page.goto("about:blank");
      await page.goto("/#/network");
      await expect(page.getByTestId("last-block")).toBeVisible();
      await page.waitForRequest((r) => isRpc(new URL(r.url())));
      direct.clear();
      const asked = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes("route=nym")).then(() => Date.now());
      await page.waitForTimeout(i * 100);
      await page.getByTestId("network-on").click();
      const left = await asked;
      await expect(page.locator("main h1")).toHaveText("Private network is On");
      await page.waitForTimeout(3_000);
      const all = [...direct.values()];
      through += all.filter((d) => d.from === "service worker").length;
      const late = all.filter((d) => !d.ended || d.ended > left || d.began > left).map((d) => `${d.host} (${d.from}) began ${d.began - left}, ended ${d.ended && d.ended - left}`);
      expect(late, `round ${i + 1}, ms from the request for the private page`).toEqual([]);
      await page.evaluate(() => { sessionStorage.setItem("float.route", "direct"); localStorage.removeItem("float.route"); });
    }
    expect(through, "the service worker did carry the page's requests").toBeGreaterThan(0);
    await context.close();
  });

  test("a switch that does not go through: the page reads on and can be asked again, and no late load follows", async ({ page, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(240_000);
    const asked: number[] = [];
    page.on("request", (r) => void (isRpc(new URL(r.url())) && asked.push(Date.now())));
    const button = page.getByTestId("network-on");
    const missed = "The private page did not load. Private network is Off.";
    // The server answers without a page and the member goes on to another one; or it answers far too late.
    for (const mood of ["no page", "late"]) {
      await page.goto("about:blank");
      await page.goto("/#/network");
      await expect(page.getByTestId("last-block")).toBeVisible();
      let went = 0;
      let answer = () => {};
      const late = new Promise<void>((done) => (answer = done));
      await page.route(/route=nym/, async (route) => {
        went = Date.now();
        if (mood === "no page") return route.fulfill({ status: 204 });
        await late;
        await route.continue().catch(() => {});
      });
      // Set before the press: while a load is under way the browser does not answer a test's calls to the page.
      if (mood === "no page") await page.evaluate(() => void setTimeout(() => (location.hash = "#/round"), 6_000));
      await button.click({ noWaitAfter: true });
      await expect.poll(() => went, "it goes").toBeGreaterThan(0);
      await page.waitForTimeout(29_000); // it reads on after twenty-five (STILL_HERE_MS in leaving.ts)
      const after = asked.filter((at) => at > went).map((at) => at - went);
      expect(after.length, `${mood}: it reads on`).toBeGreaterThan(0);
      expect(after[0], `${mood}: ms without a request`).toBeGreaterThan(24_500);
      answer();
      await page.waitForTimeout(3_000);
      expect(page.url(), `${mood}: still the direct page`).toBe(new URL(mood === "no page" ? "/#/round" : "/#/network", baseURL).href);
      const block = await lastBlock(page);
      await expect.poll(() => lastBlock(page), { message: `${mood}: the blocks go on`, timeout: 30_000 }).toBeGreaterThan(block);
      // Asked for while it was leaving.
      if (mood === "no page") await expect.poll(() => page.locator("main").innerText().then((t) => t.length)).toBeGreaterThan(100);
      await page.evaluate(() => void (location.hash = "#/network"));
      await expect(button).toBeEnabled();
      await expect(button.locator("..")).toContainText(missed);
      await expect(page.locator("main")).not.toContainText(/Waiting for the requests|Loading the private page/);
      await shot(page, "network-off-missed");
      await page.unrouteAll({ behavior: "ignoreErrors" });
      // The press is remembered, so a reload would open the private page. Here the next round starts direct.
      await page.evaluate(() => { sessionStorage.setItem("float.route", "direct"); localStorage.removeItem("float.route"); });
    }
    // The next press goes through, also over a slow connection: the page waits for it, and says so.
    await page.route(`https://${DIRECTORY}/**`, () => {});
    await page.route(/route=nym/, async (route) => {
      await new Promise((later) => setTimeout(later, 14_000));
      await route.continue().catch(() => {});
    });
    await page.evaluate(() => {
      const main = document.querySelector("main")!;
      new MutationObserver(() => main.innerText.includes("Loading the private page.") && sessionStorage.setItem("said", "yes")).observe(main, { subtree: true, childList: true, characterData: true });
    });
    await button.click({ noWaitAfter: true });
    await expect(page.locator("main h1")).toHaveText("Private network is On", { timeout: 40_000 });
    expect(await page.evaluate(() => sessionStorage.getItem("said"))).toBe("yes");
  });

  test("Nym's directory answers and no gateway does: the page does not say that it reached neither", async ({ browser, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(300_000);
    // Outside the browser, as a firewall is: only the directory can be reached.
    const refused = new Set<string>();
    const wall = createServer().on("connect", (req, socket) => {
      socket.on("error", () => {});
      if (req.url !== `${DIRECTORY}:443`) return refused.add(req.url!), void socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      const up = connect(443, DIRECTORY, () => { socket.write("HTTP/1.1 200 OK\r\n\r\n"); up.pipe(socket); socket.pipe(up); });
      up.on("error", () => socket.destroy());
    });
    await new Promise<void>((done) => wall.listen(0, "127.0.0.1", done));
    const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 }, proxy: { server: `http://127.0.0.1:${(wall.address() as AddressInfo).port}`, bypass: "localhost" } });
    try {
      const page = await context.newPage();
      let answers = 0;
      page.on("response", (r) => void (new URL(r.url()).host === DIRECTORY && r.ok() && answers++));
      await page.goto("/?route=nym#/network");
      await expect(strip(page)).toHaveAttribute("data-phase", "failed", { timeout: 240_000 });
      expect(answers).toBeGreaterThan(0);
      expect([...refused].filter((h) => h.endsWith(":9001")).length, "gateways tried").toBeGreaterThan(0);
      await expect(page.getByTestId("network-direct-hosts")).toContainText(CANNOT_TELL);
      await expect(page.locator("main")).not.toContainText("Reached directly");
      expect(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight)).toBeLessThanOrEqual(1);
      await shot(page, "network-failed-directory-answered");
    } finally {
      await context.close();
      wall.closeAllConnections();
      wall.close();
    }
  });

  test("connecting, failed and stopped are said on every page, and nothing is counted meanwhile", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(400_000);
    const everywhere = async (phase: string, words: RegExp) => {
      for (const route of ROUTES) {
        await page.evaluate((r) => void (location.hash = `#${r}`), route);
        await expect(strip(page), `${phase} on ${route}`).toBeVisible();
        await expect(strip(page)).toHaveAttribute("data-phase", phase);
        await expect(strip(page).getByRole("status")).toContainText(words);
        await expect(page.getByTestId("network-off"), "one way to turn it off").toHaveCount(1);
      }
      await openNetwork(page);
      await expect(page.getByTestId("network-ask-again")).toHaveCount(0);
      for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight), `${phase}, ${width}: screens`).toBeLessThanOrEqual(1);
      }
      expect(await cornerAfterScrolling(page)).toEqual([]);
      await shot(page, `network-${phase}`);
    };
    // Later the box about the lost connection comes on top of it.
    const withBox = async (name: string) => {
      await expect(page.getByTestId("chain-down")).toBeVisible({ timeout: 120_000 });
      for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
        await page.setViewportSize({ width, height });
        const [high, count] = await page.evaluate(() => [document.documentElement.scrollHeight / innerHeight, parseFloat(getComputedStyle(document.querySelector('[data-testid="network-total"]')!).fontSize)]);
        expect.soft(high, `${name} with the box, ${width}: screens`).toBeLessThanOrEqual(1);
        if (width === 1920) expect(count, "the main figure").toBeGreaterThanOrEqual(72);
      }
      expect(await cornerAfterScrolling(page)).toEqual([]);
      await shot(page, `network-${name}-box`);
    };
    let cut = () => {};
    const held = new Promise<void>((done) => (cut = done));
    await page.route(`https://${DIRECTORY}/**`, (route) => held.then(() => route.abort()).catch(() => {}));
    await page.goto("/?route=nym#/network");
    await expect(strip(page)).toHaveAttribute("data-phase", "connecting", SLOW);
    await everywhere("connecting", /Connecting to the Nym mixnet: \d+ s/);
    const nothing = async () => {
      expect(await counts(page)).toEqual({ total: 0, node: 0, zama: 0 });
      for (const id of ["network-node", "network-zama"]) await expect(page.getByTestId(id)).toHaveText("nothing asked yet");
    };
    await nothing();
    cut();
    await expect(strip(page)).toHaveAttribute("data-phase", "failed", SLOW);
    await everywhere("failed", /There is no connection to the Nym mixnet/);
    await withBox("failed");
    await expect(page.getByTestId("network-direct-hosts")).toContainText(CANNOT_TELL);
    await nothing();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const nym = await standInForNym(page);
    await page.goto("about:blank");
    await page.goto("/?route=nym#/network");
    await expect.poll(async () => (await counts(page)).node).toBeGreaterThan(0);
    // The tallest the page gets: a third server is listed too.
    nym.mood = "empty";
    await page.evaluate((url) => fetch(url).then(() => {}), THIRD);
    nym.mood = "answer";
    await expect(page.getByTestId("network-others")).toContainText(new URL(THIRD).host);
    await page.evaluate(() => ((window as any).stoodIn = "failed"));
    await expect(strip(page)).toHaveAttribute("data-phase", "silent");
    await everywhere("silent", /has stopped passing this page's requests on/);
    await expect(page.getByTestId("network-others")).toBeVisible();
    nym.mood = "fail";
    await withBox("silent");
    nym.mood = "answer";
    // Once it stands, the way to turn it off is on the details page, and it asks first.
    await page.reload();
    await expect(strip(page)).toHaveAttribute("data-phase", "ready");
    await page.getByTestId("network-more").click();
    await page.getByTestId("network-off").click();
    await expect(page.getByTestId("network-ask")).toContainText("Turn it off in this tab?");
    await shot(page, "network-details");
    await page.getByTestId("network-stay").click();
    await turnOff(page);
    await expect(strip(page)).toHaveCount(0);
    await openNetwork(page);
    await expect(page.locator("main h1")).toHaveText("Private network is Off");
  });

  test("the page fits one screen, with the corner free, on and off", async ({ page }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    await standInForNym(page);
    await useTestKey(page, generatePrivateKey()); // with the whole cover
    for (const [mode, path] of [["off", "/#/network"], ["on", "/?route=nym#/network"]] as const) {
      await page.goto("about:blank");
      await page.goto(path);
      if (mode === "on") await expect.poll(async () => (await counts(page)).node).toBeGreaterThan(0);
      else await expect(page.getByTestId("network-node")).toHaveText("directly");
      for (const [width, height] of [[1920, 1080], [1440, 900], [390, 844]] as const) {
        await page.setViewportSize({ width, height });
        const long = await page.evaluate(() => document.documentElement.scrollHeight / innerHeight);
        expect(long, `${mode}, ${width}: screens`).toBeLessThanOrEqual(width === 390 ? 2.2 : 1);
        expect(await sidewaysScroll(page), `${mode}, ${width}`).toBe(0);
        await shot(page, `network-${mode}-${width}`);
        // While the film runs the count gets longer. The text is put there and back; the page did not count it.
        if (mode === "on") {
          const places = (figure: string) => page.getByTestId("network-node").evaluate((e, to) => {
            const [li, was] = [e.closest("li")!, e.firstChild!.nodeValue];
            e.firstChild!.nodeValue = to;
            const boxes = [li, li.querySelector(".ui-aside")!, li.querySelector(".ui-note")!].map((x) => x.getBoundingClientRect()).map((r) => [r.height, r.top]);
            e.firstChild!.nodeValue = was;
            return boxes;
          }, figure);
          expect(await places("1888"), `${width}: nothing moves down`).toEqual(await places("1"));
        }
        if (width !== 1920) continue;
        expect(await cornerAfterScrolling(page)).toEqual([]);
        const sizes = await page.locator(".network-now").evaluate((e) => [...e.querySelectorAll("*")].filter((x) => [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())).map((x) => parseFloat(getComputedStyle(x).fontSize)));
        expect(Math.min(...sizes), "smallest text, in px").toBeGreaterThanOrEqual(24);
        if (mode === "on") expect(Math.max(...sizes), "the count").toBeGreaterThanOrEqual(72);
      }
      await expect(page.locator("[data-money]")).toHaveCount(0);
      expect(await page.locator("main .button:not(.secondary)").count()).toBeLessThanOrEqual(1);
    }
  });

  test("an address with ?route=nym is remembered for new tabs, and a reload does not undo another tab's choice", async ({ page: a, context }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    await context.route(`https://${DIRECTORY}/**`, () => {}); // nobody answers: the tabs stay "connecting"
    const remembered = (p: Page) => p.evaluate(() => localStorage.getItem("float.route"));
    const tab = async (path: string) => {
      const p = await context.newPage();
      const { hosts } = contacts(p, true);
      await p.goto(path);
      return { p, hosts };
    };
    await a.goto("/?route=direct#/app");
    expect(await remembered(a)).toBeNull();
    // As a judge does it: the address first, then the site again in a new tab without it.
    const b = await tab("/?route=nym#/app");
    await expect(strip(b.p)).toBeVisible();
    const c = await tab("/#/app");
    await expect(strip(c.p)).toBeVisible();
    expect(new URL(c.p.url()).search).toBe("?route=nym");
    // C turns it off. B reloads with ?route=nym in its address, stays private, and does not bring the memory back.
    await turnOff(c.p);
    await expect(strip(c.p)).toHaveCount(0);
    await b.p.reload();
    await expect(strip(b.p)).toBeVisible();
    expect(await remembered(b.p)).toBeNull();
    const d = await tab("/#/app");
    await expect(d.p.getByTestId("wallet-guest")).toBeVisible();
    await expect(strip(d.p)).toHaveCount(0);
    // The same address in a tab that is direct is a new choice.
    await c.p.goto("/?route=nym#/limits");
    await expect(strip(c.p)).toBeVisible();
    expect(await remembered(c.p)).toBe("nym");
    expect(rpcs(b.hosts)).toEqual([]);
  });

  test("after it is turned off, Back does not turn it on again or bring the memory back; a typed address does", async ({ page: a, context }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    await context.route(`https://${DIRECTORY}/**`, () => {}); // nobody answers: private tabs stay "connecting"
    const remembered = (p: Page) => p.evaluate(() => localStorage.getItem("float.route"));
    const direct = async (p: Page) => {
      await expect(p.getByTestId("live-rate").or(p.getByTestId("live-numbers")).first()).toBeVisible();
      await expect(strip(p)).toHaveCount(0);
      expect(new URL(p.url()).search).toBe("");
      expect(await remembered(p)).toBeNull();
    };
    await a.goto("/#/app");
    await a.goto("/?route=nym#/how");
    await expect(strip(a)).toBeVisible();
    await a.evaluate(() => void (location.hash = "#/app"));
    await turnOff(a);
    await direct(a);
    await a.goBack(); // this entry was private
    await direct(a);
    await a.goBack();
    await direct(a);
    await a.goForward();
    await direct(a);
    const b = await context.newPage();
    await b.goto("/#/app");
    await direct(b);
    // The way "See it as the person you paid" opens a tab from a private one, after another tab turned the mode off.
    const c = await context.newPage();
    await c.goto(`/?guest=0x${"1".repeat(40)}&paid=1&route=nym#/app`);
    await expect(strip(c)).toBeVisible();
    expect(await remembered(c)).toBeNull();
    // A typed or clicked address is a choice.
    await a.goto("/?route=nym#/limits");
    await expect(strip(a)).toBeVisible();
    expect(await remembered(a)).toBe("nym");
  });

  test("after it is turned off, Back through several pages of the private visit and a reload stay direct", async ({ page: a, context }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    await context.route(`https://${DIRECTORY}/**`, () => {}); // nobody answers: private tabs stay "connecting"
    const direct = async (p: Page, hash?: string) => {
      await expect.poll(() => p.evaluate(() => [location.search, sessionStorage.getItem("float.route"), localStorage.getItem("float.route")])).toEqual(["", "direct", null]);
      if (hash) expect(new URL(p.url()).hash).toBe(hash);
      await expect(strip(p)).toHaveCount(0);
    };
    await a.goto("/#/app");
    await a.goto("/?route=nym#/");
    await expect(strip(a)).toBeVisible();
    for (const hash of ["#/app", "#/limits", "#/replay"]) {
      await a.evaluate((h) => void (location.hash = h), hash);
      await expect(a).toHaveURL(new RegExp(`route=nym${hash}$`));
    }
    await turnOff(a);
    await direct(a, "#/replay");
    await a.goBack(); // loads the page again
    await direct(a, "#/limits");
    await a.goBack(); // changes only the address
    await direct(a, "#/app");
    await a.reload();
    await direct(a, "#/app");
    await expect(a.getByTestId("wallet-guest")).toBeVisible();
    await a.goBack();
    await a.reload();
    await direct(a, "#/");
    await a.goForward();
    await direct(a, "#/app");
    const b = await context.newPage();
    await b.goto("/#/app");
    await expect(b.getByTestId("wallet-guest")).toBeVisible();
    await direct(b);
  });

  test("a private tab stays private whatever another tab, a link or a reload does", async ({ page: a, context }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(240_000);
    // Nym's directory answers nobody until `cut` is called, then every request to it fails, so that tabs reload by themselves.
    let cut = () => {};
    const held = new Promise<void>((done) => (cut = done));
    await context.route(`https://${DIRECTORY}/**`, (route) => held.then(() => route.abort()).catch(() => {}));
    await a.goto("/#/app");
    await expect(strip(a)).toHaveCount(0);
    await a.getByTestId("network-choice").click();
    await a.getByTestId("network-on").click();
    await expect(strip(a)).toBeVisible();

    // B starts private because this browser remembers it. From here on B may never ask a node directly.
    const b = await context.newPage();
    const { hosts } = contacts(b, true);
    await b.goto("/#/app");
    await expect(strip(b)).toBeVisible();
    await turnOff(a);
    await expect(strip(a)).toHaveCount(0);
    await a.evaluate(() => { localStorage.setItem("float.route", "direct"); localStorage.clear(); });

    let loads = 0;
    b.on("load", () => loads++);
    cut();
    await expect(strip(b)).toHaveAttribute("data-phase", "failed", SLOW);
    expect(loads, "it reloaded by itself").toBeGreaterThanOrEqual(3);
    await b.reload();
    await expect(strip(b)).toBeVisible();
    await b.goto("/?route=direct#/app"); // a link that says otherwise
    await expect(strip(b)).toBeVisible();
    expect(new URL(b.url()).search).toBe("?route=nym");
    await b.goto("about:blank");
    await b.goto("/#/limits");
    await expect(strip(b)).toBeVisible();
    await b.goBack();
    await b.goBack();
    await expect(strip(b)).toBeVisible();
    // Opened from it in a new tab, which starts without a memory of its own.
    const c = await context.newPage();
    const fromC = contacts(c, true).hosts;
    await c.goto(b.url());
    await expect(strip(c)).toBeVisible();
    await expect(strip(b)).toHaveAttribute("data-phase", "failed", SLOW);
    expect([rpcs(hosts), rpcs(fromC)]).toEqual([[], []]);
    // The tab that chose to be direct is, and a link to `direct` changes nothing for a browser that remembers private.
    await a.reload();
    await expect(strip(a)).toHaveCount(0);
    await a.evaluate(() => localStorage.setItem("float.route", "nym"));
    const d = await context.newPage();
    const fromD = contacts(d, true).hosts;
    await d.goto("/?route=direct#/app");
    await expect(strip(d)).toBeVisible();
    expect(await d.evaluate(() => localStorage.getItem("float.route"))).toBe("nym");
    expect(rpcs(fromD)).toEqual([]);
  });

  test("two private tabs work at the same time, and a reload takes another gateway", async ({ page: a, context }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(900_000);
    const first = contacts(a, true);
    await a.goto("/?route=nym#/app");
    await expect(strip(a)).toHaveAttribute("data-phase", "ready", SLOW);
    const b = await context.newPage();
    const second = contacts(b, true);
    await b.goto("/?route=nym#/app");
    await expect(strip(b)).toHaveAttribute("data-phase", "ready", SLOW);
    // Both answer from now on, not only at the start.
    const chainId = (p: Page) => p.evaluate(async (rpc) => (await (await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' })).json()).result, RPC);
    for (let i = 0; i < 3; i++) {
      expect(await Promise.all([chainId(a), chainId(b)])).toEqual(["0x61", "0x61"]);
      await b.waitForTimeout(10_000);
    }
    await expect(strip(a)).toHaveAttribute("data-phase", "ready");
    await expect(strip(b)).toHaveAttribute("data-phase", "ready");
    // Gateways are drawn by chance, so the same one can come twice, but not every time.
    for (let i = 0; i < 4 && new Set(second.sockets).size < 2; i++) {
      await b.reload();
      await expect(strip(b)).toHaveAttribute("data-phase", "ready", SLOW);
    }
    console.log(`      gateways: tab A ${[...new Set(first.sockets)]}; tab B, over its loads, ${[...new Set(second.sockets)]}`);
    expect(new Set(second.sockets).size).toBeGreaterThan(1);
    expect(await chainId(a), "the first tab goes on").toBe("0x61");
    // What earlier loads left behind is gone; the clients of the two open tabs are not.
    const clients = async () => new Set((await b.evaluate(async () => (await indexedDB.databases()).map((d) => d.name ?? ""))).map((n) => /float-[\da-f-]{36}/.exec(n)?.[0]).filter(Boolean)).size;
    await expect.poll(clients).toBe(2);
    expect([rpcs(first.hosts), rpcs(second.hosts)]).toEqual([[], []]);
  });

  test("everything goes through the mixnet and a direct request is refused", async ({ page, baseURL }, info) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(600_000);
    await keepNativeFetch(page);
    await useTestKey(page, generatePrivateKey());
    await page.goto("/#/app");
    // Off by default: the chain is read directly, and the page about it says so.
    await expect(strip(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Disconnect" }).click();
    await page.getByTestId("network-choice").click();
    await expect(page.locator("main h1")).toHaveText("Private network is Off");
    for (const id of ["network-node", "network-zama"]) await expect(page.getByTestId(id)).toHaveText("directly");
    await expect(page.getByTestId("network-wallets")).toContainText("MetaMask sends through servers of its own");

    const { hosts, sockets } = contacts(page);
    await page.addInitScript(() => sessionStorage.removeItem("float.testKey"));
    await Promise.all([page.waitForEvent("load"), page.getByTestId("network-on").click()]);
    hosts.clear(); // what the page before the reload still asked for
    await expect(strip(page)).toHaveAttribute("data-phase", "ready", SLOW);
    await expect(strip(page)).toBeHidden();
    await expect(page.getByTestId("network-zama")).toHaveText("nothing asked yet");
    await expect.poll(async () => (await counts(page)).node, SLOW).toBeGreaterThan(0);
    await page.evaluate(() => void (location.hash = "#/app"));
    await expect(page.getByTestId("live-rate")).toContainText(/\d+\.\d{2}% a year/, SLOW);
    await expect(page.getByTestId("wallet-connect")).toBeDisabled();
    await expect(page.getByTestId("wallet-throwaway")).toBeEnabled();

    // A guest wallet opens its balance: that asks Zama's relayer. A signature, no transaction.
    await page.getByTestId("wallet-guest").click();
    await expect(page).toHaveURL(/#\/(pay|add)$/, SLOW);
    // Its foot has one line more than in direct mode, and a guest's round is still one screen.
    await page.evaluate(() => void (location.hash = "#/round"));
    await expect(page.getByTestId("foot-mixnet")).toBeVisible(SLOW);
    await expect(page.getByTestId("round-page").getByTestId("member-row").first()).toBeVisible(SLOW);
    await expect(async () => {
      for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `a guest's round at ${width}: px beyond one screen`).toBeLessThanOrEqual(1);
      }
    }).toPass({ timeout: 60_000 });
    expect(await cornerAfterScrolling(page)).toEqual([]);
    await page.evaluate(() => void (location.hash = "#/wallet"));
    await page.getByTestId("show-balance").click(SLOW);
    await expect(page.getByTestId("bal-total")).toBeVisible(SLOW);
    await expect(page.getByTestId("received-reading")).toHaveCount(0, SLOW);
    await expect(page.getByTestId("bal-updating")).toHaveCount(0, SLOW);

    // The page about it, as the film shows it: the counts are the page's flows, and one press asks the node once more.
    await openNetwork(page);
    await sameAsFlows(page);
    const before = await counts(page);
    expect(before.zama, "opening the balance asked Zama's server").toBeGreaterThan(0);
    await shot(page, "network-real-1");
    const blocks = () => flowsOf(page).then((all) => all.filter((f) => f.done && /eth_blockNumber/.test(f.what)).length);
    const blocksBefore = await blocks();
    await page.getByTestId("network-ask-again").click();
    await expect(page.getByTestId("network-asked")).toHaveText(/^The last block read is [\d,]+\.$/, SLOW);
    expect(await page.getByTestId("network-asked").innerText()).toBe(`The last block read is ${(await lastBlock(page)).toLocaleString("en-US")}.`);
    expect(await blocks()).toBeGreaterThan(blocksBefore);
    // Without a press the page's own reads go on.
    await expect.poll(async () => (await counts(page)).node, SLOW).toBeGreaterThan(before.node + 1);
    await sameAsFlows(page);
    await shot(page, "network-real-2");
    console.log(`      counts: ${JSON.stringify(before)}, later ${JSON.stringify(await counts(page))}; ${await page.locator(".network-now").innerText()}`);
    expect([...hosts.keys()].filter((h) => h !== new URL(baseURL!).host), "nothing went anywhere else").toEqual([DIRECTORY]);

    // "Who can open this?" on the home page's recorded payment: its read is counted with the others below.
    await page.evaluate(() => void (location.hash = "#/?tx=0x8eb8f0a4c40e3553d3b37db0f138d0b88e1ebbce32fd06e6d694100e4f0c58cf"));
    await page.getByTestId("who-can-open").click(SLOW);
    await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no", SLOW);
    await expect(page.getByTestId("explorer-card").getByRole("button", { name: "Close" }), "opened by its address").toHaveCount(0);
    await page.evaluate(() => void (location.hash = "#/"));

    // A commit given for the report is checked against the site's deployment, not believed.
    const commit = process.env.FLOAT_SITE_COMMIT ? await deployedCommit(baseURL!, process.env.FLOAT_SITE_COMMIT) : "not recorded";

    // 1. Flows: what the page counted, and what the browser really contacted.
    const served = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean).map((u) => new URL(u).pathname));
    const flows = await page.evaluate(() => (window as any).floatRouteState());
    const site = new URL(baseURL!).host;
    const byMixnet = new Set(flows.flows.filter((f: { via: string }) => f.via === "mixnet").map((f: { host: string }) => f.host));
    // The logs host is only the app's way out when the node refuses a block, so it need not be among them.
    for (const host of [new URL(RPC).host, new URL(RELAYER).host])
      expect([...byMixnet], `${host} is in the flows, by the mixnet`).toContain(host);
    expect([...hosts.keys()].filter((h) => h !== site)).toEqual([DIRECTORY]);
    // One gateway for each try: when a connection does not work the page reloads and draws another one.
    expect(new Set(sockets).size).toBeGreaterThan(0);
    expect(new Set(sockets).size, "one gateway for each try").toBeLessThanOrEqual(flows.attempt);

    // 2. The address an echo service sees, asked by this computer and through the page's tunnel.
    const echo = "https://api.ipify.org";
    const direct = (await (await fetch(echo)).text()).trim();
    const through = (await page.evaluate(async (u) => (await fetch(u)).text(), echo)).trim();
    expect(through).toMatch(/^[\da-f.:]+$/i);
    expect(through === direct, "the echo service sees another address").toBe(false);
    const nodes: { node_id: number; description: { host_information: { ip_address: string[]; hostname?: string }; declared_role: { exit_ipr: boolean } } }[] =
      (await (await fetch(`https://${DIRECTORY}/api/v1/nym-nodes/described?per_page=3000`)).json()).data;
    const exit = nodes.find((n) => n.description.declared_role.exit_ipr && n.description.host_information.ip_address.includes(through));
    expect(exit, `${through} is an exit in Nym's directory`).toBeTruthy();

    // 3. Ways around it: each has to end in an error.
    const tried: Record<string, string> = await page.evaluate(async ([rpc, relayer]) => {
      const w = window as any;
      const out: Record<string, string> = {};
      const attempt = async (name: string, f: () => unknown) => {
        try { await f(); out[name] = "WENT OUT"; } catch (e) { out[name] = (e as Error).name === "DirectConnectionRefused" ? "refused by the page" : "blocked by the browser"; }
      };
      const inWorker = (code: string) => new Promise((ok, no) => {
        const worker = new Worker(URL.createObjectURL(new Blob([code], { type: "text/javascript" })));
        worker.onmessage = ({ data }) => (data === "out" ? ok(data) : no(new Error(data)));
        worker.onerror = () => no(new Error("worker error"));
      });
      await attempt("the browser's own fetch, to the BSC node", () => w.nativeFetch(rpc, { method: "POST", body: "{}", mode: "no-cors" }));
      await attempt("the browser's own fetch, to Zama's relayer", () => w.nativeFetch(relayer));
      await attempt("fetch in a worker of its own", () => inWorker(`fetch(${JSON.stringify(relayer)}, { mode: "no-cors" }).then(() => postMessage("out"), () => postMessage("blocked"))`));
      await attempt("XMLHttpRequest", () => new XMLHttpRequest());
      await attempt("WebSocket", () => new WebSocket("wss://bsc-testnet-rpc.publicnode.com"));
      await attempt("sendBeacon", () => navigator.sendBeacon(rpc!, "x"));
      await attempt("a worker from a file", () => new Worker("coi-serviceworker.min.js"));
      await attempt("an image", () => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = () => no(new Error("no image")); i.src = "https://img.shields.io/badge/a-b-green"; }));
      return out;
    }, [RPC, RELAYER]);
    Object.assign(tried, await socketsAround(page));
    expect(Object.entries(tried).filter(([, result]) => result === "WENT OUT")).toEqual([]);
    expect([...hosts.keys()].filter((h) => h !== site && h !== DIRECTORY && !/shields/.test(h)), "attempts included").toEqual([]);

    // 4. Time, the same requests from this computer directly and through the tunnel. The first one of each is not counted.
    const rpc = (method: string, params: unknown[]) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const call = [{ to: "0x11bc7cac6fa5440e9791aadb717497e89af7c1e0", data: "0x8a19c8bc" }, "latest"]; // currentRound()
    const asked: [string, string, RequestInit | undefined][] = [
      ["Read of the pool (`eth_call`)", RPC, rpc("eth_call", call)],
      ["Fee price (`eth_gasPrice`)", RPC, rpc("eth_gasPrice", [])],
      ["Zama relayer, key list (`GET /v2/keyurl`)", RELAYER, undefined],
      ["Logs host (`eth_blockNumber`)", LOGS_RPC_97, rpc("eth_blockNumber", [])],
    ];
    const N = 7;
    const median = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]!;
    const time = async (url: string, init?: RequestInit) => {
      const ms: number[] = [];
      for (let i = 0; i <= N; i++) {
        const t = performance.now();
        const r = await fetch(url, init);
        await r.text();
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        if (i) ms.push(Math.round(performance.now() - t));
      }
      return ms;
    };
    const rows: string[] = [];
    for (const [name, url, init] of asked) {
      const mixed = await page.evaluate(async ([u, i, n]) => {
        const ms: number[] = [];
        for (let k = 0; k <= (n as number); k++) {
          const t = performance.now();
          const r = await fetch(u as string, i as RequestInit);
          await r.text();
          if (!r.ok) throw new Error(`${u}: ${r.status}`);
          if (k) ms.push(Math.round(performance.now() - t));
        }
        return ms;
      }, [url, init, N] as const);
      rows.push(`| ${name} | ${median(mixed)} ms | ${median(await time(url, init))} ms |`);
    }

    const byHost = new Map<string, { n: number; what: Set<string> }>();
    for (const f of flows.flows) {
      const key = `${f.host} | ${f.via === "mixnet" ? "mixnet" : f.via}`;
      const row = byHost.get(key) ?? { n: 0, what: new Set<string>() };
      row.n++;
      // Request numbers in the relayer's paths say nothing and would fill the table.
      f.what.split(" + ").forEach((w: string) => row.what.add(w.replace(/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/g, "{id}")));
      byHost.set(key, row);
    }
    const report = [
      `# Routing report, ${new Date().toISOString()}`, "",
      `- Site: ${baseURL}`,
      `- Commit the site was built from: ${commit}`,
      `- Served script: ${served.join(", ")}`,
      `- Measured by \`e2e/specs/private-network.spec.ts\`: Chromium without a window on one desktop computer, chain 97. Try ${info.retry + 1} of the test in this run.`,
      `- Tunnel up after ${(flows.setupMs / 1000).toFixed(1)} s, on try ${flows.attempt} of the page's own connection.`,
      "", "**Covered here:** the app page opened with private network mode on, a guest wallet chosen, its balance opened (a signature), and the access list of one recorded payment read. Read only, no transaction.",
      "**Not covered here:** join, take back, payment (encrypted upload and broadcast) and the opening of a round's net. No transaction was sent for this report. Join, take back and payment over the mixnet are in the runs of 27 December 2026 beside this file (`mixnet-20261227-*.json`), on earlier builds.",
      "", "## 1. Flows", "", "Counted by the page itself (its own `fetch` and Zama's worker). `site` is this site's own copy of a file.",
      `The logs host (${new URL(LOGS_RPC_97).host}) ${byMixnet.has(new URL(LOGS_RPC_97).host) ? "was asked by the app in this visit." : "was not asked by the app in this visit: it asks it only when the first node refuses a block. Section 4 times it with requests the test makes through the page."}`, "", "| Host | Way | Requests | What |", "|---|---|---:|---|", ...[...byHost].map(([k, v]) => `| ${k} | ${v.n} | ${[...v.what].join(", ")} |`),
      "", `Hosts the browser itself contacted after the reload into private mode: ${[...hosts].filter(([h]) => !/shields/.test(h)).map(([h, n]) => `${h} (${n})`).join(", ")}; WebSocket: ${[...new Set(sockets)].join(", ")}`,
      "", "## 2. Address seen by api.ipify.org", "", "| Way | Address |", "|---|---|", `| Direct | ${directRow(direct)} |`, `| Mixnet | ${through} |`, "", `PASS: they differ, and Nym's directory lists ${through} as exit node ${exit!.node_id}, ${exit!.description.host_information.hostname}.`,
      "", "## 3. Ways around it", "", "| Tried in the page | Result |", "|---|---|", ...Object.entries(tried).map(([k, v]) => `| ${k} | ${v} |`), "", "PASS: none went out.",
      "", `## 4. Time, median of ${N}, first request to each host left out`, "", "| Request | Mixnet | Direct |", "|---|---:|---:|", ...rows, "",
    ].join("\n");
    expect(report.includes(direct), "our own address stays out of the report").toBe(false);
    mkdirSync("../test-results", { recursive: true });
    writeFileSync("../test-results/routing-report.md", report);
    console.log(report);
  });
});
