// tsx scripts/record-independent.ts <round> [--dry-run]
// The run file of a session with outside testers: evidence/runs/independent-01.json, found again on the chain from the
// pool's events and the members' test-dollar transfers. Sends nothing. It holds no amount of any member: we do not have
// them. It refuses a round with any house, guest, cast or other wallet of ours, or with fewer than three members.
// What it cannot see: whether a member is somebody we asked. Compare the addresses --dry-run prints with the list of
// wallets we sent test BNB to before you write the file.
import {
  abis, LOGS_RPC_97, plainHttp, readRound, validateRun,
  type Address, type EvidenceCheck, type EvidenceRun, type EvidenceStep, type EvidenceWallet, type Hash,
} from "@float/core";
import { keysDir } from "@float/core/node";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, decodeFunctionData, erc20Abi, getAddress, parseAbiItem, parseEventLogs, type Abi, type PublicClient } from "viem";
import { bscTestnet } from "viem/chains";
import { PUBLISHED, UNPUBLISHED } from "../keeper/guestfile.js";
import { args, DRY, env, fail, finish, LOCAL, outPath, recordedRuns, ROOT, runName, say, start, writeText } from "./lib/common.js";

const id = Number(args[0]);
if (args.length !== 1 || !Number.isInteger(id) || id < 1) fail("usage: tsx scripts/record-independent.ts <round> [--dry-run]");
await start("record-independent");
if (LOCAL) fail("only runs on chain 97 are evidence");
const d = env.deployment();

/** Every address we know to be ours, and what it is called: fixed, guest, staged and test wallets, and those in runs. */
function ourWallets(): Map<string, string> {
  const ours = new Map<string, string>();
  const add = (address: string, label: string) => ours.has(address.toLowerCase()) || ours.set(address.toLowerCase(), label);
  const json = (path: string) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
  for (const w of env.fixedWallets()) add(w.address, w.label);
  const keys = (() => { try { return keysDir(); } catch { return null; } })();
  for (const path of [PUBLISHED, ...(keys ? [UNPUBLISHED()] : [])])
    for (const [i, g] of ((json(path) ?? []) as { address: string; label?: string }[]).entries()) add(g.address, g.label ?? `Guest ${i + 1}`);
  const casts = [join(ROOT, "evidence", "casts.json"), ...(keys ? [join(keys, "stage.json"), join(keys, "stage-97.json")] : [])];
  for (const path of casts)
    for (const [address, info] of Object.entries((json(path)?.labels ?? {}) as Record<string, { label: string }>)) add(address, info.label);
  for (const run of recordedRuns()) for (const w of run.wallets) if (w.ours) add(w.address, w.label);
  return ours;
}

const view = await readRound(env.pc, d, id);
const ours = ourWallets();
const known = view.members.filter((m) => ours.has(m.toLowerCase()));
if (known.length) fail(`REFUSED: round ${id} has ${known.length} of our own wallets in it: ${known.map((m) => `${ours.get(m.toLowerCase())} (${m})`).join(", ")}. Nothing written.`);
if (view.members.length < 3) fail(`REFUSED: round ${id} has ${view.members.length} members, three are needed. Nothing written.`);
if (view.state !== "settled") fail(`REFUSED: round ${id} is ${view.state}, not settled. Nothing written.`);
say(`round ${id}: ${view.members.length} members, none of them a wallet we know as ours:\n  ${view.members.join("\n  ")}`);

// ---------------------------------------------------------------- the transactions, from the logs

