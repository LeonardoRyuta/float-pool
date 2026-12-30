// tsx scripts/record-film.ts [--write] [--again] [--local]
// The run file of the take that was filmed: evidence/runs/film-01.json, found again on the chain from the take's state
// (FLOAT_KEYS_DIR/film-<chain>.json). It gives the payment, the round and the cash-out the names Ana, Ben, Cy and Dee for
// everybody and marks the amounts as ours. Sends nothing; writes only with --write. Not record-cast.ts, which would rename
// Ben to "Ben (test cast 9)".
import { abis, disclosedKey, formatDollars, movedVersusSeen, readRound, startRun, type Address, type EvidenceRun, type EvidenceStep, type StepKind } from "@float/core";
import { decodeEventLog, getAddress } from "viem";
import { args, env, fail, finish, LOCAL, outPath, problems, reason, runName, say, start, writeText } from "./lib/common.js";
import { addressesOf, AMOUNTS, findTake, MEMBERS, missingKeys, NAMES, needFilm, takeLateness, type Found, type Member } from "./lib/film.js";

const extra = args.filter((a) => a !== "--write" && a !== "--again");
if (extra.length) fail("usage: tsx scripts/record-film.ts [--write] [--again] [--local]");
await start("record-film");
const missing = missingKeys();
if (missing.length) fail(`record-film cannot start, missing:\n${missing.map((m) => `- ${m}`).join("\n")}`);

