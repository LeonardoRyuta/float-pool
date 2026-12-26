// What the keeper and the staging scripts share: which chain, clients per key, our fixed wallets, and the guard that
// keeps persistent wallets out of every cleanup. Keys are read only through `loadKey`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { abis, actions, allDeployments, getDeployment, type Address, type ChainId, type Deployment, type Hex, type ZamaClient } from "@float/core";
import { createNodeZama, keysDir, loadKey, rpcUrls, ROOT, setting } from "@float/core/node";
import { createLocalZama } from "@float/core/local";
import { createPublicClient, createWalletClient, fallback, http, parseEther, type PublicClient, type WalletClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet, hardhat } from "viem/chains";

export const DOLLAR = 1_000_000n;

/** `VITE_FLOAT_CHAIN=local` (or `--local`) picks the mock chain; anything else is BSC testnet (97). Never mainnet. */
export const CHAIN_ID: ChainId = process.argv.includes("--local") || setting("VITE_FLOAT_CHAIN") === "local" ? 31337 : 97;
export const LOCAL = CHAIN_ID === 31337;
/** Another port for a second local chain (parallel work trees). */
const LOCAL_URL = setting("FLOAT_LOCAL_RPC") || rpcUrls(31337)[0]!;

/** Test BNB per wallet. The local mock chain prices gas higher than testnet does, and its coins are free. */
export const FUND = LOCAL ? parseEther("1") : parseEther("0.0015");

const chain = LOCAL ? hardhat : bscTestnet;
const transport = () => fallback((LOCAL ? [LOCAL_URL] : rpcUrls(97)).map((u) => http(u)));
export const pc = createPublicClient({ chain, transport: transport(), ...(LOCAL && { pollingInterval: 200 }) }) as PublicClient;

export function deployment(): Deployment {
  if (!allDeployments(CHAIN_ID).some((d) => d.purpose === "main"))
    throw new Error(`no "main" deployment on chain ${CHAIN_ID}: ${LOCAL ? "run `pnpm local` first" : "WP-10 has not deployed yet"}`);
  return getDeployment("main", CHAIN_ID);
}

export async function assertChain(): Promise<void> {
  const id = await pc.getChainId();
  if (id !== CHAIN_ID) throw new Error(`the RPC is chain ${id}, expected ${CHAIN_ID}`);
}

export type Who = {
  name: string;
  account: PrivateKeyAccount;
  address: Address;
  wc: WalletClient;
  zama(): Promise<ZamaClient>;
  act(): Promise<ReturnType<typeof actions>>;
};

const members = new Map<string, Who>();

/** The wallet behind FLOAT_KEYS_DIR/<name>.key. Its Zama client is made on first use. */
export const who = (name: string): Who => members.get(name) ?? remember(name, loadKey(name));

/** A wallet whose key is not in FLOAT_KEYS_DIR: a guest wallet, whose key is published. */
export const whoIs = (name: string, key: Hex): Who => members.get(name) ?? remember(name, privateKeyToAccount(key));

function remember(name: string, account: PrivateKeyAccount): Who {
  const wc = createWalletClient({ account, chain, transport: transport() });
  let zama: Promise<ZamaClient> | undefined;
  const client = () => (zama ??= LOCAL ? createLocalZama(wc, { rpcUrl: LOCAL_URL }) : createNodeZama(wc));
  const found: Who = {
    name,
    account,
    address: account.address,
    wc,
    zama: client,
    act: async () => actions({ pc, wc, zama: await client(), d: deployment() }),
  };
  members.set(name, found);
  return found;
}

export const hasKey = (name: string) => existsSync(join(keysDir(), `${name}.key`));

export function closeZama() {
  for (const m of members.values()) void m.zama().then((z) => z.close(), () => {});
}

export type FixedWallet = { name: string; label: string; address: Address; team?: string; role?: string; persistent?: boolean };
export const fixedWallets = () => JSON.parse(readFileSync(join(ROOT, "evidence", "wallets.json"), "utf8")) as FixedWallet[];

/**
 * Fay, Gus and Hal hold the aged position. Every helper that would take money out of the pool, cash out or sweep a
 * wallet calls this first.
 */
export function refusePersistent(address: Address, doing: string): void {
  const found = fixedWallets().find((w) => w.persistent && w.address.toLowerCase() === address.toLowerCase());
  if (found) throw new Error(`refused to ${doing}: ${found.label} is persistent and is never part of a cleanup, sweep or fresh cast`);
}

export const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const poolRead = <T>(functionName: string, args: readonly unknown[] = []) =>
  pc.readContract({ address: deployment().pool, abi: abis.pool, functionName, args } as never) as Promise<T>;
export const currentRound = async () => Number(await poolRead<bigint>("currentRound"));
/** Bit 0: a pending join, bit 1: a pending exit. Cleared by a take-back; kept after a claim. */
export const memberKinds = async (round: number, member: Address) =>
  (await poolRead<readonly [number, bigint, bigint]>("memberInfo", [BigInt(round), member]))[0];

const ZERO = /^0x0{64}$/;
export async function hasPending(round: number, member: Address): Promise<boolean> {
  const handles = await poolRead<readonly Hex[]>("pendingOf", [BigInt(round), member]);
  return !handles.every((h) => ZERO.test(h));
}

export const shareHandle = (address: Address) =>
  pc.readContract({ address: deployment().shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [address] }) as Promise<Hex>;

/** Plain BNB transfer. */
export async function sendBnb(from: Who, to: Address, value: bigint): Promise<void> {
  const hash = await from.wc.sendTransaction({ account: from.account, chain, to, value });
  const receipt = await pc.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`transfer ${hash} reverted`);
}

/** Top a wallet up to `target` from the deployer. */
export async function fund(to: Address, target = FUND): Promise<void> {
  const have = await pc.getBalance({ address: to });
  if (have < target) await sendBnb(who("deployer"), to, target - have);
}

export function stateDir(): string {
  const dir = keysDir();
  mkdirSync(dir, { recursive: true });
  return dir;
}
export const readJson = <T>(path: string, fallbackValue: T): T =>
  existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallbackValue;
export const writeJson = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n");

export const short = (error: unknown) => (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 300);
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
