// /network, the private network, and what stands on every page while its connection does not.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";

/** Out of sight once the connection stands; `data-phase` can be read all the same. */
export const strip = (page: Page) => page.getByTestId("network-strip");

const go = (page: Page, hash: string) => page.evaluate((h) => void (location.hash = h), hash);
/** In the same tab, without loading the page again: that would take a new connection. */
export async function openNetwork(page: Page) {
  await go(page, "#/network");
  await expect(page.locator(".network-now")).toBeVisible();
}

/** Turning it off asks first. The button is in the strip, and on the details page once the connection stands. */
export async function turnOff(page: Page) {
  if (!(await strip(page).isVisible())) await go(page, "#/network/details");
  await page.getByTestId("network-off").click();
  await page.getByTestId("network-direct").click();
}

/** What the page says about each server, and the total. A line without a number counts as none. */
export async function counts(page: Page) {
  const number = async (id: string) => Number((await page.getByTestId(id).innerText()).replace(/,/g, "")) || 0;
  return { total: await number("network-total"), node: await number("network-node"), zama: await number("network-zama") };
}

export type StandIn = {
  /** `429` and `limit`: the node answers, and says no. `empty`: an answer at once, without asking anybody. */
  mood: "answer" | "hold" | "fail" | "429" | "limit" | "empty";
  /** Every request that the page gave to the mixnet's client, without the connection check. */
  given: { host: string; what: string; answered: boolean }[];
};
/** In place of Nym's client: it passes each request on by way of this test, or holds or refuses it. No mixnet. */
export async function standInForNym(page: Page, mood: StandIn["mood"] = "answer"): Promise<StandIn> {
  const state: StandIn = { mood, given: [] };
  await page.exposeFunction("askHost", async (url: string, method: string, headers: Record<string, string>, body?: string) => {
    const one = { host: new URL(url).host, what: body ? [JSON.parse(body)].flat().map((c: { method: string }) => c.method).join(" + ") : method, answered: false };
    state.given.push(one);
    while (state.mood === "hold") await new Promise((next) => setTimeout(next, 50));
    if (state.mood === "fail") throw new Error("the test refuses it");
    const made = (status: number, text: string) => {
      one.answered = true;
      return { status, type: "application/json", body: Buffer.from(text).toString("base64") };
    };
    if (state.mood === "429") return made(429, "too many requests");
    if (state.mood === "empty") return made(200, "{}");
    if (state.mood === "limit") {
      const [asked, no] = [JSON.parse(body!), ({ id }: { id: unknown }) => ({ jsonrpc: "2.0", id, error: { code: -32005, message: "limit exceeded" } })];
      return made(200, JSON.stringify(Array.isArray(asked) ? asked.map(no) : no(asked)));
    }
    const r = await fetch(url, { method, headers, body });
    const answer = { status: r.status, type: r.headers.get("content-type") ?? "", body: Buffer.from(await r.arrayBuffer()).toString("base64") };
    one.answered = true;
    return answer;
  });
  await page.route(/\/assets\/dist-[^/]+\.js$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `export const setupMixTunnel = async () => {};
        export const getTunnelState = async () => ({ state: window.stoodIn ?? "ready" });
        export const mixFetch = async (url, init) => {
          if (String(init?.body ?? "").endsWith("    ")) return new Response("{}"); // the connection check
          const q = new Request(url, init);
          const a = await window.askHost(q.url, q.method, Object.fromEntries(q.headers), q.method === "GET" ? undefined : await q.text());
          return new Response(Uint8Array.from(atob(a.body), (c) => c.charCodeAt(0)), { status: a.status, headers: { "content-type": a.type } });
        };`,
    }));
  return state;
}
