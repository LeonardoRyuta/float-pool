// tsx scripts/record-golden.ts [--write]
// Run files for the staged cast (FLOAT_KEYS_DIR/stage-97.json) after the golden path has been played in the browser:
// staged, netted and cash-out. Sends nothing. The browser keeps no log for us, so every transaction is found again on the
// chain: the blocks since the staging are read, and what the cast, the deployer and the keeper sent to our contracts is
// written down in order. What leaves no transaction (decryptions, reading a balance) is not in these files.
// The amounts are the ones we chose: the staging's, and the 200 in, 80 out and 80 paid of the script. A file is only
// written if they add up to the net on chain. Without --write it only prints what it found.
import {
  abis, castFromRuns, formatDollars, movedVersusSeen, readRound, validateRun,
  type Address, type EvidenceCheck, type EvidenceRun, type EvidenceStep, type EvidenceWallet, type Hash, type RoundView,
} from "@float/core";
import { decodeFunctionData, erc20Abi, getAddress, parseEventLogs, type Abi, type Hex } from "viem";
import { readStage } from "../keeper/stage.js";
import { args, env, fail, finish, LOCAL, outPath, runName, say, start, writeText } from "./lib/common.js";
import { near } from "./lib/run.js";

const U = env.DOLLAR;
const CENT5 = 50_000n;
const usd = formatDollars;
if (args.some((a) => a !== "--write")) fail("usage: tsx scripts/record-golden.ts [--write]");
await start("record-golden");
if (LOCAL) fail("only runs on chain 97 are evidence");

const stage = readStage() ?? fail("no staged cast");
const d = env.deployment();
if (!env.sameAddress(stage.pool, d.pool)) fail("the staged cast belongs to another pool");
const fixed = env.fixedWallets();
const wallets: EvidenceWallet[] = [
  ...Object.entries(stage.labels).map(([address, { label, team, role }]) => ({ label, address: address as Address, ours: true as const, ...(team && { team }), ...(role && { role }) })),
  ...fixed.filter((w) => w.name === "deployer" || w.name === "keeper").map(({ label, address, role }) => ({ label, address, ours: true as const, ...(role && { role }) })),
];
const labelOf = (a: string) => wallets.find((w) => env.sameAddress(w.address, a))?.label;

const [stagedKey] = Object.entries(stage.disclosed).find(([, r]) => Object.keys(r.joins).length === 4) ?? fail("the staged round is not in the stage file");
const stagedId = Number(stagedKey!.split(":")[1]);
const nettedId = stagedId + 1;
const [before, staged, netted] = await Promise.all([stagedId - 1, stagedId, nettedId].map((id) => readRound(env.pc, d, id))) as [RoundView, RoundView, RoundView];
if (staged.state !== "settled" || netted.state !== "settled") fail(`round ${nettedId} has not settled`);
if (netted.members.length !== 4 || !netted.members.every((m) => labelOf(m))) fail(`round ${nettedId} is not the cast's round of four`);

// ---------------------------------------------------------------- what our wallets sent since the staging

type Found = { hash: Hash; from: Address; to: Address; input: Hex; block: number; at: string };
async function scan(from: number, to: number): Promise<Found[]> {
  const ours = [d.pool, d.dollars, d.shares, d.underlying].map((a) => a.toLowerCase());
  const out: Found[] = [];
  let next = from;
  const worker = async () => {
    while (next <= to) {
      const n = next++;
      for (let tries = 0; ; tries++)
        try {
          const block = await env.pc.getBlock({ blockNumber: BigInt(n), includeTransactions: true });
          for (const t of block.transactions)
            if (t.to && ours.includes(t.to.toLowerCase()) && labelOf(t.from))
              out.push({ hash: t.hash, from: getAddress(t.from), to: getAddress(t.to), input: t.input, block: n, at: new Date(Number(block.timestamp) * 1000).toISOString() });
          break;
        } catch (error) {
          if (tries === 8) throw error;
          await env.sleep(1_000);
        }
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));
  return out.sort((a, b) => a.block - b.block || a.hash.localeCompare(b.hash));
}
const head = Number(await env.pc.getBlockNumber());
say(`reading blocks ${before.closedBlock} to ${head}`);
const all = await scan(before.closedBlock!, head);

// ---------------------------------------------------------------- one evidence step per transaction

