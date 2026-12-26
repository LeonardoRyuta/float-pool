// pnpm --filter @float/core smoke: live checks on chain 97. Sends nothing and needs no key.
import { createPublicClient, createWalletClient, formatUnits, http, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { exchangeRate, findTx, LOGS_RPC_97, supplyAprPct } from "../src/index.js";
import { createNodeZama, rpcUrls } from "../src/node.js";

const VTOKEN = "0x93969F17d4c1C7B22000eA26D5C2766E0f616D90";
const rpc = rpcUrls()[0]!;
const pc = createPublicClient({ chain: bscTestnet, transport: http(rpc) }) as PublicClient;
const DAY = 86_400;

// 1. A block about 30 days old, with its transactions.
const head = await pc.getBlock();
const target = head.timestamp - BigInt(30 * DAY);
let number = head.number - 100_000n;
let block = await pc.getBlock({ blockNumber: number });
for (let i = 0; i < 8; i++) {
  const perBlock = Number(head.timestamp - block.timestamp) / Number(head.number - number);
  number -= BigInt(Math.round(Number(block.timestamp - target) / perBlock));
  block = await pc.getBlock({ blockNumber: number });
  if (Math.abs(Number(block.timestamp - target)) < 3600) break;
}
const age = (Number(head.timestamp - block.timestamp) / DAY).toFixed(1);
try {
  const full = await pc.getBlock({ blockNumber: number, includeTransactions: true });
  console.log(`block ${number}, ${age} days old: ${rpc} served it with ${full.transactions.length} transactions`);
  const sample = full.transactions.find((t) => t.to && t.input.length >= 10);
  if (sample) {
    const found = await findTx(pc, Number(number), { to: sample.to!, from: sample.from, selector: sample.input.slice(0, 10) as `0x${string}` });
    console.log(`findTx on it: ${found} (${found ? "found" : "NOT FOUND"})`);
  }
} catch (error) {
  console.log(`block ${number}, ${age} days old: NOT served by ${rpc}: ${(error as Error).message.split("\n")[0]}`);
  console.log(`fallback: one-block eth_getLogs on ${LOGS_RPC_97}`);
}
const logs = createPublicClient({ chain: bscTestnet, transport: http(LOGS_RPC_97) });
const one = await logs.getLogs({ fromBlock: number, toBlock: number });
console.log(`one-block eth_getLogs on ${LOGS_RPC_97} for the same block: ${one.length} logs`);

// 2. The live Venus vU rate.
console.log(`1 vU = ${formatUnits(await exchangeRate(pc, VTOKEN), 28)} U, supply ${(await supplyAprPct(pc, VTOKEN)).toFixed(2)}% a year`);

// 3. Node: encrypt 42 and read the network's health, with a key made in memory.
const account = privateKeyToAccount(generatePrivateKey());
const zama = await createNodeZama(createWalletClient({ account, chain: bscTestnet, transport: http(rpc) }));
const sealed = await zama.encrypt64(42n, VTOKEN, account.address);
console.log(`encrypted 42 in Node: handle ${sealed.handle}, proof ${(sealed.proof.length - 2) / 2} bytes, ${sealed.ms} ms`);
const health = await zama.health();
console.log(`health: ok=${health.ok}; ${health.detail}`);
zama.close();
process.exit(0);
