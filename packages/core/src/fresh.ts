// The public testnet RPC is many nodes (and caches) behind one address. For some seconds after a transaction a read of
// "latest" can answer from before it: "Venus refused the redeem" for one that had worked, "your private dollars are 0"
// straight after making 1,000 private. Both were seen on chain 97. A node says "header not found" about a block it does
// not have, so for a while after each receipt every read names the newest block this page knows, and asks again until a
// node has it. What was read once is never read older afterwards.
import { http, type Transport } from "viem";

const WINDOW_MS = 60_000;
const PATIENCE_MS = 12_000;
const HEAD_AGE_MS = 1_000;
/** Which parameter names the block. */
const BLOCK_AT: Record<string, number> = { eth_call: 1, eth_estimateGas: 1, eth_getBalance: 1, eth_getTransactionCount: 1 };

type Request = (args: { method: string; params?: unknown }, options?: unknown) => Promise<unknown>;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const unknownBlock = (error: unknown): boolean => {
  for (let e = error as { message?: string; details?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e)
    if (/header not found|unknown block|block not found|header for hash not found/i.test(`${e.message} ${e.details}`)) return true;
  return false;
};

/** `now` and `wait` are for the test. */
export function freshRequest(ask: Request, now = () => Date.now(), wait: (ms: number) => Promise<unknown> = pause): Request {
  let head = 0n; // the newest block seen in any answer
  let headAt = 0;
  let sentAt = -Infinity; // when the last receipt came in
  const receipts = new Map<string, unknown>();
  const saw = (hex: unknown) => {
    if (typeof hex === "string" && BigInt(hex) > head) head = BigInt(hex);
  };
  const lookUpHead = async (options?: unknown) => {
    saw(await ask({ method: "eth_blockNumber" }, options));
    headAt = now();
    return head;
  };

  return async function request(args, options) {
    const { method } = args;
    const params = (args.params ?? []) as unknown[];
    if (method === "eth_blockNumber") return `0x${(await lookUpHead(options)).toString(16)}`;
    if (method === "eth_getTransactionReceipt") {
      const hash = String(params[0]).toLowerCase();
      const found = (await ask(args, options)) as { blockNumber?: string } | null;
      if (!found) return receipts.get(hash) ?? null; // seen before, so it exists
      if (!receipts.has(hash)) sentAt = now();
      saw(found.blockNumber);
      receipts.set(hash, found);
      return found;
    }

    const at = BLOCK_AT[method];
    const tag = at === undefined ? undefined : (params[at] ?? "latest");
    const recent = now() - sentAt < WINDOW_MS;
    if (at === undefined || !recent || (tag !== "latest" && tag !== "pending")) {
      if (method !== "eth_getBlockByNumber" || typeof params[0] !== "string" || !params[0].startsWith("0x")) return ask(args, options);
      // A block that exists, asked of a node that is not there yet.
      for (const until = now() + PATIENCE_MS; ; await wait(300)) {
        const block = await ask(args, options);
        if (block || BigInt(params[0]) > head || now() > until) return block;
      }
    }

    if (now() - headAt > HEAD_AGE_MS) await lookUpHead(options).catch(() => {});
    const pinned = [...params];
    for (const until = now() + PATIENCE_MS; ; await wait(300)) {
      pinned[at] = `0x${head.toString(16)}`;
      try {
        const answer = await ask({ method, params: pinned }, options);
        if (tag !== "pending" || method !== "eth_getTransactionCount") return answer;
        const waiting = await ask(args, options); // more may be on its way than has been mined
        return BigInt(waiting as string) > BigInt(answer as string) ? waiting : answer;
      } catch (error) {
        if (!unknownBlock(error) || now() > until) throw error;
      }
    }
  };
}

/** One memory for each address, shared by every client of the page or process. */
const shared = new Map<string, Request>();

/** viem's `http` for chain 97. The mock chain is a single node and needs plain `http`. */
export function freshHttp(url: string): Transport {
  return ((options: Parameters<Transport>[0]) => {
    const inner = http(url)(options);
    let request = shared.get(url);
    if (!request) shared.set(url, (request = freshRequest(inner.request as Request)));
    return { ...inner, request };
  }) as Transport;
}
