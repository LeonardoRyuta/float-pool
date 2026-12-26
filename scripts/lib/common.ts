// Shared by the scripts that work on the real chain. Three ways to run each of them:
//   (nothing)    BSC testnet, chain 97. Prints the expected gas first and refuses to send when the balance is short.
//   --dry-run    prints that same check and the plan, and sends nothing.
//   --local      the whole flow against `pnpm local` (mock chain 31337, no real encryption). Output goes to
//                out/local-mock/, never to evidence/.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { allDeployments, registerDeployments, validateRun, type Address, type Deployment, type DeploymentsFile, type EvidenceRun, type Hash, type ZamaClient } from "@float/core";
import { ROOT, rpcUrls, setting } from "@float/core/node";
import { formatEther, type Abi } from "viem";
import * as env from "../../keeper/env.js";
import { budget, type Plan } from "./gas.js";
import { assertChains } from "./guard.js";

export { env, ROOT };
export const LOCAL = env.LOCAL;
export const DRY = process.argv.includes("--dry-run");
/** The arguments that are the script's own. */
export const args = process.argv.slice(2).filter((a) => !["--", "--local", "--dry-run"].includes(a));

export const say = (message: string) => console.log(message);
export function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const LOCAL_OUT = join(ROOT, "out", "local-mock");
/** Where a file of the evidence folder goes: `evidence/` on chain 97, `out/local-mock/` for the mock chain. */
export const outPath = (...parts: string[]) => join(LOCAL ? LOCAL_OUT : join(ROOT, "evidence"), ...parts);
export const shown = (path: string) => relative(ROOT, path).replaceAll("\\", "/");
export function writeText(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  say(`written ${shown(path)}`);
}

// ---------------------------------------------------------------- deployments

export const DEPLOYMENTS_FILE = LOCAL ? join(LOCAL_OUT, "deployments-31337.json") : join(ROOT, "packages/core/deployments/97.json");

const readDeployments = (path: string): DeploymentsFile =>
  existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { chainId: env.CHAIN_ID, deployments: [] };

/** On the mock chain, contracts deployed by `deploy --local` are used ahead of those `pnpm local` made, while they exist. */
async function registerLocalDeployments(): Promise<void> {
  const base = readDeployments(join(ROOT, "packages/core/deployments/31337.json")).deployments;
  const mine: Deployment[] = [];
  for (const d of readDeployments(DEPLOYMENTS_FILE).deployments) if (await env.pc.getCode({ address: d.pool })) mine.push(d);
  registerDeployments({ chainId: 31337, deployments: [...base, ...mine] });
}

export function saveDeployment(d: Deployment): void {
  const live = new Set(allDeployments(env.CHAIN_ID).map((x) => x.pool));
  const kept = readDeployments(DEPLOYMENTS_FILE).deployments.filter((x) => !LOCAL || live.has(x.pool));
  // Nothing is deleted: an older deployment with this purpose stays readable as an archive.
  const list = kept.map((x) => (x.purpose === d.purpose && x.pool !== d.pool ? { ...x, purpose: "archive" as const } : x));
  const at = list.findIndex((x) => x.pool === d.pool);
  if (at >= 0) list[at] = d;
  else list.push(d);
  writeText(DEPLOYMENTS_FILE, JSON.stringify({ chainId: env.CHAIN_ID, deployments: list }, null, 2) + "\n");
  const others = LOCAL ? readDeployments(join(ROOT, "packages/core/deployments/31337.json")).deployments : [];
  registerDeployments({ chainId: env.CHAIN_ID, deployments: [...others, ...list] });
}

export const findDeployment = (purpose: Deployment["purpose"]): Deployment | null =>
  allDeployments(env.CHAIN_ID).filter((d) => d.purpose === purpose).sort((a, b) => b.generation - a.generation)[0] ?? null;

// ---------------------------------------------------------------- start: which chain, then what it costs

