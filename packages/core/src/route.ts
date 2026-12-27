// How requests leave the page. Normally the browser sends them itself. In private network mode every request to another
// host goes through one function, the Nym mixnet's, and there is no second way: what cannot go through it fails.

export type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** `mixnet`: through Nym. `site`: a file of this site, from the host that served the page. `refused`: never left. */
export type Flow = {
  at: number;
  via: "mixnet" | "site" | "refused";
  host: string;
  /** JSON-RPC method names, or the path. Never a parameter: no address and no amount. */
  what: string;
  up: number;
  down?: number;
  ms?: number;
  error?: string;
};

export type MixnetOptions = {
  /** The mixnet's fetch, once its tunnel is up. Rejects when it cannot be. */
  mix: () => Promise<Fetch>;
  /** The browser's own fetch. Only ever called for `site`. */
  own: Fetch;
  /** The origin of the page. */
  site: string;
  /** Address on this site of a copy of a public file that is the same for everybody, if there is one. */
  copy?: (url: URL) => string | undefined;
  timeoutMs?: number;
  /** Called when a request starts and again when it ends, with the same object. */
  onFlow?: (flow: Flow) => void;
};

/** Reached for by code that would leave the page some other way than `fetch`. */
export class DirectConnectionRefused extends Error {
  constructor(what: string) {
    super(`Private network is on: ${what} would connect directly, so it was refused`);
    this.name = "DirectConnectionRefused";
  }
}

function whatIs(url: URL, body: unknown): string {
  if (typeof body === "string" && body.startsWith("{") || typeof body === "string" && body.startsWith("["))
    try {
      const calls = [JSON.parse(body)].flat() as { method?: unknown }[];
      const names = calls.map((c) => c.method).filter((m): m is string => typeof m === "string");
      if (names.length && names.length === calls.length) return [...new Set(names)].sort().join(" + ");
    } catch { /* not JSON: the path says it */ }
  return url.pathname;
}

const sizeOf = (body: unknown) => (typeof body === "string" ? body.length : body instanceof ArrayBuffer || ArrayBuffer.isView(body) ? body.byteLength : 0);

