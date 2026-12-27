// Private network mode (docs/NYM.md). On the chain-97 build, read only: nothing here sends a transaction. It needs the real
// Nym mixnet, so it is slow, and it writes the routing report of the run to test-results/routing-report.md.
import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { LOGS_RPC_97 } from "@float/core";
import { generatePrivateKey } from "viem/accounts";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";

const RELAYER = "https://relayer.testnet.zama.org/v2/keyurl";
const DIRECTORY = "validator.nymtech.net";
const SLOW = { timeout: 180_000 };
const strip = (page: Page) => page.getByTestId("network-strip");

/** Every host the browser asks from now on, workers included, and every WebSocket. */
function contacts(page: Page) {
  const hosts = new Map<string, number>();
  const sockets: string[] = [];
  page.context().on("request", (r) => {
    const url = new URL(r.url());
    if (/^https?:$/.test(url.protocol)) hosts.set(url.host, (hosts.get(url.host) ?? 0) + 1);
  });
  page.on("websocket", (s) => sockets.push(new URL(s.url()).host));
  return { hosts, sockets };
}
/** Keeps the browser's own fetch where only this test can find it, as a careless library would. */
const keepNativeFetch = (page: Page) => page.addInitScript(() => ((window as any).nativeFetch = window.fetch.bind(window)));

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
    await page.getByTestId("network-direct").click();
    await expect(strip(page)).toHaveCount(0);
    await expect.poll(() => [...hosts.keys()].some((h) => isRpc(new URL(`https://${h}`)))).toBe(true);
  });

  test("everything goes through the mixnet and a direct request is refused", async ({ page, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(600_000);
    await keepNativeFetch(page);
    await useTestKey(page, generatePrivateKey());
    await page.goto("/#/app");
    // Off by default: the chain is read directly, and the wallet chooser says what this would change.
    await expect(strip(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Disconnect" }).click();
    await page.getByTestId("network-choice").locator("summary").click();
    await expect(page.getByTestId("network-wallets")).toContainText("MetaMask sends through servers of its own");

    const { hosts, sockets } = contacts(page);
    await page.addInitScript(() => sessionStorage.removeItem("float.testKey"));
    await Promise.all([page.waitForEvent("load"), page.getByTestId("network-on").click()]);
    hosts.clear(); // what the page before the reload still asked for
    await expect(strip(page)).toHaveAttribute("data-phase", "ready", SLOW);
    await expect(page.getByTestId("live-rate")).toContainText(/\d+\.\d{2}% a year/, SLOW);
    await expect(page.getByTestId("wallet-connect")).toBeDisabled();
    await expect(page.getByTestId("wallet-throwaway")).toBeEnabled();

    // 1. Flows: what the page counted, and what the browser really contacted.
    const flows = await page.evaluate(() => (window as any).floatRouteState());
    const site = new URL(baseURL!).host;
    expect([...hosts.keys()].sort()).toEqual([site, DIRECTORY].sort());
    expect(new Set(sockets).size, "one gateway").toBe(1);

    // 2. The address an echo service sees, asked by this computer and through the page's tunnel.
    const echo = "https://api.ipify.org";
    const direct = (await (await fetch(echo)).text()).trim();
    const through = (await page.evaluate(async (u) => (await fetch(u)).text(), echo)).trim();
    expect(through).toMatch(/^[\da-f.:]+$/i);
    expect(through === direct, "the echo service sees another address").toBe(false);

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
      f.what.split(" + ").forEach((w: string) => row.what.add(w));
      byHost.set(key, row);
    }
    const report = [
      `# Routing report, ${new Date().toISOString()}`, "", `Site: ${baseURL}. Tunnel up after ${(flows.setupMs / 1000).toFixed(1)} s. Read only, no transaction.`, "",
      "## 1. Flows", "", "| Host | Way | Requests | What |", "|---|---|---:|---|", ...[...byHost].map(([k, v]) => `| ${k} | ${v.n} | ${[...v.what].join(", ")} |`),
      "", `Hosts the browser itself contacted: ${[...hosts].filter(([h]) => !/shields/.test(h)).map(([h, n]) => `${h} (${n})`).join(", ")}; WebSocket: ${[...new Set(sockets)].join(", ")}`,
      "", "## 2. Address seen by api.ipify.org", "", "| Way | Address |", "|---|---|", "| Direct | 203.0.113.7 (ours, replaced) |", `| Mixnet | ${through} |`, "", "PASS: they differ.",
      "", "## 3. Ways around it", "", "| Tried in the page | Result |", "|---|---|", ...Object.entries(tried).map(([k, v]) => `| ${k} | ${v} |`), "", "PASS: none went out.",
      "", `## 4. Time, median of ${N}, first request to each host left out`, "", "| Request | Mixnet | Direct |", "|---|---:|---:|", ...rows, "",
    ].join("\n");
    mkdirSync("../test-results", { recursive: true });
    writeFileSync("../test-results/routing-report.md", report);
    console.log(report);
  });
});
