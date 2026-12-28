// pnpm verify:run <file> [--observer]: re-checks a recorded run against the chain. Sends nothing. Exits 0 when no step
// fails and at least 90% of its transactions could be re-checked. With --observer it also prints what public data alone
// implies for each hidden amount, and fails if one is pinned exactly without the run saying that was intended.
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { abis, formatDollars, oursAmongOthers, readRound, verifyRun, type EvidenceRun, type PublicRound } from "@float/core";
import { erc20Abi, parseEventLogs, zeroAddress } from "viem";
import { args, env, fail, finish, LOCAL, problems, recordedRuns, ROOT, say, start } from "./lib/common.js";
import { impliedBy, observe } from "./lib/observer.js";
import { guestWallets } from "../keeper/guestfile.js";

/**
 * Core's check expects Venus to move redeemed vU to the market's own address (not yet seen on chain 97); the mock burns
 * it to the zero address instead, so that check finds nothing there. Same comparison, against the burn. Local only: on chain 97 core's check stands as it is.
 */
async function mockBurn(r: { n: number; result: string; detail: string }): Promise<void> {
  const s = run.steps[r.n - 1]!;
  const round = run.rounds.find((x) => x.id === s.round);
  if (s.kind !== "settle" || round?.direction !== "redeem" || !/^Venus received 0, the net is \d+$/.test(r.detail)) return;
  const { logs } = await env.pc.getTransactionReceipt({ hash: s.tx! });
  const burnt = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs })
    .filter((e) => env.sameAddress(e.address, run.deployment.vToken) && env.sameAddress(e.args.from, run.deployment.pool) && e.args.to === zeroAddress)
    .reduce((sum, e) => sum + e.args.value, 0n);
  if (burnt === BigInt(/\d+$/.exec(r.detail)![0])) Object.assign(r, { result: "pass", detail: "the mock market burned exactly the decrypted net" });
}

const observer = args.includes("--observer");
const files = args.filter((a) => a !== "--observer");
if (files.length !== 1) fail("usage: pnpm verify:run <file> [--observer] [--local]");
await start(`verify:run ${basename(files[0]!)}`);
const path = [resolve(files[0]!), join(ROOT, files[0]!)].find((p) => existsSync(p)) ?? fail(`${files[0]}: no such file`);
const run = JSON.parse(readFileSync(path, "utf8")) as EvidenceRun;
if (LOCAL !== (Number(run.chainId) === 31337)) fail(LOCAL ? "this run is not from the local mock chain: drop --local" : "this file is from the local mock chain, not evidence: add --local");
const bad = problems(run);
if (bad.length) fail(`not a valid run file: ${bad.join("; ")}`);
// A wallet the file calls somebody else's must be on no list of ours: the site calls such wallets people we asked.
if (run.wallets.some((w) => !w.ours)) {
  const casts = JSON.parse(readFileSync(join(ROOT, "evidence", "casts.json"), "utf8")) as { labels: Record<string, unknown> };
  const listed = [...env.fixedWallets(), ...guestWallets()].map((w) => w.address as string);
  const inRuns = recordedRuns().flatMap((r) => r.wallets.filter((w) => w.ours).map((w) => w.address));
  const clash = oursAmongOthers(run, [...listed, ...Object.keys(casts.labels), ...inRuns]);
  if (clash.length) fail(`not a valid run file: ${clash.join(", ")} is marked as not ours and is a wallet of ours`);
}

let failed = false;
const line = (ok: boolean, text: string) => {
  if (!ok) failed = true;
  say(`${ok ? "ok  " : "FAIL"} ${text}`);
};
const { steps } = await verifyRun(env.pc, run);
if (LOCAL) for (const r of steps) await mockBurn(r);
for (const r of steps) {
  const s = run.steps[r.n - 1]!;
  if (r.result === "fail") failed = true;
  say(`${{ pass: "ok  ", fail: "FAIL", "not-rechecked": "--  " }[r.result]} ${String(r.n).padStart(3)} ${s.kind} ${s.actor}: ${r.detail}`);
}
const sent = steps.filter((r) => run.steps[r.n - 1]!.tx);
const checked = sent.filter((r) => r.result !== "not-rechecked").length;
line(sent.length > 0 && checked >= sent.length * 0.9, `${checked} of ${sent.length} transactions re-checked (at least 90% needed); ${steps.length - sent.length} off-chain steps have none`);
for (const s of run.steps.filter((x) => x.kind === "settle"))
  line(steps[s.n - 1]!.result !== "fail", `settle: Venus ${run.rounds.find((r) => r.id === s.round)?.direction === "redeem" ? "redeemed" : "received"} exactly the decrypted net (round ${s.round}${steps[s.n - 1]!.result === "pass" ? "" : ", not re-checked"})`);

