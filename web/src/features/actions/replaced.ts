// Did another transaction take the place of one that was sent? A wallet does that when its owner speeds one up or cancels it.
// viem looks for it in the blocks as they come, and passes over those that come while it is still asking about one before. Here
// the wallet's own count of transactions says that the place is taken, and then in which block: no block can be missed.
import { isAddressEqual, type Address, type Hash, type PublicClient, type Transaction, type TransactionReceipt } from "viem";

export type Replacement = { receipt: TransactionReceipt; /** The same call, for another fee. */ same: boolean };

const sameCall = (a: Transaction, b: Transaction) => a.to?.toLowerCase() === b.to?.toLowerCase() && a.value === b.value && a.input === b.input;

/**
 * Asks until it is found or `stopped`. It is never guessed: without having seen the transaction once, at the node or at the
 * `wallet` that sent it, its number is not known, and a place that is taken says nothing until the block shows by what.
 */
export async function replacementOf(pc: PublicClient, hash: Hash, me: Address, stopped: () => boolean, wallet?: { getTransaction(args: { hash: Hash }): Promise<Transaction> }): Promise<Replacement | undefined> {
  let sent: Transaction | undefined;
  let before: bigint | undefined; // the newest block in which the place was still free
  const see = async () => void (sent ??= await Promise.any([pc.getTransaction({ hash }), ...(wallet ? [wallet.getTransaction({ hash })] : [])]));
  // At once, beside the other: a start that is read late may lie behind the block that is looked for.
  const start = async () => {
    if (before !== undefined) return;
    const now = await pc.getBlockNumber({ cacheTime: 0 });
    before = now > 20n ? now - 20n : 0n;
  };
  while (!stopped()) {
    // A question that fails is asked again: nothing is passed over, as `before` stays where it is.
    try {
      await Promise.all([see(), start()]);
      const head = await pc.getBlockNumber({ cacheTime: 0 });
      const taken = async (blockNumber: bigint) => (await pc.getTransactionCount({ address: me, blockNumber })) > sent!.nonce;
      if (!(await taken(head))) before = head;
      else if (await pc.getTransactionReceipt({ hash }).catch(() => undefined)) return undefined; // by itself
      else {
        let [low, high] = [before!, head];
        while (high - low > 1n && !stopped()) {
          const middle = (low + high) / 2n;
          const then = await taken(middle).catch(() => undefined);
          if (then === undefined) break; // a node keeps the counts of about the last 128 blocks; the blocks themselves say it too
          if (then) high = middle;
          else before = low = middle;
        }
        for (let n = low + 1n; n <= high && !stopped(); n++) {
          const block = await pc.getBlock({ blockNumber: n, includeTransactions: true });
          const by = block.transactions.find((t) => isAddressEqual(t.from, me) && t.nonce === sent!.nonce);
          if (by?.hash === hash) return undefined; // its own receipt is on its way
          if (by) return { receipt: await pc.getTransactionReceipt({ hash: by.hash }), same: sameCall(by as Transaction, sent!) };
          if (n < high) before = n;
        }
      }
    } catch { /* the next round asks again */ }
    await new Promise((done) => setTimeout(done, pc.pollingInterval));
  }
  return undefined;
}
