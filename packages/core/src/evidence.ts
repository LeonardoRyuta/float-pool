// Evidence run files (schema float.evidence/1): record a real run, and re-check one against the chain.
import { parseAbi, parseEventLogs, TransactionNotFoundError, TransactionReceiptNotFoundError, type PublicClient } from "viem";
import { abis } from "./abis.js";
import { RAW_PER_DOLLAR_UNIT, RAW_PER_SHARE_UNIT } from "./format.js";
import type { Address, Deployment, Hash } from "./types.js";

/** `ours: false`: somebody else's wallet. It gets no label of ours, and no step of it states an amount. */
export type EvidenceWallet = { label: string; address: Address; team?: string; role?: string; ours: boolean; persistent?: boolean };
export const STEP_KINDS = [
  "faucet", "wrap", "join", "leave", "withdrawPending", "close", "revertedClose", "decrypt", "settle", "claim",
  "pay", "userDecrypt", "rescue", "plainSupply", "plainRedeem", "plainPay", "cashOutRequest", "cashOutFinalize",
  "publicExitRequest", "publicExitFinalize", "publicExitRedeem",
] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export type EvidenceStep = {
  n: number;
  kind: StepKind;
  actor: string;
  round?: number;
  tx?: Hash;
  block?: number;
  gasUsed?: string;
  ms?: number;
  at: string;
  expectStatus: "success" | "reverted";
  public: Record<string, string>;
  hidden: string[];
  disclosedByUs?: Record<string, string>;
  note?: string;
};
export type EvidenceRound = {
  id: number;
  members: Address[];
  direction: "supply" | "redeem" | "none";
  net: string;
  unit: "dollar" | "share";
  settleTx?: Hash;
  venusAmountRaw?: string;
  movedTotalDisclosed?: string;
};
export type EvidenceCheck = { name: string; pass: boolean; detail: string };
export type EvidenceRun = {
  schema: "float.evidence/1";
  name: string;
  title: string;
  chainId: 97;
  simulated: false;
  startedAt: string;
  finishedAt: string;
  deployment: Deployment;
  wallets: EvidenceWallet[];
  steps: EvidenceStep[];
  rounds: EvidenceRound[];
  checks: EvidenceCheck[];
  notes?: string;
};

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const DIGITS = /^\d+$/;
/** A figure of money in free text: "123.45", "80 U". */
const FIGURE = /\d\.\d\d|\d\s*(U|dollars?)\b/;
const isText = (x: unknown) => typeof x === "string";
const isObject = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
const texts = (x: unknown) => isObject(x) && Object.values(x as object).every(isText);

const NET = ["netSupplyDollarUnits", "netRedeemShareUnits"];
const OUTSIDE_PUBLIC: Partial<Record<StepKind, string[]>> = {
  faucet: ["faucetDollarUnits"], wrap: ["wrappedDollarUnits"], close: ["members"], decrypt: NET, settle: NET, claim: ["member"],
};
/**
 * A run with wallets that are not ours, or one named as the session with outside testers, is read as a round of people we
 * asked whose amounts we do not know. It is refused if the file says anything else. Whether such a wallet is in fact one
 * of ours is `oursAmongOthers`: that needs the lists of our wallets.
 */
function outsideProblems(run: EvidenceRun): string[] {
  if (!run.name.startsWith("independent-") && run.wallets.every((w) => w.ours)) return [];
  const bad: string[] = [];
  const others = run.wallets.filter((w) => !w.ours);
  const addresses = new Set(others.map((w) => w.address.toLowerCase()));
  if (!run.rounds.length) bad.push("a run of outside wallets needs its round");
  for (const r of run.rounds)
    if (r.members.length < 3 || !r.members.every((m) => addresses.has(m.toLowerCase())))
      bad.push(`round ${r.id}: at least three members are needed, none of them marked ours`);
  // The only public figures a recorded round has, whoever sent the transaction: public dollars moving, the round's net, a
  // head count and a name. Anything else would be an amount of a member, which we do not know.
  for (const s of run.steps)
    if (Object.keys(s.public).some((k) => !OUTSIDE_PUBLIC[s.kind]?.includes(k))) bad.push(`step ${s.n}: an amount we do not know is in its public figures`);
  const said = [
    run.title, run.notes, ...run.checks.flatMap((c) => [c.name, c.detail]),
    ...run.steps.flatMap((s) => [s.note, s.public.member, s.public.members]),
  ];
  if (said.some((text) => text !== undefined && FIGURE.test(text))) bad.push("a run of outside wallets must not name an amount in its notes");
  return bad;
}