const logs = createPublicClient({ chain: bscTestnet, transport: plainHttp(LOGS_RPC_97) }) as PublicClient;
const info = await Promise.all(view.members.map((m) => env.pc.readContract({ address: d.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), m] }) as Promise<readonly [number, bigint, bigint]>));
const claimed = info.filter(([, , block]) => block > 0n).length;
/** Far enough back for a session: a tester's faucet and wrap come before the join, which the pool remembers. */
const LOOKBACK = 20_000n;
/** The node refuses a longer range. */
const SPAN = 5_000n;
const first = info.reduce((low, [, acted]) => (acted < low ? acted : low), BigInt(view.closedBlock!)) - LOOKBACK;
const last = info.reduce((high, [, , block]) => (block > high ? block : high), BigInt(view.settledBlock!));
const transfer = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");
say(`reading logs of blocks ${first} to ${last}`);
const hashes = new Set<Hash>();
for (let from = first; from <= last; from += SPAN) {
  const range = { fromBlock: from, toBlock: from + SPAN - 1n < last ? from + SPAN - 1n : last };
  const [pool, got, sent] = await Promise.all([
    logs.getLogs({ address: d.pool, ...range }),
    logs.getLogs({ address: d.underlying, event: transfer, args: { to: view.members }, ...range }),
    logs.getLogs({ address: d.underlying, event: transfer, args: { from: view.members }, ...range }),
  ]);
  // Every event of the pool names its round first.
  for (const l of pool) if (l.topics[1] && BigInt(l.topics[1]) === BigInt(id)) hashes.add(l.transactionHash!);
  for (const l of [...got, ...sent]) hashes.add(l.transactionHash!);
}

const NAMES: [Address, string, EvidenceStep["kind"]][] = [
  [d.underlying, "faucet", "faucet"], [d.dollars, "wrap", "wrap"], [d.dollars, "confidentialTransferAndCall", "join"],
  [d.shares, "confidentialTransferAndCall", "leave"], [d.pool, "withdrawPending", "withdrawPending"], [d.pool, "close", "close"],
  [d.pool, "settle", "settle"], [d.pool, "claim", "claim"],
];
const every = [...abis.pool, ...abis.wrapper, ...abis.testDollar, ...erc20Abi] as Abi;
const sends = (await Promise.all([...hashes].map(async (hash) => {
  const [tx, receipt] = await Promise.all([env.pc.getTransaction({ hash }), env.pc.getTransactionReceipt({ hash })]);
  const found = NAMES.find(([to]) => tx.to && env.sameAddress(to, tx.to));
  if (!found || receipt.status !== "success") return null;
  const { functionName, args: said = [] } = decodeFunctionData({ abi: every, data: tx.input });
  const kind = NAMES.find(([to, name]) => env.sameAddress(to, tx.to!) && name === functionName)?.[2];
  return kind ? { hash, kind, said, receipt, from: getAddress(tx.from) } : null;
}))).filter((x) => x !== null).sort((a, b) => Number(a.receipt.blockNumber - b.receipt.blockNumber) || a.receipt.transactionIndex - b.receipt.transactionIndex);

// ---------------------------------------------------------------- the file

// No name, only a number: a member is somebody else's wallet. So is a sender we do not know.
const wallets = new Map<string, EvidenceWallet>(view.members.map((m, i) => [m.toLowerCase(), { label: `Member ${i + 1}`, address: getAddress(m), ours: false }]));
let others = 0;
const walletOf = (address: Address): EvidenceWallet => {
  const key = address.toLowerCase();
  const label = ours.get(key);
  if (!wallets.has(key)) wallets.set(key, { label: label ?? `Other wallet ${++others}`, address: getAddress(address), ours: label !== undefined });
  return wallets.get(key)!;
};

const times = new Map<bigint, string>();
for (const block of new Set(sends.map((s) => s.receipt.blockNumber)))
  times.set(block, new Date(Number((await env.pc.getBlock({ blockNumber: block })).timestamp) * 1000).toISOString());

