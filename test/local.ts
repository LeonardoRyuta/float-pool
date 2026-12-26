// `pnpm local`: a chain 31337 node on http://127.0.0.1:8545 with Zama's cleartext mock stack, the mock U and vU, the
// Float contracts, ten accounts holding 1,000 test U each, and packages/core/deployments/31337.json. Stays up until
// Ctrl+C. Nothing here is real encryption or a real market, and nothing from this chain is evidence.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import hre from "hardhat";
import { createPublicClient, createWalletClient, formatUnits, http, toHex, parseEther } from "viem";
import { hardhat } from "viem/chains";
import { testDollarAbi } from "../packages/core/src/abi/index.ts";
import { deployFloat, PARAMS, type Mocks } from "./lib/deploy.ts";

const PORT = Number(process.env.FLOAT_LOCAL_PORT || 8545); // another port for a second chain beside the first
const URL_ = `http://127.0.0.1:${PORT}`;
const FUND = 1000n * 10n ** 18n;

const transport = http(URL_);
const pc = createPublicClient({ chain: hardhat, transport, pollingInterval: 50 });
const answering = () => pc.getChainId().then(() => true, () => false);
if (await answering()) throw new Error(`something already answers on ${URL_}; stop it first`);

const mocks: Mocks = {
  MockDollar: (await hre.artifacts.readArtifact("MockDollar")) as unknown as Mocks["MockDollar"],
  MockVToken: (await hre.artifacts.readArtifact("MockVToken")) as unknown as Mocks["MockVToken"],
};

// Creating the server creates the chain, and the fhevm plugin deploys Zama's stack on it before it listens.
const server = await hre.network.createServer("node", "127.0.0.1", PORT);
await server.listen();
const rpc = (method: string, params: unknown[]) => pc.request({ method, params } as never);

const accounts = (await createWalletClient({ chain: hardhat, transport }).getAddresses()).slice(0, 10);
const wc = (i: number) => createWalletClient({ account: accounts[i]!, chain: hardhat, transport });
const d = await deployFloat(pc, wc(0), mocks);
// A second pool over the same market with a two-minute deadline, as `deploy:testnet --purpose rescue-demo` makes it.
const DEMO = { ...PARAMS, rescueDelay: 120 };
const demo = await deployFloat(pc, wc(0), mocks, DEMO, d);
for (let i = 0; i < accounts.length; i++) {
  const hash = await wc(i).writeContract({ address: d.underlying, abi: testDollarAbi, functionName: "faucet", args: [FUND] });
  await pc.waitForTransactionReceipt({ hash });
}
// The team's fixed wallets (public addresses) get gas too, so scripts and the keeper can run here with their own keys.
const fixed = JSON.parse(readFileSync(new URL("../evidence/wallets.json", import.meta.url), "utf8"));
for (const w of (Array.isArray(fixed) ? fixed : fixed.wallets) as { address: string }[])
  await rpc("hardhat_setBalance", [w.address, toHex(parseEther("10"))]);

// A block every second even when nobody sends anything. Decryption permits start at the wall clock and the mock ACL
// compares them with the latest block, so on an idle chain every user decryption would be refused.
await rpc("evm_setIntervalMining", [1000]);

// A chain that started slowly, on a busy machine, keeps its clock behind for good, and then those permits are all refused.
async function catchUp() {
  const behind = Math.floor(Date.now() / 1000) - Number((await pc.getBlock()).timestamp);
  if (behind <= 5) return;
  await rpc("evm_increaseTime", [behind]);
  await rpc("evm_mine", []);
  console.log(`The chain's clock was ${behind} s behind and has been set forward.`);
}
await catchUp();
setInterval(() => void catchUp().catch(() => {}), 10_000).unref();

const file = new URL("../packages/core/deployments/31337.json", import.meta.url);
mkdirSync(new URL("./", file), { recursive: true });
const deployedAt = new Date().toISOString();
const deployments = [
  { generation: 1, purpose: "main", label: "Local mock chain", ...d, deployedAt, ...PARAMS, verified: false },
  { generation: 2, purpose: "rescue-demo", label: "Local mock: Rescue demo pool (two-minute deadline)", ...demo, deployedAt, ...DEMO, verified: false },
];
writeFileSync(file, JSON.stringify({ chainId: 31337, deployments }, null, 2) + "\n");

console.log(`Local mock chain (31337) on ${URL_}`);
for (const key of ["pool", "dollars", "shares", "underlying", "vToken"] as const) console.log(`  ${key.padEnd(11)}${d[key]}`);
console.log(`  ${"demo pool".padEnd(11)}${demo.pool} (two-minute rescue deadline)`);
console.log(`Ten test accounts, ${formatUnits(FUND, 18)} mock U each:`);
for (const a of accounts) console.log(`  ${a}`);
console.log(`Written ${fileURLToPath(file).replaceAll("\\", "/").split("/").slice(-4).join("/")}. Ctrl+C to stop.`);
await server.afterClosed();
