// Private network mode: everything this page asks another host for goes through the Nym mixnet, or fails. Off by default.
// index.html decides it before any code runs, because the browser's own block (Content-Security-Policy) has to be there
// first; changing it reloads the page. Imported before the rest of the app, so it is in place before any request.
import { closeOtherWaysOut, expectSlowNetwork, mixnetFetch, WEB_RPCS_97, type Fetch, type Flow } from "@float/core";
import { focusManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import type { Phase } from "../components/waiting";
import workerUrl from "./encrypt.worker.ts?worker&url";
import copies from "./zama-keys.json";

export const PRIVATE = (window as { floatRoute?: string }).floatRoute === "nym";
/** The mock chain runs on this computer, where the mixnet cannot reach it. */
export const PRIVATE_POSSIBLE = import.meta.env.VITE_FLOAT_CHAIN !== "local";

const ROUTE = "float.route";
/**
 * The member's own press, and the only place where private mode ends. It counts for this tab and for tabs opened from now
 * on. A private tab that is already open keeps its own (index.html).
 */
export function chooseRoute(route: "nym" | "direct") {
  const url = new URL(location.href);
  sessionStorage.setItem(ROUTE, route);
  if (route === "nym") {
    localStorage.setItem(ROUTE, "nym");
    url.searchParams.set("route", "nym");
  } else {
    localStorage.removeItem(ROUTE);
    url.searchParams.delete("route");
  }
  if (url.href === location.href) location.reload();
  else location.replace(url);
}

export type RouteState = {
  phase: Phase;
  /** Which try this is, counted from the last connection that worked. */
  attempt: number;
  since: number;
  /** Milliseconds from the start of loading until the tunnel stood. */
  setupMs?: number;
  /** The error of the last try, as it was thrown. */
  problem?: string;
  flows: readonly Flow[];
};
const TRIED = "float.route.tried";
const ATTEMPTS = 4;
let state: RouteState = { phase: "loading", since: Date.now(), attempt: Number(sessionStorage.getItem(TRIED) ?? 0) + 1, flows: [] };
const listeners = new Set<() => void>();
const change = (next: Partial<RouteState>) => {
  state = { ...state, ...next };
  listeners.forEach((f) => f());
};
export const useRouteState = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => state);

/** While the member waits for something of their own, the page's regular reads stand back: they would queue in front of it. */
export const holdRegularReads = (hold: boolean) => PRIVATE && focusManager.setFocused(hold ? false : undefined);

const KEEP = 2_000;
let flows: Flow[] = [];
let lastAnswer = Date.now();
let unanswered = 0;
let largeLost = 0; // in a row, of requests larger than one network packet
let dead = false; // Nym's client says so: only a reload helps
let news: ReturnType<typeof setTimeout> | undefined;
function onFlow(flow: Flow) {
  if (state.phase === "failed") return; // no tunnel: every read fails at once, again and again
  if (flow.ms === undefined) flows.push(flow);
  else if (flow.via === "mixnet") {
    if (flow.error) unanswered++;
    else [lastAnswer, unanswered] = [Date.now(), 0];
    if (flow.up > 1_300) largeLost = flow.error ? largeLost + 1 : 0;
  }
  if (flows.length > KEEP) flows = flows.slice(-KEEP);
  news ??= setTimeout(() => {
    news = undefined;
    const silent = largeLost >= 2 || (unanswered >= 3 && Date.now() - lastAnswer > 60_000);
    change({ flows: [...flows], ...(state.phase === "ready" && silent && { phase: "silent" }), ...(state.phase === "silent" && !silent && !dead && { phase: "ready" }) });
  }, 250);
}

