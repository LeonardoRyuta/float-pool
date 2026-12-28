// node --import tsx --test keeper/test/keeper.test.ts   (from the repository root; no chain, no keys)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HOUSE_RANGES } from "@float/core";
import { parseEther } from "viem";
import { refusePersistent } from "../../scripts/lib/persistent.js";
import { visitCapacity, VISIT_GAS, VISITS_WANTED, type CapacityInput } from "../capacity.js";
import { fixedWallets } from "../env.js";
import { empty, levels, PER_ROUND, planTopUps, roundsLeft, TOPUP_DAILY_CAP, type Tank } from "../fuel.js";
import { hostedApproved, hostedRuns, judgeHosted, startHosted, stopHosted, switchedOn } from "../hosted.js";
import { recentHouseKeepers } from "../log.js";
import {
  draw, GUEST_BNB_DAILY_CAP, GUEST_BNB_TARGET, guestBnb, guestCap, guestPayer, houseMoves, owesVisitor, random, readyToClose, VISITOR_PAY, withoutAmounts, type HouseWallet,
} from "../rules.js";
import { judgeStatus } from "../status.js";

const D = 1_000_000n;
/** Repeatable numbers in [0, 1). */
function dice(seed: number) {
  return () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
}

test("one house wallet joins and the other leaves, inside the published ranges and never with more than it holds", () => {
  const free = (held: bigint) => ({ held, seated: null });
  for (const seed of [1, 2, 3, 4, 5])
    for (const [a, b] of [[0n, 60n * D], [75n * D, 300n * D], [900n * D, 100n * D], [90n * D, 90n * D]] as const) {
      const moves = houseMoves([free(a), free(b)], HOUSE_RANGES, dice(seed));
      const leaver = a >= b ? 0 : 1;
      assert.equal(moves[leaver]!.kind, "leave");
      assert.equal(moves[1 - leaver]!.kind, "join");
      const [out, into] = [moves[leaver]!.dollarUnits, moves[1 - leaver]!.dollarUnits];
      assert.ok(out >= HOUSE_RANGES.leaveMin && out <= HOUSE_RANGES.leaveMax && out <= (leaver ? b : a));
      assert.ok(into >= HOUSE_RANGES.joinMin && into <= HOUSE_RANGES.joinMax);
    }
  assert.equal(draw(20_000_000n, 90_000_000n, 0), 20_000_000n);
  assert.equal(draw(20_000_000n, 90_000_000n, 0.99999999), 90_000_000n);
});

test("a pass that stopped half way is completed; a new pool, where nobody can leave, gets two joins", () => {
  const kinds = (...w: HouseWallet[]) => houseMoves(w, HOUSE_RANGES, dice(7)).map((m) => m?.kind ?? null);
  assert.deepEqual(kinds({ held: 200n * D, seated: "join" }, { held: 90n * D, seated: null }), [null, "leave"]);
  assert.deepEqual(kinds({ held: 200n * D, seated: "leave" }, { held: 300n * D, seated: null }), [null, "join"]);
  assert.deepEqual(kinds({ held: 200n * D, seated: "join" }, { held: 39n * D, seated: null }), [null, "join"]);
  assert.deepEqual(kinds({ held: 0n, seated: "join" }, { held: 0n, seated: "leave" }), [null, null]);
  assert.deepEqual(kinds({ held: 0n, seated: null }, { held: 0n, seated: null }), ["join", "join"]);
});

test("the house can always leave: 200 pools of 500 rounds from two first joins, a demo payment in each round", () => {
  let oneSided = 0;
  let most = 0n;
  for (let seed = 1; seed <= 200; seed++) {
    const random = dice(seed);
    const held = houseMoves([{ held: 0n, seated: null }, { held: 0n, seated: null }], HOUSE_RANGES, random).map((m) => m!.dollarUnits);
    for (let round = 0; round < 500; round++) {
      const moves = houseMoves(held.map((h) => ({ held: h, seated: null })), HOUSE_RANGES, random);
      if (!moves.some((m) => m!.kind === "leave")) oneSided++;
      moves.forEach((m, i) => (held[i]! += m!.kind === "join" ? m!.dollarUnits : -m!.dollarUnits));
      const payer = held[0]! >= held[1]! ? 0 : 1;
      const paid = draw(VISITOR_PAY.min, VISITOR_PAY.max, random());
      if (held[payer]! > paid) held[payer]! -= paid;
      assert.ok(held.every((h) => h >= 0n));
      if (held[0]! + held[1]! > most) most = held[0]! + held[1]!;
    }
  }
  console.log(`rounds in which neither house wallet could leave: ${oneSided} of 100000; most held together: ${Number(most) / 1e6} U`);
  assert.ok(oneSided < 500, `${oneSided}`);
  assert.ok(most < 2_000n * D);
});