/** Call first in every script. Refuses mainnet and any chain but the expected one, on every configured RPC. */
export async function start(what: string): Promise<void> {
  process.on("uncaughtException", (error) => fail(reason(error)));
  const local = setting("FLOAT_LOCAL_RPC") || rpcUrls(31337)[0]!;
  await assertChains(LOCAL ? [local] : rpcUrls(97), env.CHAIN_ID);
  if (LOCAL) await registerLocalDeployments();
  say(`${what}: ${LOCAL ? "LOCAL MOCK chain 31337 (no real encryption, not evidence)" : "BSC testnet, chain 97"}${DRY ? ", dry run: nothing is sent" : ""}`);
}

const bnb = (wei: bigint) => Number(formatEther(wei)).toFixed(6);

/** Prints the expected gas per wallet. Sends the top-ups, or stops here: short of test BNB, or a dry run. */
export async function preflight(plan: Plan): Promise<void> {
  const names = [...new Set(["deployer", ...Object.keys(plan)])];
  const balances = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await env.pc.getBalance({ address: env.who(n).address })] as const)));
  const gasPrice = await env.pc.getGasPrice();
  const b = budget({ deployer: [], ...plan }, balances, gasPrice, env.FUND);
  say(`gas price ${Number(gasPrice) / 1e9} gwei. Expected spend, in test BNB:`);
  for (const n of b.needs)
    say(`  ${n.name.padEnd(12)} spends ${bnb(n.expected)}  has ${bnb(n.have)}${n.topUp ? `  top up ${bnb(n.topUp)}` : ""}`);
  say(`  total gas ${bnb(b.expected)}; top-ups ${bnb(b.topUps)} (these stay in our wallets); the deployer needs ${bnb(b.deployerNeeds)} and has ${bnb(b.deployerHas)}`);
  if (!b.ok) {
    const text = `not enough test BNB on the deployer (${env.who("deployer").address}): short of ${bnb(b.deployerNeeds - b.deployerHas)}`;
    if (DRY) return finish(`${text}. A real run would refuse here. Nothing sent.`);
    fail(`REFUSED: ${text}. Nothing sent.`);
  }
  if (DRY) return finish("the balance check passes. Dry run: nothing sent.");
  for (const n of b.needs.filter((x) => x.topUp > 0n)) {
    await env.sendBnb(env.who("deployer"), env.who(n.name).address, n.topUp);
    say(`  sent ${bnb(n.topUp)} to ${n.name}`);
  }
}

export function finish(message?: string): never {
  if (message) say(message);
  env.closeZama();
  process.exit(0);
}

/** An error in one or two lines; the SDK's own message often hides the cause. */
export function reason(error: unknown): string {
  const cause = (error as { cause?: unknown })?.cause;
  const own = error instanceof Error ? (error.stack ?? error.message).split("\n").filter((l, i) => i === 0 || /scripts[\\/]/.test(l)).slice(0, 4).join("\n") : String(error);
  return cause ? `${own}\n  because: ${cause instanceof Error ? cause.message.slice(0, 700) : String(cause)}` : own;
}

/**
 * A wallet's Zama client. On the mock chain a decryption permit starts at the wall clock and is refused while the last
 * block is older, so the chain's clock is brought up to date first.
 */
export async function zamaOf(name: string): Promise<ZamaClient> {
  const z = await env.who(name).zama();
  if (!LOCAL) return z;
  return {
    ...z,
    async userDecrypt(handle, contract) {
      const now = Math.floor(Date.now() / 1000) + 5;
      if (Number((await env.pc.getBlock()).timestamp) < now) await env.pc.request({ method: "evm_mine", params: [now] } as never).catch(() => {});
      return z.userDecrypt(handle, contract);
    },
  };
}

// ---------------------------------------------------------------- sending

export type Mined = { hash: Hash; blockNumber: bigint; gasUsed: bigint; ms: number };