const PROBE = { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' };
/** The same question, padded with blanks to more than two network packets: some exits let only small requests through. */
const LARGE_PROBE = { ...PROBE, body: PROBE.body.padEnd(4_000) };
const PROBE_MS = 25_000;

/**
 * A new Nym client for every load of the page. With the package's fixed name two tabs would share one, and the gateway
 * closes the second connection of a client; a reload would also keep the gateway it had. A client leaves its keys in the
 * browser's IndexedDB, so those of pages that are gone are deleted: each page holds a lock with its client's name.
 */
async function newClient(): Promise<string> {
  const id = `float-${crypto.randomUUID()}`;
  try {
    void navigator.locks.request(id, () => new Promise(() => {}));
    const held = new Set((await navigator.locks.query()).held?.map((l) => l.name));
    for (const { name } of await indexedDB.databases()) {
      const client = name && /float-[\da-f]{8}-[\da-f-]{27}/.exec(name)?.[0];
      if (client && !held.has(client)) indexedDB.deleteDatabase(name);
    }
  } catch { /* a browser without these keeps the old ones */ }
  return id;
}

let tunnel: Promise<Fetch> | undefined;
/**
 * Loads Nym's client (6.5 MB compressed) and opens the tunnel, once: the client can do it only once in a page. It picks a
 * gateway and an exit by chance. Now and then the gateway is down, or the exit passes nothing on, or only small requests.
 * So the tunnel counts as ready when the chain's node has answered a large request through it. If that fails the page
 * reloads by itself for others, a few times. That is never a way back to a direct connection.
 */
function mix(): Promise<Fetch> {
  return (tunnel ??= (async () => {
    const started = performance.now();
    try {
      const { mixFetch, setupMixTunnel, getTunnelState } = await import("@nymproject/mix-fetch");
      change({ phase: "connecting" });
      await setupMixTunnel({ clientId: await newClient() });
      change({ phase: "checking", setupMs: Math.round(performance.now() - started) });
      await mixFetch(WEB_RPCS_97[0]!, { ...LARGE_PROBE, signal: AbortSignal.timeout(PROBE_MS) });
      sessionStorage.removeItem(TRIED);
      lastAnswer = Date.now();
      change({ phase: "ready" });
      setInterval(async () => {
        if (dead || (await getTunnelState()).state !== "failed") return;
        dead = true;
        change({ phase: "silent" });
      }, 5_000);
      return mixFetch as Fetch;
    } catch (error) {
      if (state.attempt < ATTEMPTS) {
        sessionStorage.setItem(TRIED, String(state.attempt));
        location.reload();
        return await new Promise<never>(() => {});
      }
      sessionStorage.removeItem(TRIED);
      change({ phase: "failed", problem: String((error as Error)?.message ?? error).slice(0, 160) });
      throw error;
    }
  })());
}

const own = window.fetch.bind(window);
/** Zama's public key files are the same for everybody: this site has a copy. One it does not have comes through the mixnet. */
const copy = (url: URL) => {
  const file = (copies as Record<string, string>)[url.pathname];
  return url.host === "zama-mpc-testnet-public-efd88e2b.s3.eu-west-1.amazonaws.com" && file ? `${import.meta.env.BASE_URL}zama/${file}` : undefined;
};
const routed = mixnetFetch({ mix, own, site: location.origin, copy, onFlow });

if (PRIVATE) {
  expectSlowNetwork();
  closeOtherWaysOut(window, routed, (what) => onFlow({ at: Date.now(), via: "refused", host: "", what, up: 0 }));
  void mix().catch(() => {});
  // An idle tunnel is dropped after about a minute (nymtech/nym#7558). The page's own reads stop in a hidden tab.
  setInterval(() => {
    if (state.phase === "ready" && Date.now() - lastAnswer > 20_000)
      void routed(WEB_RPCS_97[0]!, PROBE).catch(() => {});
  }, 10_000);
}

/**
 * Zama's encrypt worker, which sends the sealed amount to the relayer. A worker started from a file has no
 * Content-Security-Policy of the page; one started from a blob inherits it. Its requests come back here over a port.
 * The policy refuses a static `import` of our file there (Chromium checks it against `worker-src`) and allows `import()` (`script-src`).
 * The first message, with the port, can come before the file is loaded, so it is given to the file again. A file that does
 * not load has to be an error of the worker, or Zama's SDK waits for it.
 */
export function encryptWorker(): Worker {
  const file = JSON.stringify(new URL(workerUrl, location.href).href);
  const code = `addEventListener("message", ({ data }) => import(${file}).then(
    () => dispatchEvent(new MessageEvent("message", { data })),
    (error) => setTimeout(() => { throw error; })), { once: true });`;
  const start = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  const worker = new Worker(start, { type: "module", name: "zama-fhe-encrypt" });
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = async ({ data: { id, url, init } }) => {
    try {
      const r = await routed(url, init);
      const body = await r.arrayBuffer();
      port1.postMessage({ id, status: r.status, headers: Object.fromEntries(r.headers), body }, [body]);
    } catch (error) {
      port1.postMessage({ id, error: String((error as Error)?.message ?? error) });
    }
  };
  worker.postMessage(port2, [port2]);
  return worker;
}

/** For the routing report and the browser test: what went where. */
Object.assign(window, { floatRouteState: () => state });