test("a guest's pool balance is paid only while one house wallet can still leave the next round", () => {
  const payer = (a: bigint, b: bigint) => guestPayer([a * D, b * D], 50n * D, HOUSE_RANGES.leaveMin);
  assert.equal(payer(105n, 60n), 0);
  assert.equal(payer(55n, 60n), 1, "the other one can leave");
  assert.equal(payer(90n, 0n), 0, "it can leave itself");
  assert.equal(payer(89n, 10n), -1);
  assert.equal(payer(49n, 48n), -1, "more than it has");
});

test("the demo payment: once for a round, once in 24 hours, and again for a new round after that", () => {
  const day = 24 * 3600;
  const now = 1_000_000;
  assert.equal(owesVisitor({ lastPaidAt: null, closedAt: now - 60, now }), true);
  assert.equal(owesVisitor({ lastPaidAt: now - 30, closedAt: now - 60, now }), false);
  assert.equal(owesVisitor({ lastPaidAt: now - 3600, closedAt: now - 60, now }), false);
  assert.equal(owesVisitor({ lastPaidAt: now - day, closedAt: now - 60, now }), true);
  assert.equal(owesVisitor({ lastPaidAt: now - 2 * day, closedAt: now - 3 * day, now }), false, "an old round was paid for already");
});

const GWEI = 1_000_000_000n;
const tank = (have: bigint, name = "keeper"): Tank => ({ name, have, gasPerRound: PER_ROUND.keeper });

test("top-ups: only what is low, up to twelve rounds, never past the cap or what the funding wallet has", () => {
  const gasPrice = GWEI / 10n;
  const { round, low, full } = levels(PER_ROUND.keeper, gasPrice);
  const now = new Date("2027-01-01T10:00:00Z");
  const none = { day: "", wei: "0" };
  const base = { gasPrice, now, cap: TOPUP_DAILY_CAP, available: 10n ** 18n, spend: none };
  assert.deepEqual(planTopUps({ ...base, tanks: [tank(low)] }).sends, []);
  const one = planTopUps({ ...base, tanks: [tank(low - 1n), tank(full, "house1")] });
  assert.deepEqual([one.sends, one.capped], [[{ name: "keeper", wei: full - low + 1n }], false]);

  // A drain that empties the wallet before every pass: the day's total stops at the cap, and starts again tomorrow.
  let spend = none;
  let sent = 0n;
  for (let i = 0; i < 50; i++) {
    const p = planTopUps({ ...base, spend, tanks: [tank(0n)] });
    spend = p.spend;
    sent += p.sends.reduce((s, x) => s + x.wei, 0n);
  }
  assert.ok(sent <= TOPUP_DAILY_CAP && sent > TOPUP_DAILY_CAP - full, String(sent));
  assert.equal(planTopUps({ ...base, spend, tanks: [tank(0n)] }).capped, true);
  assert.equal(planTopUps({ ...base, spend, tanks: [tank(0n)], now: new Date("2027-01-02T00:00:01Z") }).sends[0]!.wei, full);

  const poor = planTopUps({ ...base, available: round, tanks: [tank(0n), tank(0n, "house1")] });
  assert.ok(poor.sends.length === 1 && poor.sends[0]!.wei < round, "one wallet gets what there is, less the fee");
  assert.deepEqual(planTopUps({ ...base, available: 0n, tanks: [tank(0n)] }).sends, []);
  assert.deepEqual(empty([tank(round - 1n), tank(round, "house1")], gasPrice).map((t) => t.name), ["keeper"]);
  assert.equal(roundsLeft(tank(full), gasPrice), 12);
});