const steps: EvidenceStep[] = sends.map(({ hash, kind, said, receipt, from }, i) => {
  const actor = walletOf(from).label;
  const step: EvidenceStep = {
    n: i + 1, kind, actor, tx: hash, block: Number(receipt.blockNumber), gasUsed: String(receipt.gasUsed),
    at: times.get(receipt.blockNumber)!, expectStatus: "success", public: {}, hidden: [],
  };
  const moved = (a: Address, b: Address) =>
    parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs })
      .filter((e) => env.sameAddress(e.address, d.underlying) && env.sameAddress(e.args.from, a) && env.sameAddress(e.args.to, b))
      .reduce((sum, e) => sum + e.args.value / 10n ** 12n, 0n);
  switch (kind) {
    case "faucet": return { ...step, public: { faucetDollarUnits: String((said[0] as bigint) / 10n ** 12n) } };
    case "wrap": return { ...step, public: { wrappedDollarUnits: String(moved(from, d.dollars)) } };
    case "join": return { ...step, round: id, hidden: ["amount joined"] };
    case "leave": return { ...step, round: id, hidden: ["amount leaving"] };
    case "withdrawPending": return { ...step, round: id };
    case "close": return { ...step, round: id, public: { members: String(view.members.length) } };
    case "settle": return { ...step, round: id, public: view.netRedeem! > 0n ? { netRedeemShareUnits: String(view.netRedeem) } : { netSupplyDollarUnits: String(view.netSupply) } };
    case "claim": return { ...step, round: id, public: { member: walletOf(said[1] as Address).label }, hidden: ["amount paid out"] };
    default: return step;
  }
});

const settle = steps.find((s) => s.kind === "settle") ?? fail("the logs do not show the settlement. Nothing written.");
if (!steps.some((s) => s.kind === "close")) fail("the logs do not show the close. Nothing written.");
for (const m of view.members)
  if (!steps.some((s) => (s.kind === "join" || s.kind === "leave") && s.actor === walletOf(m).label)) fail(`the logs do not show what ${m} sent. Nothing written.`);

const redeem = view.netRedeem! > 0n;
const paidByVenus = () => parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: sends.find((s) => s.hash === settle.tx)!.receipt.logs })
  .filter((e) => env.sameAddress(e.address, d.underlying) && env.sameAddress(e.args.from, d.vToken))
  .reduce((sum, e) => sum + e.args.value, 0n);
const direction = redeem ? "redeem" : view.netSupply! > 0n ? "supply" : "none";

const checks: EvidenceCheck[] = [
  { name: `round ${id}: closed and settled`, pass: true, detail: `closed by ${steps.find((s) => s.kind === "close")!.actor}, settled by ${settle.actor}` },
  { name: `round ${id}: every member was paid out`, pass: claimed === view.members.length, detail: `${claimed} of ${view.members.length}` },
];
const run: EvidenceRun = {
  schema: "float.evidence/1", name: runName("independent", false), title: "A round of people we asked", chainId: 97, simulated: false,
  startedAt: steps[0]!.at, finishedAt: steps.at(-1)!.at, deployment: d, wallets: [...wallets.values()], steps,
  rounds: [{
    id, members: view.members, direction, net: String(redeem ? view.netRedeem : view.netSupply), unit: redeem ? "share" : "dollar", settleTx: settle.tx!,
    ...(direction !== "none" && { venusAmountRaw: String(redeem ? paidByVenus() : view.netSupply! * 10n ** 12n) }),
  }],
  checks,
  notes: "Written from the chain after a session with people we asked. We sent them test BNB. We do not know their amounts, and none is in this file. Decryptions leave no transaction, so they are not listed.",
};
for (const s of run.steps) say(`  ${s.n}. ${s.at} ${s.kind} ${s.actor} ${s.tx}`);
for (const c of checks) say(`  ${c.pass ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);
const bad = [...validateRun(run), ...checks.filter((c) => !c.pass).map((c) => c.name)];
if (bad.length) fail(`${run.name} not written: ${bad.join("; ")}`);
if (DRY) finish("Dry run: nothing written.");
writeText(outPath("runs", `${run.name}.json`), JSON.stringify(run, null, 2) + "\n");
finish(`Next: pnpm verify:run evidence/runs/${run.name}.json --observer`);