/** The wallets a run says are not ours that are on a list of ours, by address. Empty for a file that can be believed. */
export function oursAmongOthers(run: EvidenceRun, ours: Iterable<string>): string[] {
  const known = new Set([...ours].map((a) => a.toLowerCase()));
  return run.wallets.filter((w) => !w.ours && known.has(w.address.toLowerCase())).map((w) => `${w.label} (${w.address})`);
}

/** The problems with a run file; empty when it follows the schema. */
export function validateRun(x: unknown): string[] {
  const run = x as Partial<EvidenceRun>;
  const bad: string[] = [];
  if (!run || typeof run !== "object") return ["not an object"];
  if (run.schema !== "float.evidence/1") bad.push("schema must be float.evidence/1");
  if (run.chainId !== 97) bad.push("chainId must be 97");
  if (run.simulated !== false) bad.push("simulated must be false");
  for (const key of ["name", "title", "startedAt", "finishedAt"] as const) if (typeof run[key] !== "string") bad.push(`${key} is missing`);
  if (!isText(run.deployment?.pool)) bad.push("deployment is missing");
  if (run.notes !== undefined && !isText(run.notes)) bad.push("notes must be text");
  // The site reads these without looking twice: an entry that is not what it should be would blank the page.
  for (const key of ["wallets", "steps", "rounds", "checks"] as const) {
    if (!Array.isArray(run[key])) return [...bad, `${key} must be a list`];
    if (!(run[key] as unknown[]).every(isObject)) return [...bad, `${key} has an entry that is not an object`];
  }
  const labels = new Set(run.wallets!.map((w) => w.label));
  for (const w of run.wallets!) {
    if (!isText(w.label)) bad.push("a wallet has no label");
    if (!isText(w.address) || !ADDRESS.test(w.address)) bad.push(`wallet ${w.label} has no address`);
    if (typeof w.ours !== "boolean") bad.push(`wallet ${w.label} must say whether it is ours`);
    if ([w.team, w.role].some((x) => x !== undefined && !isText(x))) bad.push(`wallet ${w.label}: team and role must be text`);
  }
  const others = new Set(run.wallets!.filter((w) => w.ours === false).map((w) => w.label));
  run.steps!.forEach((s, i) => {
    const at = `step ${i + 1}`;
    if (s.n !== i + 1) bad.push(`${at}: n is ${s.n}`);
    if (!STEP_KINDS.includes(s.kind)) bad.push(`${at}: unknown kind ${s.kind}`);
    if (!labels.has(s.actor)) bad.push(`${at}: actor ${s.actor} is not one of the wallets`);
    if (s.expectStatus !== "success" && s.expectStatus !== "reverted") bad.push(`${at}: expectStatus`);
    if (s.tx !== undefined && !/^0x[0-9a-fA-F]{64}$/.test(s.tx)) bad.push(`${at}: tx is not a hash`);
    if (!s.public || !Array.isArray(s.hidden)) bad.push(`${at}: public and hidden are required`);
    else if (!texts(s.public) || !s.hidden.every(isText)) bad.push(`${at}: public and hidden hold text`);
    if (s.disclosedByUs !== undefined && !texts(s.disclosedByUs)) bad.push(`${at}: disclosedByUs holds text`);
    if (s.note !== undefined && !isText(s.note)) bad.push(`${at}: note must be text`);
    if (s.disclosedByUs && others.has(s.actor)) bad.push(`${at}: ${s.actor} is not ours, so we have no amount to disclose`);
  });
  run.rounds!.forEach((r, i) => {
    const at = `round entry ${i + 1}`;
    if (!Number.isInteger(r.id)) bad.push(`${at}: id`);
    if (!Array.isArray(r.members) || !r.members.every((m) => isText(m) && ADDRESS.test(m))) bad.push(`${at}: members must be addresses`);
    if (!DIGITS.test(String(r.net)) || (r.venusAmountRaw !== undefined && !DIGITS.test(String(r.venusAmountRaw)))) bad.push(`${at}: net and venusAmountRaw are whole numbers`);
  });
  for (const c of run.checks!) if (!isText(c.name) || !isText(c.detail)) bad.push("a check needs a name and a detail");
  return bad.length ? bad : outsideProblems(run as EvidenceRun);
}

type NewStep = Omit<EvidenceStep, "n" | "at" | "expectStatus" | "public" | "hidden"> &
  Partial<Pick<EvidenceStep, "at" | "expectStatus" | "public" | "hidden">>;

export type Recorder = {
  step(step: NewStep): EvidenceStep;
  round(round: EvidenceRound): void;
  check(name: string, pass: boolean, detail: string): void;
  /** The run so far. */
  run(notes?: string): EvidenceRun;
  /** Node only. Refuses a run that does not follow the schema. */
  save(path: string, notes?: string): Promise<EvidenceRun>;
};