const own = recordedRuns(resolve(path, "..")).filter((r) => r.name !== run.name && env.sameAddress(r.deployment.pool, run.deployment.pool) && r.finishedAt <= run.finishedAt);
const history = [...own, run];
// Our own wraps: somebody else's wallet makes private what its owner likes.
const wraps = history.flatMap((r) => r.steps.filter((s) => s.kind === "wrap" && r.wallets.find((w) => w.label === s.actor)?.ours));
const joins = run.steps.filter((s) => s.kind === "join" && s.disclosedByUs?.joinDollarUnits);
if (joins.length) {
  const total = (actor: string) => wraps.filter((w) => w.actor === actor).reduce((sum, w) => sum + BigInt(w.public.wrappedDollarUnits ?? 0), 0n);
  // Somebody else may have made a wallet's dollars private for it (the keeper does so for guest wallets), which is no step
  // of that wallet. The wrapper itself counts what was wrapped into an address, by whomever.
  const intoIt = new Map<string, bigint>();
  for (const { actor } of joins.filter((j) => total(j.actor) === 0n)) {
    const { address } = run.wallets.find((w) => w.label === actor)!;
    intoIt.set(actor, ((await env.pc.readContract({ address: run.deployment.dollars, abi: abis.wrapper, functionName: "publicIn", args: [address] })) as bigint) / 10n ** 12n);
    if (intoIt.get(actor)! > 0n) say(`      ${actor} has no wrap of its own on record; the chain counts ${formatDollars(intoIt.get(actor)!)} wrapped into it`);
  }
  const wrong = joins.filter((j) => (total(j.actor) || intoIt.get(j.actor)!) <= BigInt(j.disclosedByUs!.joinDollarUnits!));
  line(wrong.length === 0, wrong.length ? `wrapped no more than they joined with, or no recorded wrap: ${wrong.map((j) => j.actor).join(", ")}` : "no wallet wrapped the amount it joined with");
}
line(new Set(wraps.map((w) => w.public.wrappedDollarUnits)).size <= 1, `every wrap${run.wallets.every((w) => w.ours) ? "" : " of ours"} is the same public amount`);
for (const w of run.wallets.filter((x) => x.label === "Ben")) {
  const raw = (await env.pc.readContract({ address: run.deployment.dollars, abi: abis.wrapper, functionName: "publicIn", args: [w.address] })) as bigint;
  line(raw === 0n, `Ben made nothing private (${formatDollars(raw / 10n ** 12n)})`);
}
// The details name amounts we chose. Next to what an observer can work out they would only confuse.
for (const c of run.checks) line(c.pass, `recorded check: ${c.name}${observer ? "" : `: ${c.detail}`}`);

if (observer) {
  say("\nWhat public data alone implies after the last step:");
  const rounds: PublicRound[] = [];
  for (const { id } of run.rounds) {
    const view = await readRound(env.pc, run.deployment, id);
    const kinds: PublicRound["kinds"] = {};
    for (const m of view.members) {
      const [bits] = (await env.pc.readContract({ address: run.deployment.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), m] })) as readonly [number, bigint, bigint];
      kinds[m] = { joined: (bits & 1) !== 0, left: (bits & 2) !== 0 };
    }
    rounds.push({ ...view, kinds });
  }
  const house = env.fixedWallets().filter((w) => w.name.startsWith("house")).map((w) => w.address);
  const found = observe(run, history, rounds, house);
  if (!found.length) {
    const some = run.steps.some((s) => s.kind === "pay" || s.kind === "join" || s.kind === "leave");
    say(`  ${some ? "no amount of ours to test against in this run" : "no payment, join or leave in this run"}. About its wallets:`);
    const known = impliedBy(run, history, rounds, house);
    for (const i of known) say(`      ${run.wallets.find((w) => w.address === i.subject)?.label ?? "the round"}: ${i.text}`);
    if (!known.length) say("      nothing");
  }
  for (const h of found) {
    say(`  ${h.actor} ${h.what} ${formatDollars(h.amount)} (amount we chose): ${h.pinned ? `SHOWN: ${h.pinned}${h.intended ? " (the run says so: intended)" : ""}` : "not pinned"}`);
    for (const text of h.implied) say(`      ${text}`);
    if (h.pinned && !h.intended) failed = true;
  }
}
if (failed) fail(`\n${run.name}: FAILED`);
finish(`\n${run.name}: ok${LOCAL ? " (LOCAL MOCK, proves nothing about chain 97)" : ""}`);
