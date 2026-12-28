// pnpm scenario <redeemfirst|staged|netted|held|cashout|publicexit|rescue|cleanup>... [--again] [--take-back] [--dry-run|--local]
// The recorded runs on the frozen pool, each to runs/<name>-01.json (cleanup writes redeem-01.json). They build on each
// other, in that order; redeemfirst goes straight after `pnpm proof`, so that a redeem Venus refuses shows up before any
// other run is recorded, and not in the cleanup at the very end. Several names run one after the other; the first problem stops everything.
// --take-back first undoes what this cast left pending in the open round when an earlier run stopped half way.
import {
  abis, castFromRuns, formatDollars, inferences, movedVersusSeen, readRound, revealRisk, type Deployment,
} from "@float/core";
import { hostedApproved, stopHosted } from "../keeper/hosted.js";
import { recentHouseKeepers, LOG_FILE } from "../keeper/log.js";
import { existsSync, readFileSync } from "node:fs";
import { args, carefully, confirmed, DRY, env, fail, findDeployment, finish, LOCAL, preflight, recordedRuns, say, start } from "./lib/common.js";
import type { Plan } from "./lib/gas.js";
import { KeyMismatch, refusePersistent } from "./lib/persistent.js";
import { DOLLAR, near, openRun, publicInOf, type Run } from "./lib/run.js";

type Scenario = { file: string; title: string; cast: string[]; plan: Plan; run(r: Run): Promise<string | void> };
const joiner = ["faucet", "approve", "wrap", "join"] as const;
const finishing = (members: number): Plan[string] => ["close", "settle", ...Array<"claim">(members).fill("claim")];
const usd = formatDollars;
const CENT5 = 50_000n;

const publicDollars = async (r: Run, n: string) =>
  (await env.pc.readContract({ address: r.d.underlying, abi: abis.erc20, functionName: "balanceOf", args: [env.who(n).address] })) as bigint;

/** Our amounts against the chain: joins less exits must be the net Venus saw. */
async function checkSums(r: Run, id: number): Promise<void> {
  const view = await readRound(env.pc, r.d, id);
  const seen = movedVersusSeen(castFromRuns([r.current()]), r.d, view);
  r.check("our amounts add up to the public net", !!seen?.matchesChain, seen ? `${usd(seen.movedDollarUnits)} in and out, Venus saw ${usd(seen.seenDollarUnits)}` : "nothing disclosed");
}

/** Everyone who may still hold a share, with the persistent ones refused by the same guard every other script uses. */
function leavers(): { names: string[]; refused: string[] } {
  const names: string[] = [];
  const refused: string[] = [];
  for (const n of ["ana", "cy", "dee", "fay", "gus", "hal"]) {
    try {
      refusePersistent(env.who(n), "clean up");
      names.push(n);
    } catch (error) {
      if (error instanceof KeyMismatch) throw error;
      refused.push(env.short(error));
    }
  }
  return { names, refused };
}

/** Hardhat mines a reverting transaction and then answers with an error instead of its hash; find it in the last blocks. */
async function localRevert(error: unknown) {
  if (!LOCAL) throw error;
  const head = await env.pc.getBlockNumber();
  for (let n = head; n > head - 5n; n--)
    for (const t of (await env.pc.getBlock({ blockNumber: n, includeTransactions: true })).transactions) {
      if (!env.sameAddress(t.from, env.who("dee").address)) continue;
      const receipt = await env.pc.getTransactionReceipt({ hash: t.hash });
      if (receipt.status === "reverted") return { hash: t.hash, blockNumber: n, gasUsed: receipt.gasUsed, ms: 0 };
    }
  throw error;
}

