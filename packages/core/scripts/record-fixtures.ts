// Rewrites the test fixtures (needs `pnpm compile` first):
//   test/fixtures/settle-receipt.json  logs of a join, supply settlement, claim and payment of the real contracts under eth_simulateV1 on live
//                                      chain 97 state (Venus and Zama's executor are live; nothing is broadcast)
//   test/fixtures/block.json           a few transactions of one real chain 97 block, as the node served them
import { writeFileSync } from "node:fs";
import { createPublicClient, http } from "viem";
import { bscTestnet } from "viem/chains";
import { DOLLAR, PARAMS, Session, U, VU, ana, cy, dee, dollars, eli, pool, shares, stop } from "../../../sim/harness.js";

const out = (name: string, value: unknown) =>
  writeFileSync(new URL(`../test/fixtures/${name}.json`, import.meta.url), JSON.stringify(value, null, 2) + "\n");

const s = await Session.open([ana, cy, dee, eli]);
s.nextBlock(5);
const join = await s.join(ana, 120n * DOLLAR);
await s.join(cy, 90n * DOLLAR);
await s.join(dee, 200n * DOLLAR);
await s.join(eli, 140n * DOLLAR);
s.nextBlock(5);
const close = s.close();
await s.run();
const net = s.net(close);
s.nextBlock(5);
const settle = s.settle(net.id, net);
const claim = s.claim(net.id, ana);
for (const m of [cy, dee, eli]) s.claim(net.id, m);
await s.run();
s.nextBlock(5);
const pay = await s.pay(ana, cy, 80n * DOLLAR);
await s.run();
const logsOf = (c: { logs: { address: string; topics: string[]; data: string }[] }) =>
  c.logs.map((l, logIndex) => ({ address: l.address, topics: l.topics, data: l.data, logIndex }));
out("settle-receipt", {
  source: "eth_simulateV1 on BSC testnet (chain 97) state: a simulated settlement, not a real transaction",
  deployment: {
    generation: 0, purpose: "main", label: "simulated", pool, dollars, shares, underlying: U, vToken: VU,
    deployBlock: 0, deployedAt: new Date().toISOString(), ...PARAMS, verified: false,
  },
  people: { ana, cy },
  logs: logsOf(settle),
  blockNumber: String(settle.block),
  join: logsOf(join),
  claim: logsOf(claim),
  pay: logsOf(pay),
});
stop();

const pc = createPublicClient({ chain: bscTestnet, transport: http("https://bsc-testnet-dataseed.bnbchain.org") });
let block = await pc.getBlock({ includeTransactions: true });
const withData = () => block.transactions.filter((t) => t.to && t.input.length >= 10);
while (withData().length < 4) block = await pc.getBlock({ blockNumber: block.number - 1n, includeTransactions: true });
const picked = withData().slice(0, 4);
out("block", {
  source: "BSC testnet (chain 97), real block, four of its transactions with calldata",
  number: String(block.number),
  transactions: picked.map((t) => ({ hash: t.hash, from: t.from, to: t.to, input: t.input.slice(0, 74) })),
});
console.log(`settle logs ${settle.logs.length}, block ${block.number} with ${picked.length} transactions`);
process.exit(0);
