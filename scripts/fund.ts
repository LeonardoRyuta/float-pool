// pnpm fund <name...> [--amount 0.0015] [--dry-run]
// Tops the named wallets up to `amount` test BNB from the deployer. Running it twice sends nothing twice.
import { loadKey } from "@float/core/node";
import { createWalletClient, formatEther, parseEther } from "viem";
import { bscTestnet } from "viem/chains";
import { readWallets, testnetClient, testnetTransport } from "./wallets.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
let amount = "0.0015";
let dryRun = false;
const names: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--amount") amount = args[++i] ?? "";
  else if (args[i] === "--dry-run") dryRun = true;
  else if (args[i].startsWith("--")) fail(`unknown flag ${args[i]}`);
  else names.push(args[i]);
}
if (!names.length) fail("usage: pnpm fund <name...> [--amount 0.0015] [--dry-run]   e.g. pnpm fund fay gus hal");

const target = parseEther(amount);
if (target <= 0n || target > parseEther("0.05")) fail("--amount must be above 0 and at most 0.05 test BNB");

const wallets = readWallets();
const chosen = [...new Set(names)].map((n) => wallets.find((w) => w.name === n && n !== "deployer") ?? fail(`unknown wallet "${n}"`));

const pc = await testnetClient();
const plan = [];
for (const w of chosen) {
  const have = await pc.getBalance({ address: w.address });
  if (have >= target) console.log(`${w.name}: has ${formatEther(have)}, nothing to send`);
  else plan.push({ w, value: target - have });
}
if (!plan.length) process.exit(0);

const from = wallets.find((w) => w.name === "deployer") ?? fail("no deployer in evidence/wallets.json");
const balance = await pc.getBalance({ address: from.address });
const gasPrice = await pc.getGasPrice();
const need = plan.reduce((s, p) => s + p.value + 21000n * gasPrice, 0n);
for (const p of plan) console.log(`${p.w.name}: send ${formatEther(p.value)} to ${p.w.address}`);
console.log(`needs ${formatEther(need)} tBNB including gas; deployer has ${formatEther(balance)}`);
if (dryRun) process.exit(0);
if (balance < need) fail("the deployer does not have enough test BNB; nothing sent");

const account = loadKey("deployer");
if (account.address !== from.address) fail("deployer.key does not match evidence/wallets.json");
const wc = createWalletClient({ account, chain: bscTestnet, transport: testnetTransport() });
for (const p of plan) {
  const hash = await wc.sendTransaction({ to: p.w.address, value: p.value, gas: 21000n, gasPrice });
  const receipt = await pc.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") fail(`${p.w.name}: transaction ${hash} reverted`);
  console.log(`${p.w.name}: sent ${formatEther(p.value)} in block ${receipt.blockNumber}  https://testnet.bscscan.com/tx/${hash}`);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