const SCENARIOS: Record<string, Scenario> = {
  redeemfirst: {
    file: "redeemfirst", title: "Three people join with 10 each and leave again: the first redeem from Venus", cast: ["deployer", "ana", "cy", "dee"],
    plan: { deployer: [...finishing(3), ...finishing(3)], ana: [...joiner, "leave"], cy: [...joiner, "leave"], dee: [...joiner, "leave"] },
    async run(r) {
      const three = ["ana", "cy", "dee"];
      for (const n of three) await r.makePrivate(n);
      for (const n of three) await r.join(n, 10n);
      await r.settleAndClaim(await r.close());
      for (const n of three) await r.leaveAll(n);
      const id = await r.close();
      const net = await r.settleAndClaim(id);
      r.check("the round redeemed from Venus", net.netRedeem > 0n && net.netSupply === 0n, `${net.netRedeem} share units`);
      await checkSums(r, id);
      for (const n of three) r.check(`${n} has left`, (await r.balances(n)).shareUnits === 0n, "0 shares");
    },
  },

  staged: {
    file: "staged", title: "Four people join, then a sealed payment", cast: ["deployer", "ana", "cy", "dee", "eli", "ben"],
    plan: { deployer: finishing(4), ana: [...joiner, "pay"], cy: [...joiner], dee: [...joiner], eli: [...joiner], ben: ["leave"] },
    async run(r) {
      const joins = { ana: 120n, cy: 90n, dee: 200n, eli: 140n };
      for (const n of Object.keys(joins)) await r.makePrivate(n);
      for (const [n, amount] of Object.entries(joins)) await r.join(n, amount);
      const id = await r.close();
      const net = await r.settleAndClaim(id);
      r.check("Venus was supplied 550.00", net.netSupply === 550n * DOLLAR, `${usd(net.netSupply)} U`);
      await checkSums(r, id);
      const paid = await r.pay("ana", "ben", 80n);
      const b = await r.balances("ben");
      r.check("Ben reads 80.00", usd(b.poolBalanceDollarUnits) === "80.00", `${usd(b.poolBalanceDollarUnits)} U`);
      const last = await (await r.act("ben")).lastReceived();
      r.check("Ben sees who paid him", !!last && env.sameAddress(last.from, env.who("ana").address) && last.hash === paid.hash,
        last ? `from Ana, ${usd(last.dollarValueUnits)} U, found in ${last.hash}` : "no payment found");
      r.check("Ben made nothing private", (await publicInOf(r.d, env.who("ben").address)) === 0n, "0.00 U");
    },
  },

  netted: {
    file: "netted", title: "300 in, 80 out: Venus sees one deposit of 220", cast: ["deployer", "ana", "ben", "cy"],
    plan: { deployer: finishing(3), ana: ["join"], cy: ["join"], ben: ["leave"] },
    async run(r) {
      const before = await r.balances("ben", false);
      if (!near(before.poolBalanceDollarUnits, 80n * DOLLAR, CENT5)) throw new Error(`Ben should hold the 80 he was paid, he holds ${usd(before.poolBalanceDollarUnits)}: run \`staged\` first`);
      await r.leaveAll("ben");
      await r.join("ana", 200n);
      await r.join("cy", 100n);
      const id = await r.close();
      const net = await r.settleAndClaim(id);
      r.check("Venus was supplied 220.00 within 0.05", near(net.netSupply, 220n * DOLLAR, CENT5) && net.netRedeem === 0n, `${usd(net.netSupply)} U`);
      await checkSums(r, id);
      const b = await r.balances("ben");
      r.check("Ben holds private dollars", near(b.privateDollarUnits, 80n * DOLLAR, CENT5), `${usd(b.privateDollarUnits)} private, ${usd(b.poolBalanceDollarUnits)} in the pool`);
    },
  },

  held: {
    file: "held", title: "One person leaves alone: the round is held", cast: ["dee"],
    plan: { dee: ["leave", "refusedClose", "takeBack"] },
    async run(r) {
      const before = await r.balances("dee");
      const id = await r.round();
      await r.leaveAll("dee");
      const a = await r.act("dee");
      const can = await a.canClose();
      r.check("closing is refused", !can.ok, can.ok ? "it would close" : `${can.members} of ${can.minMembers} members`);
      const sent = await confirmed(await carefully("dee", "refused close", () => a.closeExpectingRevert(200_000n).catch(localRevert)));
      r.step("revertedClose", "dee", sent, { round: id, expectStatus: "reverted", public: { members: "1", needed: "3" }, note: "sent on purpose with a fixed gas limit, so that the refusal is on chain" });
      await r.act1("withdrawPending", "dee", (x) => x.withdrawPending(), { round: id, hidden: ["amount taken back"] });
      const after = await r.balances("dee");
      r.check("her balance is unchanged", after.shareUnits === before.shareUnits, `${after.shareUnits} share units before and after`);
    },
  },

  cashout: {
    file: "cashout", title: "Ben cashes out 30 and keeps the rest private", cast: ["ben"],
    plan: { ben: ["cashOutRequest", "cashOutFinalize"] },
    async run(r) {
      const a = await r.act("ben");
      const held = (await r.balances("ben")).privateDollarUnits;
      const last = await a.lastReceived();
      const facts = { privateDollarUnits: held, madePrivate: await publicInOf(r.d, env.who("ben").address), ...(last && { lastIncomingDollarUnits: last.dollarValueUnits }) };
      const all = revealRisk({ amountDollarUnits: held, ...facts });
      const part = revealRisk({ amountDollarUnits: 30n * DOLLAR, ...facts });
      r.check("cashing out everything is flagged, 30 is not", all.some((x) => x.kind === "everythingYouWerePaid") && part.length === 0, `everything (${usd(held)}): ${all.map((x) => x.kind).join(", ") || "not flagged"}; 30.00: ${part.map((x) => x.kind).join(", ") || "fine"}`);
      const before = await publicDollars(r, "ben");
      const asked = await carefully("ben", "cash out", () => a.cashOutRequest(30n * DOLLAR));
      r.step("cashOutRequest", "ben", await confirmed(asked.sent), { hidden: ["amount, until the next step"] });
      const done = await confirmed(await carefully("ben", "finish the cash-out", () => a.cashOutFinalize(asked.requestId)));
      r.step("cashOutFinalize", "ben", done, { public: { cashOutDollarUnits: "30000000" } });
      const got = (await publicDollars(r, "ben")) - before;
      r.check("30.00 public dollars arrived", got === 30n * 10n ** 18n, `${Number(got) / 1e18} U`);
      const b = await r.balances("ben");
      r.check("the rest stays private, between 49.9 and 50.0", b.privateDollarUnits >= 49_900_000n && b.privateDollarUnits <= 50_000_000n, `${usd(b.privateDollarUnits)} U`);
      const says = inferences({ rounds: [], facts: { [env.who("ben").address]: { madePrivate: 0n, madePublic: 30n * DOLLAR } }, house: [] });
      r.check("an outsider learns only a lower bound", says.length === 1 && says[0]!.lowDollarUnits === 30n * DOLLAR && says[0]!.highDollarUnits === undefined, says[0]?.text ?? "nothing");
    },
  },

  publicexit: {
    file: "publicexit", title: "Eli leaves alone, in public", cast: ["eli"],
    plan: { eli: ["cashOutRequest", "cashOutFinalize", "venusRedeem"] },
    async run(r) {
      const held = await r.balances("eli");
      const before = await publicDollars(r, "eli");
      const x = await r.exit("eli");
      const started = Date.now();
      const asked = await carefully("eli", "public exit", () => x.request("all"));
      r.step("publicExitRequest", "eli", await confirmed(asked.sent), {
        public: { intendedDisclosure: "leaving alone shows the amount: Eli's join can be read from it" },
      });
      r.step("publicExitFinalize", "eli", await confirmed(await carefully("eli", "public exit", () => x.finalize(asked.requestId))));
      const redeemed = await carefully("eli", "public exit", () => x.redeem());
      const seconds = Math.round((Date.now() - started) / 1000);
      await confirmed(redeemed);
      const got = ((await publicDollars(r, "eli")) - before) / 10n ** 12n;
      r.step("publicExitRedeem", "eli", redeemed, { public: { exitDollarUnits: String(got), secondsFromFirstClick: String(seconds) } });
      r.check("everything arrived as public dollars", near(got, held.poolBalanceDollarUnits, CENT5) && got > 139n * DOLLAR, `${usd(got)} U after ${seconds} s, from first click to money`);
      r.check("nothing is left in the pool", (await r.balances("eli")).shareUnits === 0n, "0 shares");
    },
  },

  rescue: {
    file: "rescue", title: "We held back the decryption on purpose: everyone gets their money back after an hour", cast: ["deployer", "ana", "cy", "dee"],
    plan: { deployer: ["close", "rescue", "rescue", "rescue"], ana: ["join"], cy: ["join"], dee: ["join"] },
    async run(r) {
      const names = ["ana", "cy", "dee"];
      const before: Record<string, bigint> = {};
      for (const n of names) before[n] = (await r.balances(n)).privateDollarUnits;
      for (const n of names) await r.join(n, 10n);
      const id = await r.close();
      const { deadline, closedAt } = await readRound(env.pc, r.d, id);
      say(`nothing is submitted until ${new Date(deadline! * 1000).toISOString()}`);
      if (LOCAL) {
        await env.pc.request({ method: "evm_increaseTime", params: [r.d.rescueDelay + 60] } as never);
        await env.pc.request({ method: "evm_mine", params: [] } as never);
        say("(the mock chain's clock was moved forward; a real run waits the whole hour)");
      }
      while (Number((await env.pc.getBlock()).timestamp) < deadline! + 60) await env.sleep(20_000);
      const seal = await readRound(env.pc, r.d, id);
      if (seal.state !== "closed") throw new Error(`round ${id} is ${seal.state}: somebody settled it, so there is nothing to rescue`);
      let first = 0n;
      for (const n of names) {
        const sent = await r.act1("rescue", "deployer", (a) => a.rescue(id, env.who(n).address), { round: id, public: { member: n[0]!.toUpperCase() + n.slice(1) }, hidden: ["amount returned"] });
        first ||= (await env.pc.getBlock({ blockNumber: sent.blockNumber })).timestamp;
      }
      r.check("the first rescue is at least 3,600 s after the close", Number(first) - closedAt! >= 3600, `${Number(first) - closedAt!} s`);
      for (const n of names) {
        const now = (await r.balances(n)).privateDollarUnits;
        r.check(`${n} has the exact amount back`, now === before[n], `${usd(now)} private dollars before and after`);
      }
      return "The silent key network was simulated by not submitting the decryption. Reading or cashing out a rescued balance still needs Zama's network.";
    },
  },

  cleanup: {
    file: "redeem", title: "More leaves than joins: one redeem from Venus", cast: ["deployer", "ana", "cy", "dee"],
    plan: { deployer: finishing(3), ana: ["leave"], cy: ["leave"], dee: ["leave"] },
    async run(r) {
      const { names } = leavers();
      for (const n of names) await r.leaveAll(n);
      const id = await r.close();
      const net = await r.settleAndClaim(id);
      r.check("the round redeemed from Venus", net.netRedeem > 0n && net.netSupply === 0n, `${net.netRedeem} share units`);
      await checkSums(r, id);
      for (const n of names) r.check(`${n} has left`, (await r.balances(n)).shareUnits === 0n, "0 shares");
    },
  },
};

