// The public testnet RPC is many nodes (and caches) behind one address. For some seconds after a transaction a read of
// "latest" can answer from before it: "Venus refused the redeem" for one that had worked, "your private dollars are 0"
// straight after making 1,000 private. Both were seen on chain 97. A node says "header not found" about a block it does
// not have, so every contract, balance and nonce read names the newest block this page has seen, and asks again until a
// node has it. That holds for other people's transactions too: the page has no receipt of the keeper's settlement, but it
// has seen the block. Such a read never answers from before an earlier one.
import { fallback, http, keccak256, MethodNotFoundRpcError, type Hex, type HttpTransportConfig, type Transport } from "viem";

const PATIENCE_MS = 12_000;
const HEAD_AGE_MS = 1_000;

/** The first request to a host takes up to twenty seconds there, and requests wait for each other (route.ts). */
const SLOW: HttpTransportConfig = { timeout: 120_000, retryCount: 1 };
let slow = false;
/** For private network mode (route.ts), before the first client is made. */
export const expectSlowNetwork = () => void (slow = true);
/** viem's `http`, patient when the network is slow. */
export const plainHttp = (url: string, config: HttpTransportConfig = {}) => http(url, slow ? { ...config, ...SLOW } : config);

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
  let looking: Promise<unknown> | undefined; // reads that start together share one look at the head
  const receipts = new Map<string, unknown>();
  const kept = new Map<string, unknown>(); // blocks and the chain's number do not change; kept only where asking again is slow
  const saw = (hex: unknown) => {
    if (typeof hex === "string" && BigInt(hex) > head) head = BigInt(hex);
  };
  const lookUpHead = async (options?: unknown) => {
    saw(await ask({ method: "eth_blockNumber" }, options));
    headAt = now();
    return head;
  };
  const refreshHead = (options?: unknown) =>
    (looking ??= lookUpHead(options).catch(() => {}).finally(() => (looking = undefined)));

  return async function request(args, options) {
    const { method } = args;
    const params = (args.params ?? []) as unknown[];
    // viem asks for this before it sends, and does without when there is no such method. No public node of chain 97 has it.
    if (method === "eth_fillTransaction") throw new MethodNotFoundRpcError(new Error("eth_fillTransaction is not available"), { method });
    if (method === "eth_blockNumber") return `0x${(await lookUpHead(options)).toString(16)}`;
    if (method === "eth_chainId" && slow) {
      if (!kept.has(method)) kept.set(method, await ask(args, options));
      return kept.get(method);
    }
    if (method === "eth_sendRawTransaction") {
      try {
        return await ask(args, options);
      } catch (error) {
        // The answer can get lost after a node took the transaction, and the next host then calls it "already known". The
        // hash follows from the bytes, so the chain can say whether it is there before anyone is told that sending failed.
        if (/insufficient funds|underpriced|intrinsic gas/i.test(`${(error as Error)?.message} ${(error as { details?: string })?.details}`)) throw error;
        const hash = keccak256(params[0] as Hex);
        for (let i = 0; i < 3; i++, await wait(1_500))
          if (await ask({ method: "eth_getTransactionByHash", params: [hash] }, options).catch(() => null)) return hash;
        throw error;
      }
    }
    if (method === "eth_getTransactionReceipt") {
      const hash = String(params[0]).toLowerCase();
      if (slow && receipts.has(hash)) return receipts.get(hash);
      const found = (await ask(args, options)) as { blockNumber?: string } | null;
      if (!found) return receipts.get(hash) ?? null; // seen before, so it exists
      saw(found.blockNumber);
      receipts.set(hash, found);
      return found;
    }

    const at = BLOCK_AT[method];
    const tag = at === undefined ? undefined : (params[at] ?? "latest");
    if (at === undefined || (tag !== "latest" && tag !== "pending")) {
      if (method !== "eth_getBlockByNumber" || typeof params[0] !== "string" || !params[0].startsWith("0x")) return ask(args, options);
      // A block that exists, asked of a node that is not there yet.
      const key = JSON.stringify(params);
      if (kept.has(key)) return kept.get(key);
      for (const until = now() + PATIENCE_MS; ; await wait(300)) {
        const block = await ask(args, options);
        if (block && slow) kept.set(key, block);
        if (block || BigInt(params[0]) > head || now() > until) return block;
      }
    }

    if (head === 0n || now() - headAt > (slow ? 20 : 1) * HEAD_AGE_MS) await refreshHead(options);
    if (head === 0n) return ask(args, options); // no node says where the chain is, so there is nothing to compare with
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

/** One memory for each list of addresses, shared by every client of the page or process. */
const shared = new Map<string, Request>();

/**
 * viem's `http` for chain 97, over one address or several in order of preference: the next one is asked when one fails.
 * All of them share one memory, so changing the host never goes back in time. The mock chain is a single node and needs
 * plain `http`.
 */
export function freshHttp(urls: string | readonly string[]): Transport {
  const list = [...new Set([urls].flat())];
  return ((options: Parameters<Transport>[0]) => {
    const inner = (list.length === 1 ? plainHttp(list[0]!) : fallback(list.map((url) => plainHttp(url, { timeout: 8_000 }))))(options);
    const key = list.join();
    let request = shared.get(key);
    if (!request) shared.set(key, (request = freshRequest(inner.request as Request)));
    return { ...inner, request };
  }) as Transport;
}