async function build(): Promise<EvidenceRun> {
  const film = needFilm();
  const d = env.deployment();
  const cast = addressesOf(film.keys) as Record<Member, Address>;
  const take = await findTake(film);
  const view = await readRound(env.pc, d, film.round);
  const lacking = [
    !take.pay && "Ana's payment to Ben",
    ...(["cy", "dee", "ana"] as const).map((n) => !take.joins[n] && `${NAMES[n]}'s join`),
    !take.leave && "Ben's leave",
    !take.close && "the close",
    !take.settle && "the settlement",
    ...MEMBERS.map((n) => !take.claims[n] && `${NAMES[n]}'s payout`),
    !take.cashOutRequest && "Ben's cash-out request",
    !take.cashOutFinalize && "Ben's cash-out",
    view.state !== "settled" && `round ${film.round} settled (it is ${view.state})`,
    view.members.length !== 4 && `exactly four members (there are ${view.members.length})`,
  ].filter(Boolean);
  if (lacking.length) throw new Error(`the take is not complete, not found: ${lacking.join("; ")}`);
  const late = await takeLateness(take);
  if (late) say(late);

  const rec = startRun(runName("film", args.includes("--again")), "The round in the video: 300 in, 80 out, Venus sees 220", d,
    MEMBERS.map((n) => ({ label: NAMES[n], address: cast[n], ours: true, role: n === "ben" ? "gets paid" : "member" })));
  const fixed = env.fixedWallets();
  const extraWallets: EvidenceRun["wallets"] = [];
  /** Who sent it. A wallet that is not ours cannot be in a run that states amounts. */
  const senderOf = (from: Address): string => {
    const mine = MEMBERS.find((n) => env.sameAddress(cast[n], from));
    if (mine) return NAMES[mine];
    const ours = fixed.find((w) => env.sameAddress(w.address, from));
    if (!ours) throw new Error(`${from} sent part of this take and is not a wallet of ours`);
    if (!extraWallets.some((w) => w.label === ours.label)) extraWallets.push({ label: ours.label, address: getAddress(from), ours: true });
    return ours.label;
  };

  type Part = Omit<EvidenceStep, "n" | "at" | "expectStatus" | "public" | "hidden" | "actor" | "kind"> & { public?: Record<string, string>; hidden?: string[] };
  const steps: { found: Found; kind: StepKind; more: Part }[] = [];
  const add = (kind: StepKind, found: Found, more: Part = {}) => steps.push({ kind, found, more });
  const units = (n: bigint) => String(n * env.DOLLAR);
  add("pay", take.pay!, { public: { to: "Ben" }, hidden: ["amount paid"], disclosedByUs: { payDollarUnits: units(AMOUNTS.pay) } });
  for (const n of ["cy", "dee", "ana"] as const) add("join", take.joins[n]!, { round: film.round, hidden: ["amount joined"], disclosedByUs: { joinDollarUnits: units(AMOUNTS.joins[n]) } });
  add("leave", take.leave!, { round: film.round, hidden: ["amount leaving"], disclosedByUs: { exitDollarUnits: units(AMOUNTS.leave) } });
  add("close", take.close!, { round: film.round, public: { members: "4" } });
  const redeem = view.netRedeem! > 0n;
  const net = redeem ? view.netRedeem! : view.netSupply!;
  add("settle", take.settle!, { round: film.round, public: { [redeem ? "netRedeemShareUnits" : "netSupplyDollarUnits"]: String(net) } });
  for (const n of MEMBERS) add("claim", take.claims[n]!, { round: film.round, public: { member: NAMES[n] }, hidden: ["amount paid out"] });
  add("cashOutRequest", take.cashOutRequest!, { hidden: ["amount, until the next step"] });
  const cashed = take.cashOutFinalize!.dollarUnits;
  add("cashOutFinalize", take.cashOutFinalize!, { public: { cashOutDollarUnits: String(cashed) } });
  steps.sort((a, b) => Number(a.found.block - b.found.block) || a.found.index - b.found.index);

  let venusRaw = view.netSupply! * 10n ** 12n;
  for (const s of steps) {
    const receipt = await env.pc.getTransactionReceipt({ hash: s.found.tx });
    const block = await env.pc.getBlock({ blockNumber: receipt.blockNumber });
    rec.step({
      kind: s.kind, actor: senderOf(receipt.from), tx: s.found.tx, block: Number(receipt.blockNumber), gasUsed: String(receipt.gasUsed),
      at: new Date(Number(block.timestamp) * 1000).toISOString(), ...s.more,
    });
    if (s.kind === "settle" && redeem)
      for (const log of receipt.logs.filter((l) => env.sameAddress(l.address, d.pool))) {
        const event = decodeEventLog({ abi: abis.pool, data: log.data, topics: log.topics });
        if (event.eventName === "RoundSettled") venusRaw = (event.args as { underlyingRedeemed: bigint }).underlyingRedeemed;
      }
  }

  const moved = (AMOUNTS.joins.ana + AMOUNTS.joins.cy + AMOUNTS.joins.dee + AMOUNTS.leave) * env.DOLLAR;
  rec.round({
    id: film.round, members: view.members, direction: net === 0n ? "none" : redeem ? "redeem" : "supply", net: String(net),
    unit: redeem ? "share" : "dollar", settleTx: take.settle!.tx, venusAmountRaw: String(venusRaw), movedTotalDisclosed: String(moved),
  });
  const run = rec.run();
  const seen = movedVersusSeen({ labels: {}, disclosed: { [disclosedKey(d.pool, film.round)]: film.disclosed[disclosedKey(d.pool, film.round)]! } }, d, view);
  rec.check("our amounts add up to the public net", !!seen?.matchesChain, `${formatDollars(moved)} in and out, Venus saw ${formatDollars(seen?.seenDollarUnits ?? 0n)}`);
  rec.check("Ben's cash-out arrived in public", cashed > 0n && cashed < AMOUNTS.leave * env.DOLLAR, `${formatDollars(cashed)} U of the ${AMOUNTS.leave} he had`);
  run.wallets.push(...extraWallets);
  return { ...rec.run("The take that was filmed. All four wallets are ours, and the amounts are ours."), wallets: run.wallets };
}

try {
  const built = await build();
  const failed = built.checks.filter((c) => !c.pass);
  for (const c of built.checks) say(`${c.pass ? "ok  " : "FAIL"} ${c.name}: ${c.detail}`);
  const run = LOCAL ? { ...built, chainId: 31337 as 97, simulated: true as unknown as false, notes: `LOCAL MOCK (chain 31337), not a real run. ${built.notes}` } : built;
  const bad = problems(run);
  if (bad.length || failed.length) fail(`run file not written: ${[...bad, ...failed.map((c) => c.name)].join("; ")}`);
  for (const s of run.steps) say(`${String(s.n).padStart(3)}. ${s.kind} ${s.actor} ${s.tx}`);
  if (args.includes("--write")) writeText(outPath("runs", `${run.name}.json`), JSON.stringify(run, null, 2) + "\n");
  else say(`${run.name}.json not written: --write writes it`);
} catch (error) {
  fail(reason(error));
}
finish("Nothing was sent.");