const again = args.includes("--again");
const takeBack = args.includes("--take-back");
const names = args.filter((a) => a !== "--again" && a !== "--take-back");
if (!names.length || names.some((n) => !(n in SCENARIOS))) fail(`usage: pnpm scenario <${Object.keys(SCENARIOS).join("|")}>... [--again] [--take-back] [--dry-run|--local]`);
await start(`scenario ${names.join(", ")}`);
if (names.includes("cleanup")) {
  const { names: go, refused } = leavers();
  say(`cleanup: ${go.length} wallets leave with everything: ${go.join(", ")}`);
  for (const text of refused) say(`  ${text}`);
}
const d = findDeployment("main");
if (!d && !DRY) fail("no main deployment: run `pnpm deploy:testnet --purpose main` and `pnpm proof` first");

/** No keeper may touch the rounds these runs use. */
async function quiet(): Promise<void> {
  if (!LOCAL && hostedApproved()) {
    say("stopping the hosted keeper (`pnpm demo:stage --resume` starts it again)");
    await stopHosted();
  }
  const last = existsSync(LOG_FILE)
    ? readFileSync(LOG_FILE, "utf8").trim().split("\n").slice(-50).flatMap((l) => {
        try {
          const x = JSON.parse(l) as { at: string; chain: number; event: string; pid: number };
          return x.chain === env.CHAIN_ID && Date.now() - Date.parse(x.at) < 60_000 ? [x.pid] : [];
        } catch {
          return [];
        }
      })
    : [];
  const pids = new Set([...last, ...recentHouseKeepers(env.CHAIN_ID, 60)]);
  if (pids.size) fail(`a keeper was active in the last minute (process ${[...pids].join(", ")}): stop it, wait a minute, run again. Nothing sent.`);
}