test("the status line: a stopped keeper is not ok, a silent one is said to be silent", () => {
  const at = "2027-01-01T00:00:00Z";
  const status = { at, chain: 97, pid: 1, state: "ok", line: "Gas for about 9 more rounds.", house: true, payVisitors: true } as const;
  const now = Date.parse(at) + 15_000;
  assert.deepEqual(judgeStatus(status, now), { ok: true, line: "keeper on this machine: ok, 15 s ago. Gas for about 9 more rounds." });
  assert.equal(judgeStatus({ ...status, state: "stopped" }, now).ok, false);
  assert.match(judgeStatus(status, now + 3600_000).line, /silent/);
  assert.equal(judgeStatus(null).ok, true);
});

test("close needs the minimum, a member who is not ours, and an old enough round", () => {
  const house = ["0xAA", "0xBB"];
  const base = { house, minMembers: 3, ageSeconds: 46 };
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb", "0xcc"] }), true);
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb"] }), false);
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb", "0xAA"] }), false);
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb", "0xcc"], ageSeconds: 45 }), false);
});

test("guest BNB: up to 0.002 each, 0.01 a day, and the cap restarts the next day", () => {
  const day1 = new Date("2027-01-01T10:00:00Z");
  let spend = { day: "", wei: "0" };
  for (let i = 0; i < 5; i++) {
    const r = guestBnb(0n, spend, day1);
    assert.equal(r.send, GUEST_BNB_TARGET);
    spend = r.spend;
  }
  assert.equal(BigInt(spend.wei), GUEST_BNB_DAILY_CAP);
  const sixth = guestBnb(0n, spend, day1);
  assert.deepEqual([sixth.send, sixth.capped], [0n, true]);
  assert.equal(guestBnb(0n, spend, new Date("2027-01-02T00:00:01Z")).send, GUEST_BNB_TARGET);
  assert.equal(guestBnb(GUEST_BNB_TARGET, spend, day1).capped, false);
  const none = { day: "", wei: "0" };
  assert.equal(guestBnb((GUEST_BNB_TARGET * 3n) / 4n, none, day1).send, 0n, "not for every transaction a guest sends");
  assert.equal(guestBnb(0n, none, day1, 10n, 6n).send, 6n, "a lowered cap and target hold");
});

test("Fay, Gus and Hal are refused by cleanup; the cast is not", () => {
  for (const w of fixedWallets()) {
    if (["fay", "gus", "hal"].includes(w.name)) assert.throws(() => refusePersistent(w, "sweep"), /persistent/);
    else assert.doesNotThrow(() => refusePersistent(w, "sweep"));
  }
});

test("a recent house pass by a local keeper is seen; old, no-house and other-chain lines are not", () => {
  const now = Date.parse("2027-01-01T00:02:00Z");
  const line = (pid: number, at: string, house: boolean, chain = 97) => JSON.stringify({ at, chain, pid, event: "pass", house });
  const text = [
    line(1, "2027-01-01T00:00:00Z", true),
    line(2, "2027-01-01T00:01:30Z", false),
    line(3, "2027-01-01T00:01:30Z", true, 31337),
    line(4, "2027-01-01T00:01:30Z", true),
    "not json",
  ].join("\n");
  assert.deepEqual(recentHouseKeepers(97, 60, text, now), [4]);
});

test("hosted keeper: off without the variable; stop disables then cancels; start enables then dispatches", async () => {
  const notFound = () => {
    throw Object.assign(new Error("x"), { stderr: "variable KEEPER_APPROVED was not found" });
  };
  assert.equal(hostedApproved(notFound), false);
  assert.equal(hostedApproved(() => "true\n"), true);
  assert.throws(() => hostedApproved(() => { throw new Error("gh: not signed in"); }));

  const calls: string[] = [];
  let listed = 0;
  const gh = (...args: string[]) => {
    calls.push(args.slice(0, 2).join(" "));
    if (args[1] !== "list") return "";
    return listed++ ? "[]" : JSON.stringify([{ databaseId: 7, status: "in_progress" }, { databaseId: 6, status: "completed" }]);
  };
  await stopHosted(gh, 1);
  assert.deepEqual(calls, ["workflow disable", "run list", "run cancel", "run list"]);

  // Already off, as after an earlier staging: go on. Any other refusal stops the staging.
  const refusing = (stderr: string) => (...args: string[]) => {
    if (args[1] === "disable") throw Object.assign(new Error("Command failed"), { stderr });
    return "[]";
  };
  await stopHosted(refusing("HTTP 403: Unable to disable a workflow that is not active."), 1);
  await assert.rejects(stopHosted(refusing("HTTP 401: Bad credentials"), 1));

  calls.length = 0;
  startHosted(gh);
  assert.deepEqual(calls, ["workflow enable", "workflow run"]);
});