/** For scripts that send real transactions on chain 97. Mock and simulation output never goes into a run file. */
export function startRun(name: string, title: string, d: Deployment, wallets: EvidenceWallet[]): Recorder {
  const startedAt = new Date().toISOString();
  const steps: EvidenceStep[] = [];
  const rounds: EvidenceRound[] = [];
  const checks: EvidenceCheck[] = [];
  const run = (notes?: string): EvidenceRun => ({
    schema: "float.evidence/1",
    name,
    title,
    chainId: 97,
    simulated: false,
    startedAt,
    finishedAt: new Date().toISOString(),
    deployment: d,
    wallets,
    steps,
    rounds,
    checks,
    ...(notes && { notes }),
  });
  return {
    step(s) {
      const step: EvidenceStep = { at: new Date().toISOString(), expectStatus: "success", public: {}, hidden: [], ...s, n: steps.length + 1 };
      steps.push(step);
      return step;
    },
    round: (r) => void rounds.push(r),
    check: (n, pass, detail) => void checks.push({ name: n, pass, detail }),
    run,
    async save(path, notes) {
      const out = run(notes);
      const bad = validateRun(out);
      if (bad.length) throw new Error(`not saved: ${bad.join("; ")}`);
      // Kept out of the static import graph: the web replay imports this module.
      const fs: typeof import("node:fs/promises") = await import(/* @vite-ignore */ "node:" + "fs/promises");
      await fs.writeFile(path, JSON.stringify(out, null, 2) + "\n");
      return out;
    },
  };
}

const transferAbi = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

function targetOf(kind: StepKind, d: Deployment): Address | null {
  switch (kind) {
    case "faucet":
    case "plainPay":
      return d.underlying;
    case "wrap":
    case "join":
    case "cashOutRequest":
    case "cashOutFinalize":
      return d.dollars;
    case "leave":
    case "pay":
    case "publicExitRequest":
    case "publicExitFinalize":
      return d.shares;
    case "withdrawPending":
    case "close":
    case "revertedClose":
    case "settle":
    case "claim":
    case "rescue":
      return d.pool;
    case "plainSupply":
    case "plainRedeem":
    case "publicExitRedeem":
      return d.vToken;
    default:
      return null;
  }
}

export type StepResult = { n: number; result: "pass" | "fail" | "not-rechecked"; detail: string };

/**
 * C4's wrap rule across a run, on the amounts the chain shows: nobody's wrap equals an amount they say they joined with,
 * the wallets of ours that join all made the same amount private, and one of ours that never joins made nothing private.
 * Somebody else's wallet makes private what its owner likes. It needs
 * the run's join steps: given none (the replay page checks one step at a time) there is nothing to compare with.
 * Returns what is wrong, by step number.
 */
function wrapProblems(run: EvidenceRun, wrapped: Map<number, bigint>): Map<number, string[]> {
  const problems = new Map<number, string[]>();
  const add = (n: number, text: string) => problems.set(n, [...(problems.get(n) ?? []), text]);
  const joins = run.steps.filter((s) => s.kind === "join");
  const totals = new Map<string, { steps: number[]; sum: bigint }>();
  for (const s of run.steps) {
    const amount = wrapped.get(s.n);
    if (amount === undefined) continue;
    if (joins.some((j) => j.actor === s.actor && j.disclosedByUs?.joinDollarUnits === String(amount)))
      add(s.n, `it made private exactly what ${s.actor} joined with`);
    const total = totals.get(s.actor) ?? { steps: [], sum: 0n };
    totals.set(s.actor, { steps: [...total.steps, s.n], sum: total.sum + amount });
  }
  if (joins.length === 0) return problems;
  for (const w of run.wallets) if (w.ours === false) totals.delete(w.label);
  // The persistent wallets hold an older position and are not part of a cast.
  const persistent = new Set(run.wallets.filter((w) => w.persistent).map((w) => w.label));
  const joiners: { actor: string; steps: number[]; sum: bigint }[] = [];
  for (const [actor, total] of totals) {
    if (!joins.some((j) => j.actor === actor)) total.steps.forEach((n) => add(n, `${actor} never joins, so should have made nothing private`));
    else if (!persistent.has(actor)) joiners.push({ actor, ...total });
  }
  if (new Set(joiners.map((j) => j.sum)).size > 1) {
    const said = joiners.map((j) => `${j.actor} ${j.sum}`).join(", ");
    for (const j of joiners) j.steps.forEach((n) => add(n, `the wallets that join made different amounts private (${said} dollar units)`));
  }
  return problems;
}

