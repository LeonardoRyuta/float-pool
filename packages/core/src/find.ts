// Transactions the caller did not send: a breadcrumb block number -> that block's transactions -> match.
import { createPublicClient, type PublicClient } from "viem";
import { bscTestnet } from "viem/chains";
import { plainHttp } from "./fresh.js";
import type { Address, Hash, Hex } from "./types.js";

/** The one public chain 97 host that serves eth_getLogs. The default RPC refuses it. */
export const LOGS_RPC_97 = "https://bsc-prebsc-dataseed.bnbchain.org";

export type TxMatch = {
  to: Address;
  from?: Address;
  /** First four bytes of the calldata. */
  selector?: Hex;
  /** Exact calldata. */
  data?: Hex;
  /** Byte strings that must all appear in the calldata, e.g. an address argument. */
  includes?: Hex[];
};

type Tx = { hash: Hash; to?: Address | null; from: Address; input: Hex };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function matches(tx: Tx, m: TxMatch): boolean {
  if (!tx.to || !same(tx.to, m.to)) return false;
  if (m.from && !same(tx.from, m.from)) return false;
  const input = tx.input.toLowerCase();
  if (m.selector && !input.startsWith(m.selector.toLowerCase())) return false;
  if (m.data && input !== m.data.toLowerCase()) return false;
  return (m.includes ?? []).every((part) => input.includes(part.slice(2).toLowerCase()));
}

/** The block's transactions; if the node will not serve them, those that left a log on `to` (one-block eth_getLogs). */
async function transactionsOf(pc: PublicClient, blockNumber: bigint, to: Address, logs?: PublicClient): Promise<Tx[]> {
  try {
    return (await pc.getBlock({ blockNumber, includeTransactions: true })).transactions as Tx[];
  } catch (error) {
    const client =
      logs ?? (pc.chain?.id === 97 ? (createPublicClient({ chain: bscTestnet, transport: plainHttp(LOGS_RPC_97) }) as PublicClient) : pc);
    const found = await client.getLogs({ address: to, fromBlock: blockNumber, toBlock: blockNumber }).catch(() => {
      throw error;
    });
    const hashes = [...new Set(found.map((l) => l.transactionHash!))];
    return Promise.all(hashes.map((hash) => client.getTransaction({ hash }) as Promise<Tx>));
  }
}

/** The hash of the successful transaction in `blockNumber` that matches, or null. With several, the last one. */
export async function findTx(
  pc: PublicClient,
  blockNumber: number,
  match: TxMatch,
  opts: { logsClient?: PublicClient } = {},
): Promise<Hash | null> {
  const txs = await transactionsOf(pc, BigInt(blockNumber), match.to, opts.logsClient);
  const found = txs.filter((tx) => matches(tx, match));
  if (found.length <= 1) return found[0]?.hash ?? null;
  for (const tx of found.reverse()) {
    const receipt = await pc.getTransactionReceipt({ hash: tx.hash });
    if (receipt.status === "success") return tx.hash;
  }
  return null;
}