test("guests emptied again and again get at most half of the day's test BNB; the house always has the other half", () => {
  const cap = 5_000_000_000_000_000n; // the hosted keeper's 0.005
  const day = new Date("2027-01-01T10:00:00Z");
  let spend = { day: "", wei: "0" };
  for (let i = 0; i < 100; i++) spend = guestBnb(0n, spend, day, GUEST_BNB_TARGET, guestCap(cap, 0n)).spend;
  assert.equal(BigInt(spend.wei), cap / 2n);
  assert.equal(guestCap(cap, (cap * 4n) / 5n), cap / 5n, "and never more than the house has left over");
  assert.equal(guestCap(cap, cap * 2n), 0n);
  assert.equal(guestCap(10n ** 18n, 0n), GUEST_BNB_DAILY_CAP);
});

test("the public log says no amount, also not in an error; the house's amounts cannot be guessed", () => {
  assert.equal(withoutAmounts("You have 1,234.56 U in the pool, less than 80.00, in round 43 (0x1f22b3524721)"), "You have [amount] U in the pool, less than [amount], in round 43 (0x1f22b3524721)");
  const drawn = Array.from({ length: 1000 }, random);
  assert.ok(drawn.every((x) => x >= 0 && x < 1) && new Set(drawn).size > 990);
  assert.doesNotMatch(readFileSync(new URL("../pass.ts", import.meta.url), "utf8"), /Math\.random/);
});

