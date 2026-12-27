// tsx scripts/record-guest.ts <guest address> <from block> [--write]
// The run file of one visit with a guest wallet: everything the guest, the keeper and the house sent to our contracts
// from that block on, found again on the chain. Sends nothing. The house's amounts are not known here and are not in it.
import { abis, formatDollars, readRound, validateRun, type EvidenceCheck, type EvidenceRun, type EvidenceStep, type EvidenceWallet, type Hash, type RoundView } from "@float/core";
import { decodeFunctionData, erc20Abi, getAddress, isAddress, parseEventLogs, type Abi, type Address, type TransactionReceipt } from "viem";
import { guestWallets } from "../keeper/guestfile.js";
import { args, env, fail, finish, LOCAL, outPath, runName, say, start, writeText } from "./lib/common.js";

const [guest, fromBlock] = args.filter((a) => a !== "--write");
if (!guest || !isAddress(guest) || !(Number(fromBlock) > 0)) fail("usage: tsx scripts/record-guest.ts <guest address> <from block> [--write]");
await start("record-guest");
if (LOCAL) fail("only runs on chain 97 are evidence");
const d = env.deployment();
const me = guestWallets().find((g) => env.sameAddress(g.address, guest!)) ?? fail("not a published guest wallet");
const wallets: EvidenceWallet[] = [
  { label: me.label, address: getAddress(me.address), ours: true, role: "shared guest wallet, played by our browser test" },
  ...env.fixedWallets().filter((w) => ["keeper", "house1", "house2"].includes(w.name)).map(({ label, address, role }) => ({ label, address, ours: true as const, ...(role && { role }) })),
];
const labelOf = (a: string) => wallets.find((w) => env.sameAddress(w.address, a))?.label;

const every = [...abis.pool, ...abis.wrapper, ...abis.testDollar, ...erc20Abi] as Abi;
const NAMES: [Address, string, EvidenceStep["kind"]][] = [
  [d.dollars, "confidentialTransferAndCall", "join"], [d.shares, "confidentialTransferAndCall", "leave"], [d.shares, "confidentialTransfer", "pay"],
  [d.pool, "close", "close"], [d.pool, "settle", "settle"], [d.pool, "claim", "claim"], [d.dollars, "unwrap", "cashOutRequest"], [d.dollars, "finalizeUnwrap", "cashOutFinalize"],
];
type Found = Omit<EvidenceStep, "n"> & { said: readonly unknown[]; receipt: TransactionReceipt };
const found: Found[] = [];
const head = Number(await env.pc.getBlockNumber());
say(`reading blocks ${fromBlock} to ${head}`);
let next = Number(fromBlock);
await Promise.all(Array.from({ length: 10 }, async () => {
  while (next <= head) {
    const n = next++;
    for (let tries = 0; ; tries++)
      try {
        const block = await env.pc.getBlock({ blockNumber: BigInt(n), includeTransactions: true });
        for (const t of block.transactions) {
          const actor = labelOf(t.from);
          if (!actor || !t.to || ![d.pool, d.dollars, d.shares].some((a) => env.sameAddress(a, t.to!))) continue;
          const { functionName, args: said = [] } = decodeFunctionData({ abi: every, data: t.input });
          const kind = NAMES.find(([to, name]) => env.sameAddress(to, t.to!) && name === functionName)?.[2];
          if (!kind) continue;
          const receipt = await env.pc.getTransactionReceipt({ hash: t.hash });
          if (receipt.status !== "success") continue;
          found.push({ kind, actor, tx: t.hash as Hash, block: n, gasUsed: String(receipt.gasUsed), at: new Date(Number(block.timestamp) * 1000).toISOString(), expectStatus: "success", public: {}, hidden: [], said, receipt });
        }
        break;
      } catch (error) {
        if (tries === 8) throw error;
        await env.sleep(1_000);
      }
  }
}));
found.sort((a, b) => a.block! - b.block! || a.receipt.transactionIndex - b.receipt.transactionIndex);

// The rounds the guest was in: where its joins and leaves landed, from the pool's own member lists.
const last = await env.currentRound();
const views: RoundView[] = [];
for (let id = last; id > 0 && id > last - 8; id--) {
  const v = await readRound(env.pc, d, id);
  if (v.closedBlock && v.closedBlock < Number(fromBlock)) break;
  if (v.state === "settled" && v.members.some((m) => env.sameAddress(m, me.address))) views.unshift(v);
}
if (!views.length) fail("no settled round with this guest since that block");
/** The round a transaction before a close went into. */
const openAt = (block: number) => views.find((v) => block <= v.closedBlock! && (v.id === views[0]!.id || block > views[0]!.closedBlock!));