/**
 * Fetches each step's transaction and compares sender, target, outcome and block; for a wrap, also the amount that
 * moved into the wrapper (see `wrapProblems`); for a settlement, also that Venus received exactly the net in the pool's
 * event. A transaction the node will not serve is "not-rechecked", never a failure.
 */
export async function verifyRun(pc: PublicClient, run: EvidenceRun): Promise<{ pass: boolean; steps: StepResult[] }> {
  const chainId = await pc.getChainId();
  if (chainId !== run.chainId) throw new Error(`the RPC is chain ${chainId}, the run is from chain ${run.chainId}`);
  const d = run.deployment;
  const steps: StepResult[] = [];
  const wrapped = new Map<number, bigint>(); // step number -> dollar units the chain shows going into the wrapper
  for (const s of run.steps) {
    const done = (result: StepResult["result"], detail: string) => steps.push({ n: s.n, result, detail });
    if (!s.tx) {
      done("not-rechecked", "off-chain step: there is no transaction to check");
      continue;
    }
    let receipt, tx;
    try {
      [receipt, tx] = await Promise.all([pc.getTransactionReceipt({ hash: s.tx }), pc.getTransaction({ hash: s.tx })]);
    } catch (error) {
      const missing = error instanceof TransactionReceiptNotFoundError || error instanceof TransactionNotFoundError;
      done("not-rechecked", missing ? "the node no longer serves this transaction" : "the node did not answer");
      continue;
    }
    const wrong: string[] = [];
    const wallet = run.wallets.find((w) => w.label === s.actor);
    const target = targetOf(s.kind, d);
    if (receipt.status !== s.expectStatus) wrong.push(`status is ${receipt.status}, the file says ${s.expectStatus}`);
    if (!wallet || !same(tx.from, wallet.address)) wrong.push(`sender is ${tx.from}`);
    if (target && !same(tx.to, target)) wrong.push(`target is ${tx.to}`);
    if (s.block !== undefined && Number(receipt.blockNumber) !== s.block) wrong.push(`block is ${receipt.blockNumber}, the file says ${s.block}`);
    let detail = `${receipt.status}, sender, target${s.block === undefined ? "" : " and block"} as recorded`;
    if (s.kind === "wrap" && receipt.status === "success") {
      const raw = parseEventLogs({ abi: transferAbi, logs: receipt.logs })
        .filter((l) => same(l.address, d.underlying) && same(l.args.from, tx.from) && same(l.args.to, d.dollars))
        .reduce((sum, l) => sum + l.args.value, 0n);
      const amount = raw / RAW_PER_DOLLAR_UNIT;
      if (raw === 0n) wrong.push("no U moved into the wrapper");
      else wrapped.set(s.n, amount);
      // Any amount the file states for this step is in dollar units.
      for (const [key, value] of Object.entries({ ...s.public, ...s.disclosedByUs }))
        if (key.endsWith("DollarUnits") && value !== String(amount)) wrong.push(`${key} is ${value} in the file, the chain shows ${amount}`);
    }
    if (s.kind === "settle" && receipt.status === "success") {
      const event = parseEventLogs({ abi: abis.pool, eventName: "RoundSettled", logs: receipt.logs }).find((e) => same(e.address, d.pool));
      if (!event) wrong.push("no RoundSettled event");
      else {
        const { round, netSupply, netRedeem } = event.args;
        // What reaches Venus: U on a supply, vU on a redeem.
        const [token, expected] = netRedeem > 0n ? [d.vToken, netRedeem * RAW_PER_SHARE_UNIT] : [d.underlying, netSupply * RAW_PER_DOLLAR_UNIT];
        const received = parseEventLogs({ abi: transferAbi, logs: receipt.logs })
          .filter((l) => same(l.address, token) && same(l.args.from, d.pool) && same(l.args.to, d.vToken))
          .reduce((sum, l) => sum + l.args.value, 0n);
        const recorded = run.rounds.find((r) => r.id === Number(round));
        if (s.round !== undefined && s.round !== Number(round)) wrong.push(`it settled round ${round}`);
        if (received !== expected) wrong.push(`Venus received ${received}, the net is ${expected}`);
        if (recorded && BigInt(recorded.net) !== (netRedeem > 0n ? netRedeem : netSupply)) wrong.push("the net differs from the file");
        detail = "Venus received exactly the decrypted net";
      }
    }
    done(wrong.length ? "fail" : "pass", wrong.length ? wrong.join("; ") : detail);
  }
  for (const [n, problems] of wrapProblems(run, wrapped)) {
    const found = steps.find((s) => s.n === n)!;
    found.detail = [...(found.result === "fail" ? [found.detail] : []), ...problems].join("; ");
    found.result = "fail";
  }
  return { pass: steps.every((s) => s.result !== "fail"), steps };
}
