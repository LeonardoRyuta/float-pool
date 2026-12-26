// pnpm wallets: create the fixed testnet wallets and write their addresses (never keys) to evidence/wallets.json.
// Also the small helpers shared with balance.ts and fund.ts.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPublicClient, fallback, http } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const WALLETS_FILE = join(ROOT, "evidence", "wallets.json");
/** The existing throwaway address people were asked to fund. The deployer key must produce it. */
export const DEPLOYER: `0x${string}` = "0xEc0164163B401837543d433bF28e6691aBfc7df1";

export type Wallet = {
  name: string; // key file name: FLOAT_KEYS_DIR/<name>.key
  label: string;
  address: `0x${string}`;
  team?: string;
  role: string;
  ours: true;
  persistent?: boolean;
};

const ROSTER: Omit<Wallet, "address" | "ours">[] = [
  { name: "deployer", label: "Deployer", role: "deploys contracts and funds the other wallets" },
  { name: "plain", label: "Plain Co.", role: "the public \"before\" payer" },
  { name: "plainben", label: "Plain Ben", role: "the public \"before\" payee" },
  { name: "ana", label: "Ana", team: "Team 1", role: "member" },
  { name: "ben", label: "Ben", team: "Team 1", role: "gets paid; holds gas only, never joins" },
  { name: "cy", label: "Cy", team: "Team 1", role: "member" },
  { name: "dee", label: "Dee", team: "Team 2", role: "member" },
  { name: "eli", label: "Eli", team: "Team 2", role: "member" },
  { name: "fay", label: "Fay", role: "the aged position", persistent: true },
  { name: "gus", label: "Gus", role: "fills Fay's rounds", persistent: true },
  { name: "hal", label: "Hal", role: "fills Fay's rounds", persistent: true },
  { name: "keeper", label: "Keeper", role: "closes, settles and claims rounds" },
  { name: "house1", label: "House 1", role: "house member (ours), seated by the keeper" },
  { name: "house2", label: "House 2", role: "house member (ours), seated by the keeper" },
];

/** A setting from the environment, or else from the git-ignored .env. */
export function setting(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const env = join(ROOT, ".env");
  if (!existsSync(env)) return "";
  const line = new RegExp(`^${name}=(.*)$`, "m").exec(readFileSync(env, "utf8"));
  return line ? line[1].trim().replace(/^["']|["']$/g, "") : "";
}

export function keysDir(): string {
  const dir = setting("FLOAT_KEYS_DIR");
  if (!dir) throw new Error("FLOAT_KEYS_DIR is not set (see .env.example)");
  const full = resolve(dir);
  if ((full + "/").replace(/\\/g, "/").toLowerCase().startsWith(ROOT.replace(/\\/g, "/").toLowerCase() + "/"))
    throw new Error("FLOAT_KEYS_DIR must be outside the repository");
  return full;
}

/** Reads a key. Errors never include the file's contents. */
export function loadAccount(name: string) {
  const file = join(keysDir(), `${name}.key`);
  const text = readFileSync(file, "utf8").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(text)) throw new Error(`${name}.key is not a 32-byte hex key`);
  return privateKeyToAccount(text as `0x${string}`);
}

export function readWallets(): Wallet[] {
  return JSON.parse(readFileSync(WALLETS_FILE, "utf8"));
}

export function rpcUrls(): string[] {
  const main = setting("FLOAT_RPC_URL") || "https://bsc-testnet-dataseed.bnbchain.org";
  const rest = setting("FLOAT_RPC_FALLBACKS") || "https://data-seed-prebsc-1-s1.bnbchain.org:8545,https://data-seed-prebsc-2-s1.bnbchain.org:8545";
  return [main, ...rest.split(",").map((s) => s.trim()).filter(Boolean)];
}

export function testnetTransport() {
  return fallback(rpcUrls().map((u) => http(u)));
}

/** A read client that refuses any chain but BSC testnet (97). */
export async function testnetClient() {
  const pc = createPublicClient({ chain: bscTestnet, transport: testnetTransport() });
  const chainId = await pc.getChainId();
  if (chainId !== 97) throw new Error(`the RPC is chain ${chainId}, not BSC testnet (97)`);
  return pc;
}

/**
 * Creates any missing key. Existing keys are never regenerated or overwritten.
 * The deployer is the existing throwaway key, copied from FLOAT_DEPLOYER_SOURCE on first run.
 */
function main() {
  const dir = keysDir();
  mkdirSync(dir, { recursive: true });
  let created = 0;
  const wallets: Wallet[] = ROSTER.map((w) => {
    const file = join(dir, `${w.name}.key`);
    if (!existsSync(file)) {
      let key: string;
      if (w.name === "deployer") {
        const source = setting("FLOAT_DEPLOYER_SOURCE");
        if (!source) throw new Error("no deployer.key: set FLOAT_DEPLOYER_SOURCE to the existing key file (it is copied, never regenerated)");
        key = readFileSync(source, "utf8").trim();
      } else key = generatePrivateKey();
      writeFileSync(file, key, { flag: "wx", mode: 0o600 });
      created++;
    }
    const { address } = loadAccount(w.name);
    if (w.name === "deployer" && address !== DEPLOYER) throw new Error(`deployer.key gives ${address}, expected ${DEPLOYER}`);
    const { name, label, team, role, persistent } = w;
    return { name, label, address, ...(team && { team }), role, ours: true, ...(persistent && { persistent }) };
  });
  mkdirSync(dirname(WALLETS_FILE), { recursive: true });
  writeFileSync(WALLETS_FILE, JSON.stringify(wallets, null, 2) + "\n");
  for (const w of wallets) console.log(`${w.name.padEnd(9)} ${w.address}${w.persistent ? "  persistent" : ""}`);
  console.log(`${wallets.length} wallets, ${created} new key files, addresses written to evidence/wallets.json`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