/** A `fetch` that sends every request to another host through the mixnet or fails. */
export function mixnetFetch({ mix, own, site, copy, timeoutMs = 60_000, onFlow = () => {} }: MixnetOptions): Fetch {
  const outside = inFewRequests(async (address, init) => {
    const url = new URL(String(address));
    const { method = "GET", body } = init ?? {};
    const flow: Flow = { at: Date.now(), via: "mixnet", host: url.host, what: whatIs(url, body), up: sizeOf(body) };
    const started = performance.now();
    onFlow(flow);
    try {
      const here = method === "GET" ? copy?.(url) : undefined;
      let answer = here ? await own(here) : undefined;
      if (answer?.ok) flow.via = "site";
      else {
        const send = await mix();
        answer = await send(url.href, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      }
      const bytes = await answer.arrayBuffer();
      flow.down = bytes.byteLength;
      return new Response([204, 205, 304].includes(answer.status) ? null : bytes, { status: answer.status, statusText: answer.statusText, headers: answer.headers });
    } catch (error) {
      flow.error = String((error as Error)?.message ?? error).slice(0, 200);
      throw error;
    } finally {
      flow.ms = Math.round(performance.now() - started);
      onFlow(flow);
    }
  });
  return async (input, init) => {
    const request = typeof input === "object" && "url" in input ? input : undefined;
    const url = new URL(request ? request.url : String(input), `${site}/`);
    const web = url.protocol === "http:" || url.protocol === "https:";
    // data: and blob: never touch the network.
    if (!web || url.origin === site) return own(input, init);
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const body = init?.body ?? (request && method !== "GET" && method !== "HEAD" ? await request.clone().text() : undefined);
    // Without the caller's own time limit: it is meant for a direct connection, and the first contact with a host takes longer here.
    return outside(url.href, { method, headers: Object.fromEntries(new Headers(init?.headers ?? request?.headers)), body, redirect: init?.redirect });
  };
}

type Call = { id?: unknown; method: string; params?: unknown };
type Waiting = { calls: Call[]; single: boolean; done: (r: Response) => void; failed: (e: unknown) => void };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

/**
 * Every request through the mixnet costs a second or more and many at once hold each other up, so reads to one JSON-RPC host
 * go in at most `lanes` requests at a time, large answers apart from small ones: what comes up meanwhile waits and leaves
 * together, equal questions once. A transaction never waits and is never merged with anything.
 */
export function inFewRequests(send: Fetch, { lanes = 2, most = 40, gatherMs = 40 } = {}): Fetch {
  type Host = { url: string; busy: number; queue: Waiting[]; init?: RequestInit; timer?: ReturnType<typeof setTimeout> };
  const hosts = new Map<string, Host>();

  async function leave({ url, init }: Host, items: Waiting[]) {
    const asked: string[] = [];
    const places = items.map((i) => i.calls.map((c) => {
      const question = JSON.stringify([c.method, c.params ?? []]);
      const known = asked.indexOf(question);
      return known >= 0 ? known : asked.push(question) - 1;
    }));
    const body = asked.map((q, id) => { const [method, params] = JSON.parse(q); return { jsonrpc: "2.0", id, method, params }; });
    try {
      const answer = await send(url, { ...init, body: JSON.stringify(body.length === 1 ? body[0] : body) });
      const text = await answer.text();
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { /* not JSON: everyone gets it as it is */ }
      const results = new Map((Array.isArray(parsed) ? parsed : [parsed]).map((r: { id?: unknown } | undefined) => [r?.id, r]));
      items.forEach((item, i) => {
        const own = item.calls.map((c, j) => ({ ...results.get(places[i]![j]!), id: c.id }));
        if (!answer.ok || places[i]!.some((p) => !results.get(p))) item.done(new Response(text, { status: answer.ok ? 502 : answer.status, headers: answer.headers }));
        else item.done(json(item.single ? own[0] : own));
      });
    } catch (error) {
      for (const item of items) item.failed(error);
    }
  }

  function next(host: Host) {
    host.timer = undefined;
    while (host.busy < lanes && host.queue.length) {
      const items = [host.queue.shift()!];
      for (let n = items[0]!.calls.length; host.queue.length && n + host.queue[0]!.calls.length <= most; n += items.at(-1)!.calls.length) items.push(host.queue.shift()!);
      host.busy++;
      void leave(host, items).finally(() => { host.busy--; next(host); });
    }
  }

  return (input, init) => {
    let calls: Call[] | undefined, single = false;
    if (typeof init?.body === "string" && /^[[{]/.test(init.body))
      try {
        const body = JSON.parse(init.body);
        single = !Array.isArray(body);
        calls = single ? [body] : body;
      } catch { /* not JSON */ }
    if (!calls?.length || !calls.every((c) => typeof c?.method === "string" && "id" in c && !c.method.startsWith("eth_send"))) return send(input, init);
    const url = String(input);
    // Blocks and receipts are a hundred times larger than the other answers, so they do not travel with them.
    const key = `${url} ${calls.some((c) => /^eth_get(Block|Transaction|Logs)/.test(c.method) && c.method !== "eth_getTransactionCount")}`;
    let host = hosts.get(key);
    if (!host) hosts.set(key, (host = { busy: 0, queue: [], url }));
    host.init = { ...init, signal: undefined };
    return new Promise((done, failed) => {
      host.queue.push({ calls, single, done, failed });
      host.timer ??= setTimeout(() => next(host), gatherMs);
    });
  };
}

type Scope = { fetch: unknown; navigator?: { sendBeacon?: unknown } } & Record<string, unknown>;

/**
 * Puts `fetch` in place of the scope's own and makes every other way out throw. For the page and for each worker that runs
 * our or a library's code. The page's Content-Security-Policy says the same to the browser; this says it to the code, with
 * a reason.
 */
export function closeOtherWaysOut(scope: object, fetch: Fetch, onRefused: (what: string) => void = () => {}): void {
  const s = scope as Scope;
  s.fetch = fetch;
  const refuse = (what: string) => {
    onRefused(what);
    throw new DirectConnectionRefused(what);
  };
  for (const name of ["XMLHttpRequest", "WebSocket", "EventSource", "WebTransport", "RTCPeerConnection", "SharedWorker"])
    if (name in s) s[name] = class { constructor() { refuse(name); } };
  // A worker started from a file is not under the page's Content-Security-Policy; one started from a blob is.
  const Own = s.Worker as (new (url: string | URL, options?: object) => object) | undefined;
  if (Own)
    s.Worker = class extends Own {
      constructor(url: string | URL, options?: object) {
        if (!String(url).startsWith("blob:")) refuse("a worker from a file");
        super(url, options);
      }
    };
  if (s.navigator && "sendBeacon" in s.navigator)
    Object.defineProperty(s.navigator, "sendBeacon", { configurable: true, value: () => refuse("sendBeacon") });
}