const NAMES: [Address, string, EvidenceStep["kind"]][] = [
  [d.underlying, "faucet", "faucet"], [d.dollars, "wrap", "wrap"], [d.dollars, "confidentialTransferAndCall", "join"],
  [d.shares, "confidentialTransferAndCall", "leave"], [d.shares, "confidentialTransfer", "pay"], [d.pool, "close", "close"], [d.pool, "settle", "settle"],
  [d.pool, "claim", "claim"], [d.dollars, "unwrap", "cashOutRequest"], [d.dollars, "finalizeUnwrap", "cashOutFinalize"],
];
const every = [...abis.pool, ...abis.wrapper, ...abis.testDollar, ...erc20Abi] as Abi;
type Step = EvidenceStep & { from: Address };

async function read(t: Found): Promise<Step | null> {
  const { functionName, args: said = [] } = decodeFunctionData({ abi: every, data: t.input });
  const kind = NAMES.find(([to, name]) => env.sameAddress(to, t.to) && name === functionName)?.[2];
  if (!kind) return null; // approve, a take-back
  const receipt = await env.pc.getTransactionReceipt({ hash: t.hash });
  if (receipt.status !== "success") return null;
  const actor = labelOf(t.from)!;
  const round = t.block <= staged.closedBlock! ? stagedId : t.block <= netted.closedBlock! ? nettedId : nettedId + 1;
  const step: Step = { n: 0, kind, actor, tx: t.hash, block: t.block, gasUsed: String(receipt.gasUsed), at: t.at, expectStatus: "success", public: {}, hidden: [], from: t.from };
  const inPublic = (from: string, to: string) =>
    parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs: receipt.logs })
      .filter((e) => env.sameAddress(e.address, d.underlying) && env.sameAddress(e.args.from, from) && env.sameAddress(e.args.to, to))
      .reduce((sum, e) => sum + e.args.value / 10n ** 12n, 0n);
  switch (kind) {
    case "faucet":
      return { ...step, public: { faucetDollarUnits: String((said[0] as bigint) / 10n ** 12n) } };
    case "wrap":
      return { ...step, public: { wrappedDollarUnits: String(inPublic(t.from, d.dollars)) } };
    case "join": {
      const typed = round === nettedId && actor === "Ana" ? String(200n * U) : stage.disclosed[Object.keys(stage.disclosed).find((k) => k.endsWith(`:${round}`)) ?? ""]?.joins[t.from];
      if (!typed) fail(`no chosen amount for ${actor}'s join in round ${round}`);
      return { ...step, round, hidden: ["amount joined"], disclosedByUs: { joinDollarUnits: typed } };
    }
    case "leave":
      return { ...step, round, hidden: ["amount leaving"], ...(round === nettedId && actor === "Ben" && { disclosedByUs: { exitDollarUnits: String(80n * U) } }) };
    case "pay":
      return { ...step, public: { to: labelOf(said[0] as string) ?? "a wallet not of this cast" }, hidden: ["amount paid"], disclosedByUs: { payDollarUnits: String(80n * U) } };
    case "close": {
      const id = t.block === staged.closedBlock ? stagedId : t.block === netted.closedBlock ? nettedId : 0;
      return { ...step, round: id, public: { members: String((id === stagedId ? staged : netted).members.length) } };
    }
    case "settle": {
      const id = Number(said[0]);
      return { ...step, round: id, public: { netSupplyDollarUnits: String(said[1]) } };
    }
    case "claim":
      return { ...step, round: Number(said[0]), public: { member: labelOf(said[1] as string) ?? String(said[1]) }, hidden: ["amount paid out"] };
    case "cashOutRequest":
      return { ...step, hidden: ["amount, until the next step"] };
    case "cashOutFinalize":
      return { ...step, public: { cashOutDollarUnits: String(inPublic(d.dollars, t.from)) } };
    default:
      return step;
  }
}
const steps = (await Promise.all(all.map(read))).filter((s): s is Step => s !== null);
const roundOf = (id: number) => (s: Step) => s.round === id;

// ---------------------------------------------------------------- the three files

const NOTE = "Written from the chain after the browser test that sent these transactions. Decryptions leave no transaction, so they are not listed.";