/** After a run that stopped half way: this cast's pending joins and leaves come back out of the open round. */
async function takeBackOwn(r: Run, cast: string[]): Promise<void> {
  const id = await r.round();
  for (const n of cast) {
    const w = env.who(n);
    if (!(await env.hasPending(id, w.address))) continue;
    refusePersistent(w, "take back");
    const a = await r.act(n);
    const sent = await confirmed(await carefully(n, "take back", () => a.withdrawPending()));
    say(`${n}: took back what was pending in round ${id} (${sent.hash})`);
  }
}

const total: Plan = {};
for (const n of names) for (const [w, kinds] of Object.entries(SCENARIOS[n]!.plan)) total[w] = [...(total[w] ?? []), ...kinds];
// Whatever would stop the first run is found out here, while the hosted keeper still works: an existing run file, or
// somebody in the open round. While our house is seated that is always so, so the keeper has to be stopped by hand first.
if (d) {
  const first = SCENARIOS[names[0]!]!;
  const probe = openRun(first.file, first.title, d, first.cast, again);
  if (!takeBack) await probe.requireEmptyRound();
}
if (DRY || !d) await preflight(total);
await quiet();
for (const n of names) {
  const s = SCENARIOS[n]!;
  say(`\n--- ${n}`);
  const r = openRun(s.file, s.title, d as Deployment, s.cast, again);
  if (takeBack) await takeBackOwn(r, s.cast);
  await r.requireEmptyRound();
  await preflight(s.plan);
  await r.guarded(async () => r.save((await s.run(r)) || undefined));
}
say(`\n${recordedRuns().length} recorded runs`);
finish(names.map((n) => `Next: pnpm verify:run ${LOCAL ? "out/local-mock" : "evidence"}/runs/${SCENARIOS[n]!.file}-01.json --observer`).join("\n"));