/** The public RPC is many machines: wait until a few blocks sit on top before reading what a transaction changed. */
export async function confirmed<T extends { hash: Hash }>(sent: T): Promise<T> {
  if (!LOCAL) await env.pc.waitForTransactionReceipt({ hash: sent.hash, confirmations: 4 });
  return sent;
}

const isRevert = (error: unknown) => /revert|cannot |there (is|are) no |fewer than/i.test(error instanceof Error ? error.message : String(error));

/**
 * Runs something that sends at most one transaction from `wallet`, again if it failed before sending: a slow Zama
 * network for up to 30 minutes, a refusal three times (a lagging node). Never again once the wallet's nonce has moved.
 */
export async function carefully<T>(wallet: string, label: string, work: () => Promise<T>): Promise<T> {
  const address = env.who(wallet).address;
  const nonce = () => env.pc.getTransactionCount({ address, blockTag: "pending" });
  const before = await nonce();
  const started = Date.now();
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (error) {
      const sent = (await nonce()) !== before;
      if (sent || LOCAL || (isRevert(error) ? tries >= 3 : Date.now() - started > 30 * 60_000)) throw error;
      say(`  ${label}: ${env.short(error)} Trying again.`);
      await env.sleep(isRevert(error) ? 4_000 : 15_000);
    }
  }
}

/** A plain contract call: simulate, estimate, send, wait. `check` sees the simulated result (Venus returns error codes). */
export async function send(wallet: string, call: { address: Address; abi: Abi | readonly unknown[]; functionName: string; args?: readonly unknown[] }, check?: (result: unknown) => void): Promise<Mined> {
  const w = env.who(wallet);
  return carefully(wallet, call.functionName, async () => {
    const started = Date.now();
    const full = { ...call, account: w.account } as never;
    check?.((await env.pc.simulateContract(full)).result);
    const gas = ((await env.pc.estimateContractGas(full)) * 5n) / 4n;
    const hash = await w.wc.writeContract({ ...(full as object), chain: w.wc.chain, gas } as never);
    return mined(hash, started);
  });
}

export async function deployContract(wallet: string, abi: Abi, bytecode: Hash, ctorArgs: readonly unknown[]): Promise<Mined & { address: Address }> {
  const w = env.who(wallet);
  return carefully(wallet, "deploy", async () => {
    const started = Date.now();
    const hash = await w.wc.deployContract({ abi, bytecode, args: ctorArgs, account: w.account, chain: w.wc.chain } as never);
    const sent = await mined(hash, started);
    return { ...sent, address: (await env.pc.getTransactionReceipt({ hash })).contractAddress as Address };
  });
}

async function mined(hash: Hash, started: number): Promise<Mined> {
  const r = await env.pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`transaction ${hash} reverted`);
  return confirmed({ hash, blockNumber: r.blockNumber, gasUsed: r.gasUsed, ms: Date.now() - started });
}

// ---------------------------------------------------------------- run files

export const runsDir = () => outPath("runs");

/** The recorded runs of this chain, oldest first. Files that are not valid runs are left out. */
export function recordedRuns(dir = runsDir()): EvidenceRun[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as EvidenceRun)
    .filter((r) => problems(r).length === 0)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** A local run is the same file marked as simulated on chain 31337, which every reader of evidence refuses. */
export const problems = (run: EvidenceRun): string[] =>
  (run as { simulated: boolean }).simulated && Number(run.chainId) === 31337
    ? validateRun({ ...run, simulated: false, chainId: 97 })
    : validateRun(run);

/** `<name>-01`, or the next free number with --again. */
export function runName(name: string, again: boolean): string {
  for (let n = 1; ; n++) {
    const full = `${name}-${String(n).padStart(2, "0")}`;
    if (!existsSync(join(runsDir(), `${full}.json`)) || (LOCAL && n === 1)) return full;
    if (!again) fail(`${shown(join(runsDir(), `${full}.json`))} exists already. --again records another one beside it.`);
  }
}

export const git = (...a: string[]) => spawnSync("git", a, { cwd: ROOT, encoding: "utf8" }).stdout.trim();
