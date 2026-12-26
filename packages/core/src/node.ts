// Node only: keys, clients and the Zama node relayer.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, createWalletClient, fallback, http, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { DEFAULT_RPC_97, LOCAL_RPC, viemChain } from "./chains.js";
import { registerDeployments } from "./deployments.js";
import { LOGS_RPC_97 } from "./find.js";
import { freshHttp } from "./fresh.js";
import type { Address, ChainId } from "./types.js";
import { createLocalZama } from "./local.js";
import { zamaClient, type ZamaClient } from "./zama.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const localFile = join(ROOT, "packages/core/deployments/31337.json");
if (existsSync(localFile)) registerDeployments(JSON.parse(readFileSync(localFile, "utf8")));

/** A setting from the environment, or else from the git-ignored .env. */
export function setting(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const env = join(ROOT, ".env");
  if (!existsSync(env)) return "";
  const line = new RegExp(`^${name}=(.*)$`, "m").exec(readFileSync(env, "utf8"));
  return line ? line[1]!.trim().replace(/^["']|["']$/g, "") : "";
}

export function keysDir(): string {
  const dir = setting("FLOAT_KEYS_DIR");
  if (!dir) throw new Error("FLOAT_KEYS_DIR is not set (see .env.example)");
  const full = resolve(dir);
  const norm = (p: string) => (p + "/").replace(/\\/g, "/").toLowerCase();
  if (norm(full).startsWith(norm(ROOT))) throw new Error("FLOAT_KEYS_DIR must be outside the repository");
  return full;
}

/** Reads FLOAT_KEYS_DIR/<name>.key ("ana", "cast-1/ana"). Errors never include the file's contents. */
export function loadKey(name: string): PrivateKeyAccount {
  if (!/^[\w-]+(\/[\w-]+)*$/.test(name)) throw new Error(`"${name}" is not a key name`);
  const text = readFileSync(join(keysDir(), `${name}.key`), "utf8").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(text)) throw new Error(`${name}.key is not a 32-byte hex key`);
  return privateKeyToAccount(text as `0x${string}`);
}

export function rpcUrls(chainId: ChainId = 97): string[] {
  if (chainId === 31337) return [LOCAL_RPC];
  const main = setting("FLOAT_RPC_URL") || DEFAULT_RPC_97;
  const rest =
    setting("FLOAT_RPC_FALLBACKS") ||
    "https://data-seed-prebsc-1-s1.bnbchain.org:8545,https://data-seed-prebsc-2-s1.bnbchain.org:8545";
  return [main, ...rest.split(",").map((s) => s.trim()).filter(Boolean)];
}

const transport = (chainId: ChainId) => fallback(rpcUrls(chainId).map((u) => (chainId === 97 ? freshHttp(u) : http(u))));

export function nodeClients(name: string, chainId: ChainId = 97): { pc: PublicClient; wc: WalletClient; account: PrivateKeyAccount } {
  const account = loadKey(name);
  const chain = viemChain(chainId);
  const pc = createPublicClient({ chain, transport: transport(chainId) }) as PublicClient;
  const wc = createWalletClient({ account, chain, transport: transport(chainId) });
  return { pc, wc, account };
}

/** Chain 97 uses Zama's testnet relayer; a wallet on 31337 gets the cleartext mock. */
export async function createNodeZama(wc: WalletClient): Promise<ZamaClient> {
  if (wc.chain?.id === 31337) return createLocalZama(wc);
  const rpc = rpcUrls(97)[0]!;
  const pc = createPublicClient({ chain: bscTestnet, transport: transport(97) }) as PublicClient;
  const logs = createPublicClient({ chain: bscTestnet, transport: http(LOGS_RPC_97) }) as PublicClient;
  const sdk = new ZamaSDK(
    createConfig({ chains: [{ ...zamaBscTestnet, network: rpc }], publicClient: pc, walletClient: wc, relayers: { [bscTestnet.id]: node() } }),
  );
  return zamaClient(sdk, pc, wc, zamaBscTestnet.aclContractAddress as Address, logs);
}