test("the workflow: a run starts its successor, the switch ends the chain, and a pull request can start nothing", () => {
  const yml = readFileSync(new URL("../../.github/workflows/keeper.yml", import.meta.url), "utf8").replace(/\r/g, "").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  const [head, jobs] = yml.split("\njobs:\n") as [string, string];
  assert.deepEqual(head.match(/^on:\n((?: .*\n)+)/m)![1]!.match(/^ {2}\w+/gm), ["  schedule", "  workflow_dispatch"]);
  assert.match(head, /permissions:\n {2}contents: read\n/);
  assert.match(head, /concurrency:\n {2}group: keeper\n {2}cancel-in-progress: false/);
  const [keeper, next] = jobs.split("\n  next:\n") as [string, string];
  for (const job of [keeper, next]) assert.match(job, /vars\.KEEPER_APPROVED == 'true' && vars\.KEEPER_PAUSED == ''/);
  assert.match(next, /needs: keeper/);
  assert.match(next, /!cancelled\(\) && needs\.keeper\.result != 'skipped'/, "a failure or a time-out does not end the chain; a cancelled run does");
  assert.match(next, /for try in 1 2 3 4 5; do\n\s+if gh workflow run keeper\.yml .*; then exit 0; fi/, "one refused start does not end the chain");
  assert.match(next, /done\n\s+echo "::error::.*\n\s+exit 1/, "and five of them are not called a success");
  assert.match(next, /permissions:\n {6}actions: write\n {4}\w/, "that right and no other");
  assert.doesNotMatch(next, /secrets\.|uses:|KEY\b/, "no key, and no code of anybody's, beside that right");
  assert.doesNotMatch(keeper, /actions: write|github\.token/);
  const seconds = Number(/--max-seconds (\d+)/.exec(keeper)![1]);
  assert.ok(seconds < Number(/timeout-minutes: (\d+)/.exec(keeper)![1]) * 60 - 300, "over before GitHub ends the job, which would start no successor");
});

test("the hosted keeper's state is read from GitHub: running, handing over, stopped, switched off", async () => {
  const now = Date.parse("2027-01-01T06:00:00Z");
  const run = (id: number, status: string, started: string) =>
    ({ id, status, conclusion: status === "completed" ? "success" : null, event: "workflow_dispatch", run_started_at: started, updated_at: started, triggering_actor: { login: "github-actions[bot]" } });
  const [old, working, queued] = [run(1, "completed", "2027-01-01T00:05:00Z"), run(2, "in_progress", "2027-01-01T00:12:00Z"), run(3, "pending", "2027-01-01T05:59:00Z")];
  const judge = (runs: ReturnType<typeof run>[], workflow = "active", approved: boolean | undefined = true) => judgeHosted({ workflow, runs }, approved, now);
  const alone = judge([working, old]);
  assert.equal(alone.ok, true);
  assert.match(alone.lines.join("\n"), /running for 5 h 48 min \(run 2, workflow_dispatch by github-actions\[bot\]\)[^]*successor: none queued[^]*last finished run: 1, success, 5 h 55 min ago/);
  assert.match(judge([queued, working, old]).lines.join("\n"), /successor: run 3 is pending/);
  assert.equal(judge([queued, old]).ok, true);
  const stopped = judge([old]);
  assert.equal(stopped.ok, false);
  assert.match(stopped.lines.join("\n"), /NOT RUNNING[^]*start it: gh workflow run keeper\.yml/);
  assert.equal(judge([working], "disabled_manually").ok, false, "it ends without a successor");
  assert.equal(judge([]).ok, false);
  const off = judge([old], "active", false);
  assert.equal(off.ok, false);
  assert.match(off.lines.join("\n"), /switched off on purpose[^]*would do nothing[^]*switch it on: gh variable set KEEPER_APPROVED --body true && gh workflow run keeper\.yml/);
  const last = judge([working, old], "active", false);
  assert.equal(last.ok, false, "it runs, but nothing follows");
  assert.match(last.lines.join("\n"), /running for[^]*goes on to its end and nothing follows/);
  assert.match(judgeHosted({ workflow: "active", runs: [working] }, undefined, now).lines.join("\n"), /could not be read/);
  assert.equal(switchedOn(() => { throw new Error("gh: not signed in"); }), undefined);

  const asked: string[] = [];
  const read = await hostedRuns(async (path) => (asked.push(path), path.endsWith("keeper.yml") ? { state: "active" } : { workflow_runs: [working] }));
  assert.deepEqual(read, { workflow: "active", runs: [working] });
  assert.ok(asked.every((path) => path.startsWith("repos/LeonardoRyuta/float-pool/actions/workflows/keeper.yml")));
});

test("a scenario refuses before it touches the hosted keeper, and no script speaks of a limit on our own deposits", () => {
  const source = (name: string) => readFileSync(new URL(`../../scripts/${name}.ts`, import.meta.url), "utf8");
  const scenario = source("scenario");
  const main = scenario.slice(scenario.indexOf("const total: Plan"));
  assert.ok(main.indexOf("requireEmptyRound") > 0 && main.indexOf("openRun(") > 0);
  assert.ok(main.indexOf("await quiet()") > main.indexOf("openRun(") && main.indexOf("await quiet()") > main.indexOf("requireEmptyRound"));
  for (const name of ["scenario", "rate-log"]) assert.doesNotMatch(source(name), /2[,_]?000n? ?(U|\*)/);
});

// ---------------------------------------------------------------- how many guest visits are paid for (capacity.ts)

const bnb = (x: string) => parseEther(x);
/** Funded as on 13 January: the keeper filled, both house wallets and the three guests as the keeper keeps them. */
const funded: CapacityInput = {
  keeper: bnb("0.05"),
  house: [bnb("0.0034"), bnb("0.0034")],
  guests: [bnb("0.001"), bnb("0.001"), bnb("0.001")],
  dailyCap: bnb("0.02"),
  gasPrice: 100_000_000n,
};

test("a visit costs our wallets about 0.0017 test BNB at 0.1 gwei, as docs/OPERATIONS.md says", () => {
  const total = (VISIT_GAS.guest + VISIT_GAS.house + VISIT_GAS.keeper) * funded.gasPrice;
  assert.ok(total > bnb("0.0016") && total < bnb("0.0018"), String(total));
});

test("the worked example in docs/NUMBERS.md is what the code computes", () => {
  const doc = readFileSync(new URL("../../docs/NUMBERS.md", import.meta.url), "utf8");
  const section = doc.slice(doc.indexOf("## Visitor capacity"), doc.indexOf("## Waiting times"));
  const found = (pattern: RegExp) => {
    const match = pattern.exec(section);
    assert.ok(match, `docs/NUMBERS.md no longer says ${pattern}`);
    return match.slice(1);
  };
  const gas = (who: string) => BigInt(found(new RegExp(`\\| ${who}[^\\n]*\\| ([\\d,]+) \\| [\\d.]+ \\|`))[0]!.replaceAll(",", ""));
  assert.deepEqual({ guest: gas("Guest wallet"), house: gas("House wallets"), keeper: gas("Keeper") }, { ...VISIT_GAS });

  const read = found(/keeper ([\d.]+), house wallets ([\d.]+) and ([\d.]+), guest wallets ([\d.]+), ([\d.]+) and ([\d.]+)\./).map(bnb);
  const [keeper, house, guests] = [read[0]!, read.slice(1, 3), read.slice(3)];
  const rows = [...section.matchAll(/^\|[^\n]*\| \**(\d+)\** \| \**(\d+)\** \|\r?$/gm)];
  assert.equal(rows.length, 6);
  const columns = [{ keeper, dailyCap: bnb("0.005") }, { keeper: bnb("0.04"), dailyCap: bnb("0.02") }];
  columns.forEach((c, i) => {
    const computed = visitCapacity({ ...c, house, guests, gasPrice: funded.gasPrice });
    assert.deepEqual(computed.limits.map((l) => l.visits), rows.map((r) => Number(r[i + 1])), `column ${i + 1}`);
  });

  // By hand, as a reader would: the first row's condition with the document's own R.
  const r = bnb(found(/R = ([\d.]+) is what the keeper keeps back/)[0]!);
  const over = (need: bigint, have: bigint) => (need > have ? need - have : 0n);
  const sum = (all: bigint[]) => all.reduce((a, b) => a + b, 0n);
  const fits = (n: bigint) =>
    n * VISIT_GAS.keeper * funded.gasPrice + over(n * VISIT_GAS.house * funded.gasPrice, sum(house)) + over(n * VISIT_GAS.guest * funded.gasPrice, sum(guests)) <= keeper - r;
  const stated = BigInt(rows[0]![1]!);
  assert.ok(fits(stated) && !fits(stated + 1n), `by hand, R = ${r} does not give ${stated}`);
  const exact = levels(PER_ROUND.keeper, funded.gasPrice).low;
  assert.ok(r - exact < bnb("0.000005") && exact - r < bnb("0.000005"), `R is ${exact}, the document says ${r}`);
});

test("funded, with the cap at 0.02: 20 visits or more", () => {
  const c = visitCapacity(funded);
  assert.ok(c.visits >= VISITS_WANTED && c.ok, JSON.stringify(c.limits));
});

test("the cap at 0.005: fewer than 20, and the cap is what binds", () => {
  const c = visitCapacity({ ...funded, dailyCap: bnb("0.005") });
  assert.ok(c.visits < VISITS_WANTED && !c.ok);
  assert.match(c.binds.name, /daily top-up cap/);
});

test("an empty guest wallet lowers it", () => {
  const i = { ...funded, dailyCap: bnb("0.005") };
  const c = visitCapacity({ ...i, guests: [0n, bnb("0.001"), bnb("0.001")] });
  assert.ok(c.visits < visitCapacity(i).visits);
});

test("a low keeper balance binds, and the line says so; a cap above the code's 0.02 changes nothing", () => {
  const c = visitCapacity({ ...funded, keeper: bnb("0.0093"), house: [0n, 0n], guests: [bnb("0.0004"), 0n, bnb("0.0008")] });
  assert.match(c.binds.name, /test BNB in the keeper/);
  assert.ok(c.visits < VISITS_WANTED);
  assert.deepEqual(visitCapacity({ ...funded, dailyCap: bnb("1") }), visitCapacity(funded));
});

test("with all the test BNB there is, the daily counts still leave room for 20", () => {
  const c = visitCapacity({ ...funded, keeper: bnb("10"), house: [bnb("5")], guests: [bnb("5")] });
  assert.ok(c.visits >= VISITS_WANTED, JSON.stringify(c.limits));
});