const steps: EvidenceStep[] = [];
for (const { said, receipt, ...s } of found) {
  const inRounds = (id: number) => views.some((v) => v.id === id);
  if (s.kind === "join" || s.kind === "leave") {
    const v = openAt(s.block!);
    if (!v || !v.members.some((m) => labelOf(m) === s.actor)) continue;
    Object.assign(s, { round: v.id, hidden: [s.kind === "join" ? "amount joined" : "amount leaving"], ...(s.actor === me.label && s.kind === "join" && { disclosedByUs: { joinDollarUnits: String(100n * env.DOLLAR) } }) });
  } else if (s.kind === "close") {
    const v = views.find((x) => x.closedBlock === s.block);
    if (!v) continue;
    Object.assign(s, { round: v.id, public: { members: String(v.members.length) } });
  } else if (s.kind === "settle") {
    if (!inRounds(Number(said[0]))) continue;
    const supply = BigInt(said[1] as bigint) > 0n;
    Object.assign(s, { round: Number(said[0]), public: supply ? { netSupplyDollarUnits: String(said[1]) } : { netRedeemShareUnits: String(said[2]) } });
  } else if (s.kind === "claim") {
    if (!inRounds(Number(said[0]))) continue;
    Object.assign(s, { round: Number(said[0]), public: { member: labelOf(said[1] as string) ?? String(said[1]) }, hidden: ["amount paid out"] });
  } else if (s.kind === "pay") {
    if (s.actor !== me.label && !env.sameAddress(said[0] as string, me.address)) continue;
    Object.assign(s, { public: { to: labelOf(said[0] as string) ?? "an address nobody has the key of" }, hidden: ["amount paid"], ...(s.actor === me.label && { disclosedByUs: { payDollarUnits: String(10n * env.DOLLAR) } }) });
  } else if (s.kind === "cashOutRequest") s.hidden = ["amount, until the next step"];
  else if (s.kind === "cashOutFinalize") {
    const out = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs })
      .filter((e) => env.sameAddress(e.address, d.underlying) && env.sameAddress(e.args.from, d.dollars) && env.sameAddress(e.args.to, me.address))
      .reduce((sum, e) => sum + e.args.value / 10n ** 12n, 0n);
    s.public = { cashOutDollarUnits: String(out) };
  }
  steps.push({ ...s, n: steps.length + 1 });
}

const checks: EvidenceCheck[] = [];
for (const v of views) {
  const of = (kind: EvidenceStep["kind"]) => steps.filter((s) => s.kind === kind && s.round === v.id);
  const paid = new Set(of("claim").map((s) => s.public.member)).size;
  const [closer, settler] = [of("close")[0]?.actor, of("settle")[0]?.actor];
  const seconds = Date.parse(of("settle")[0]!.at) - Date.parse([...steps].reverse().find((s) => s.round === v.id && s.actor === me.label && (s.kind === "join" || s.kind === "leave"))!.at);
  checks.push(
    { name: `round ${v.id}: closed and settled`, pass: !!closer && !!settler, detail: `closed by ${closer}, settled by ${settler}, ${seconds / 1000} s after the visitor's own transaction` },
    { name: `round ${v.id}: every member was paid out`, pass: paid === v.members.length, detail: `${paid} of ${v.members.length}` },
  );
}
const cashed = steps.find((s) => s.kind === "cashOutFinalize")?.public.cashOutDollarUnits;
checks.push({ name: "25.00 public dollars arrived", pass: cashed === String(25n * env.DOLLAR), detail: `${formatDollars(BigInt(cashed ?? 0))} U` });

const run: EvidenceRun = {
  schema: "float.evidence/1", name: runName("guest", true), title: "A visitor alone with a guest wallet, on the live site with the hosted keeper", chainId: 97, simulated: false,
  startedAt: steps[0]!.at, finishedAt: steps.at(-1)!.at, deployment: d, wallets, steps,
  rounds: views.map((v) => {
    const supply = v.netSupply! > 0n;
    const settle = steps.find((s) => s.kind === "settle" && s.round === v.id)!;
    const venus = supply ? v.netSupply! * 10n ** 12n : parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: found.find((f) => f.tx === settle.tx)!.receipt.logs })
      .filter((e) => env.sameAddress(e.address, d.underlying) && env.sameAddress(e.args.from, d.vToken)).reduce((sum, e) => sum + e.args.value, 0n);
    return { id: v.id, members: v.members, direction: supply ? "supply" as const : "redeem" as const, net: String(supply ? v.netSupply : v.netRedeem), unit: supply ? "dollar" as const : "share" as const, settleTx: settle.tx!, venusAmountRaw: String(venus) };
  }) as EvidenceRun["rounds"],
  checks,
  notes: "Written from the chain after a browser test on the live site. The visitor was that test, with nobody else acting; the keeper and the house ran in GitHub Actions. Decryptions leave no transaction, so they are not listed. What the house wallets joined and left with is not disclosed here.",
};
for (const s of steps) say(`  ${s.n}. ${s.at} ${s.kind} ${s.actor}${s.round ? ` round ${s.round}` : ""} ${s.tx}`);
for (const c of checks) say(`  ${c.pass ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);
const bad = validateRun(run);
if (bad.length) fail(`${run.name} not written: ${bad.join("; ")}`);
if (args.includes("--write")) writeText(outPath("runs", `${run.name}.json`), JSON.stringify(run, null, 2) + "\n");
finish(args.includes("--write") ? "Next: pnpm verify:run on it, with --observer" : "nothing written: add --write");
