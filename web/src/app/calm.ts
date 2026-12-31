// Private mode: a node that refuses is not asked over and over. viem asks each address again several times and the page's
// reads do the same on top of it: one refusal ("too many requests") became some sixty requests, by an exit of the mixnet that
// other people use too. Pure, so that it can be tested (scripts/test/calm.test.ts).
type Request = (args: { method: string; params?: unknown }, options?: object) => Promise<unknown>;

/** How long the page's reads rest after a refusal. */
export const REST_MS = 10_000;

/** The node answered, and the answer was no: too many requests, or not able to serve it now. */
export function isRefusal(error: unknown): boolean {
  for (let e = error as { status?: number; code?: number; cause?: unknown } | undefined; e; e = e.cause as typeof e)
    if (e.status === 429 || e.status === 503 || e.code === -32005) return true;
  return false;
}

/**
 * A read is given to the addresses once, not four times over, and after a refusal the reads rest. The question for the last
 * block is always asked: it is the member's own press, and its answer ends the rest. `acting`: something of the member's own
 * is on its way. That keeps all of viem's patience, and so does a transaction.
 */
export function calm(request: Request, acting: () => boolean, now = () => Date.now()): Request {
  let until = 0;
  let refusal: unknown;
  return async (args, options) => {
    if (acting() || args.method.startsWith("eth_send")) return request(args, options);
    const block = args.method === "eth_blockNumber";
    if (!block && now() < until) throw refusal;
    try {
      const answer = await request(args, { ...options, retryCount: 0 });
      if (block) until = 0;
      return answer;
    } catch (error) {
      if (isRefusal(error)) [until, refusal] = [now() + REST_MS, error];
      throw error;
    }
  };
}