function build(name: string, title: string, mine: Step[], view: RoundView | null, more: EvidenceCheck[]): EvidenceRun {
  if (!mine.length) fail(`${name}: nothing found`);
  const actors = new Set([...mine.map((s) => s.actor), ...(view?.members.map((m) => labelOf(m)!) ?? []), ...mine.flatMap((s) => (s.kind === "pay" ? [s.public.to!] : []))]);
  const settle = mine.find((s) => s.kind === "settle");
  const run: EvidenceRun = {
    schema: "float.evidence/1", name: runName(name, true), title, chainId: 97, simulated: false,
    startedAt: mine[0]!.at, finishedAt: mine.at(-1)!.at, deployment: d,
    wallets: wallets.filter((w) => actors.has(w.label)),
    steps: mine.map(({ from: _, ...s }, i) => ({ ...s, n: i + 1 })),
    rounds: view && settle ? [{
      id: view.id, members: view.members, direction: "supply", net: String(view.netSupply!), unit: "dollar", settleTx: settle.tx!,
      venusAmountRaw: String(view.netSupply! * 10n ** 12n),
      movedTotalDisclosed: String(mine.reduce((sum, s) => sum + BigInt(s.disclosedByUs?.joinDollarUnits ?? 0) + BigInt(s.disclosedByUs?.exitDollarUnits ?? 0), 0n)),
    }] : [],
    checks: more, notes: NOTE,
  };
  if (view) {
    const seen = movedVersusSeen(castFromRuns([run]), d, view);
    run.checks.push({ name: "our amounts add up to the public net", pass: !!seen?.matchesChain, detail: seen ? `${usd(seen.movedDollarUnits)} in and out, Venus saw ${usd(seen.seenDollarUnits)}` : "nothing disclosed" });
    const count = (kind: EvidenceStep["kind"]) => mine.filter((s) => s.kind === kind).length;
    run.checks.push({ name: "every member was paid out", pass: count("claim") === view.members.length && count("close") === 1 && count("settle") === 1, detail: `${count("claim")} of ${view.members.length}` });
  }
  return run;
}

const ben = wallets.find((w) => w.label === "Ben")!.address;
const madePrivate = (await env.pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicIn", args: [ben] })) as bigint;
const noWrap: EvidenceCheck = { name: "Ben made nothing private", pass: madePrivate === 0n, detail: `${usd(madePrivate / 10n ** 12n)} U` };
const is = (...kinds: EvidenceStep["kind"][]) => (s: Step) => kinds.includes(s.kind);

const cash = steps.filter(is("cashOutRequest", "cashOutFinalize")).filter((s) => s.actor === "Ben");
const runs = [
  build("staged", `Four people join, then a sealed payment (test cast ${stage.cast})`, steps.filter((s) => is("faucet", "wrap", "pay")(s) || roundOf(stagedId)(s)), staged, [
    { name: "Venus was supplied 550.00", pass: staged.netSupply === 550n * U, detail: `${usd(staged.netSupply!)} U` }, noWrap,
  ]),
  build("netted", `Four members, 300 in, 80 out: Venus sees one deposit of 220 (test cast ${stage.cast})`, steps.filter(roundOf(nettedId)), netted, [
    { name: "Venus was supplied 220.00 within 0.05", pass: near(netted.netSupply!, 220n * U, CENT5) && netted.netRedeem === 0n, detail: `${usd(netted.netSupply!)} U` }, noWrap,
  ]),
  ...(cash.length ? [build("cashout", `Ben cashes out 30 and keeps the rest private (test cast ${stage.cast})`, cash, null, [
    { name: "30.00 public dollars arrived", pass: cash.at(-1)!.public.cashOutDollarUnits === String(30n * U), detail: `${usd(BigInt(cash.at(-1)!.public.cashOutDollarUnits ?? 0))} U` }, noWrap,
  ])] : []),
];
for (const run of runs) {
  say(`\n${run.name}: ${run.title}`);
  for (const s of run.steps) say(`  ${s.n}. ${s.kind} ${s.actor}${s.round ? ` round ${s.round}` : ""} ${s.tx}`);
  for (const c of run.checks) say(`  ${c.pass ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);
  const bad = [...validateRun(run), ...run.checks.filter((c) => !c.pass).map((c) => c.name)];
  if (bad.length) fail(`${run.name} not written: ${bad.join("; ")}`);
}
if (args.includes("--write")) for (const run of runs) writeText(outPath("runs", `${run.name}.json`), JSON.stringify(run, null, 2) + "\n");
finish(args.includes("--write") ? "Next: pnpm verify:run on each, with --observer" : "nothing written: add --write");
