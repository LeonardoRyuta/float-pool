// One recorded run: the cast's actions, each written down as an evidence step the moment it is mined.
import { join as pathJoin } from "node:path";
import {
  abis, actions, exchangeRate, formatDollars, publicExit, readRound, sharesToDollars, startRun,
  type Address, type Deployment, type EvidenceRun, type EvidenceStep, type Hash, type Sent, type ZamaClient,
} from "@float/core";
import { maxUint256, parseEther, parseEventLogs } from "viem";
import { refusePersistent } from "./persistent.js";
import { carefully, confirmed, env, fail, LOCAL, outPath, problems, ROOT, runName, reason, say, send, writeText, zamaOf } from "./common.js";

export const DOLLAR = 1_000_000n;
const WRAP_RAW = parseEther("1000");
export type Act = ReturnType<typeof actions>;
type Timing = "encrypt" | "decryptReady" | "settle" | "claim" | "userDecrypt";

export const near = (a: bigint, b: bigint, tolerance = 10_000n) => a - b <= tolerance && b - a <= tolerance;

export function openRun(name: string, title: string, d: Deployment, cast: string[], again = false, file?: string) {
  const runId = file ? name : runName(name, again);
  // The run file has to name the wallets that really sent. On the mock chain that may be a stand-in key.
  const wallets = env.fixedWallets().filter((w) => cast.includes(w.name)).map((w) => {
    const { address } = env.who(w.name);
    if (!LOCAL && !env.sameAddress(address, w.address)) fail(`${w.name}.key gives ${address}, evidence/wallets.json says ${w.address}. Nothing sent.`);
    return { ...w, address };
  });
  const label = (n: string) => wallets.find((w) => w.name === n)?.label ?? fail(`"${n}" is not in this run's cast`);
  const rec = startRun(runId, title, d, wallets.map(({ label, address, team, role, persistent }) => ({
    label, address, ours: true as const, ...(team && { team }), ...(role && { role }), ...(persistent && { persistent }),
  })));
  const timings: Record<Timing, number[]> = { encrypt: [], decryptReady: [], settle: [], claim: [], userDecrypt: [] };

  const clock = async <T>(kind: Timing, work: () => Promise<T>): Promise<T> => {
    const started = Date.now();
    const result = await work();
    timings[kind].push(Date.now() - started);
    return result;
  };
  async function timed(n: string): Promise<ZamaClient> {
    const z = await zamaOf(n);
    return { ...z, encrypt64: (...a) => clock("encrypt", () => z.encrypt64(...a)), userDecrypt: (...a) => clock("userDecrypt", () => z.userDecrypt(...a)) };
  }
  const context = async (n: string) => ({ pc: env.pc, wc: env.who(n).wc, zama: await timed(n), d });
  const act = async (n: string): Promise<Act> => actions(await context(n));

  type Extra = Partial<Pick<EvidenceStep, "round" | "public" | "hidden" | "disclosedByUs" | "note" | "expectStatus" | "ms">>;
  function step(kind: EvidenceStep["kind"], n: string, sent: { hash: Hash; blockNumber: bigint; gasUsed: bigint; ms: number } | null, extra: Extra = {}) {
    const s = rec.step({
      kind, actor: label(n),
      ...(sent && { tx: sent.hash, block: Number(sent.blockNumber), gasUsed: String(sent.gasUsed), ms: sent.ms }),
      ...extra,
    });
    say(`${String(s.n).padStart(3)}. ${kind} ${label(n)}${s.round ? ` round ${s.round}` : ""}${sent ? `  ${sent.hash}  gas ${sent.gasUsed}` : ""}${s.ms ? `  ${s.ms} ms` : ""}`);
    return s;
  }
  /** Sends through the core library, safely retried, then recorded. */
  async function act1(kind: EvidenceStep["kind"], n: string, work: (a: Act) => Promise<Sent>, extra: Extra = {}): Promise<Sent> {
    const a = await act(n);
    const sent = await confirmed(await carefully(n, kind, () => work(a)));
    step(kind, n, sent, extra);
    return sent;
  }
  const check = (name: string, pass: boolean, detail: string) => {
    rec.check(name, pass, detail);
    say(`${pass ? "ok  " : "FAIL"} ${name}: ${detail}`);
  };

  const erc20 = (n: string, functionName: "balanceOf" | "allowance", a: readonly unknown[]) =>
    env.pc.readContract({ address: d.underlying, abi: abis.erc20, functionName, args: a } as never) as Promise<bigint>;
  const round = async () => (d.purpose === "spike" ? 0 : Number(await env.pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" })));

  /** Everyone who joins makes exactly 1,000 private, so that public figure says nothing. Ben never does. */
  async function makePrivate(n: string): Promise<void> {
    if (n === "ben") fail("Ben never joins and never makes anything private");
    const me = env.who(n).address;
    if ((await erc20(n, "balanceOf", [me])) < WRAP_RAW)
      await act1("faucet", n, (a) => a.getTestDollars(), { public: { faucetDollarUnits: String(1000n * DOLLAR) } });
    let note: string | undefined;
    if ((await erc20(n, "allowance", [me, d.dollars])) < WRAP_RAW)
      note = `approved the wrapper first in ${(await send(n, { address: d.underlying, abi: abis.erc20, functionName: "approve", args: [d.dollars, maxUint256] })).hash}`;
    const sent = await send(n, { address: d.dollars, abi: abis.wrapper, functionName: "wrap", args: [me, WRAP_RAW] });
    step("wrap", n, sent, { public: { wrappedDollarUnits: String(1000n * DOLLAR) }, ...(note && { note }) });
  }

  async function join(n: string, dollars: bigint): Promise<void> {
    if (n === "ben") fail("Ben never joins");
    if (dollars >= 1000n) fail("a wallet of ours joins with less than it made private");
    const id = await round();
    await act1("join", n, (a) => a.join(dollars * DOLLAR), {
      round: id, hidden: ["amount joined"], disclosedByUs: { joinDollarUnits: String(dollars * DOLLAR) },
    });
  }

  /** Leaves through the open round with everything. Returns what that is worth at the live rate. */
  async function leaveAll(n: string): Promise<bigint> {
    refusePersistent(env.who(n), "leave the pool with");
    const worth = (await balances(n, false)).poolBalanceDollarUnits;
    await act1("leave", n, (a) => a.leave("all"), {
      round: await round(), hidden: ["amount leaving"], disclosedByUs: { exitDollarUnits: String(worth) },
    });
    return worth;
  }

  async function balances(n: string, record = true, note?: string) {
    const a = await act(n);
    const started = Date.now();
    const b = await carefully(n, "read balance", () => a.balances());
    if (record)
      step("userDecrypt", n, null, {
        ms: Date.now() - started, hidden: ["pool balance", "private dollars"], ...(note && { note }),
        disclosedByUs: { poolBalanceDollarUnits: String(b.poolBalanceDollarUnits), privateDollarUnits: String(b.privateDollarUnits) },
      });
    return b;
  }

  async function pay(from: string, to: string, dollars: bigint): Promise<Sent> {
    return act1("pay", from, (a) => a.pay(env.who(to).address, dollars * DOLLAR), {
      public: { to: label(to) }, hidden: ["amount paid"], disclosedByUs: { payDollarUnits: String(dollars * DOLLAR) },
    });
  }

  async function close(): Promise<number> {
    const id = await round();
    const members = (await readRound(env.pc, d, id)).members.length;
    await act1("close", "deployer", (a) => a.close(), { round: id, public: { members: String(members) } });
    return id;
  }

  /** Decrypts the net, settles, pays everyone. Zama may stall for hours; keep asking until five minutes before the deadline. */
  async function settleAndClaim(id: number) {
    const a = await act("deployer");
    const { deadline } = await readRound(env.pc, d, id);
    const started = Date.now();
    let net: Awaited<ReturnType<Act["decryptNet"]>>;
    for (;;) {
      try {
        net = await a.decryptNet(id);
        break;
      } catch (error) {
        if (LOCAL || Number((await env.pc.getBlock()).timestamp) > deadline! - 300) throw error;
        say(`  the net is not decrypted after ${Math.round((Date.now() - started) / 1000)} s: ${env.short(error)} Asking again.`);
      }
    }
    timings.decryptReady.push(Date.now() - started);
    const redeem = net.netRedeem > 0n;
    const [key, amount] = redeem ? (["netRedeemShareUnits", net.netRedeem] as const) : (["netSupplyDollarUnits", net.netSupply] as const);
    step("decrypt", "deployer", null, { round: id, ms: Date.now() - started, public: { [key]: String(amount) }, hidden: ["join total", "exit total"] });

    const settled = await act1("settle", "deployer", (x) => x.settle(id, net), { round: id, public: { [key]: String(amount) } });
    timings.settle.push(settled.ms);
    const receipt = await env.pc.getTransactionReceipt({ hash: settled.hash });
    const event = parseEventLogs({ abi: abis.pool, eventName: "RoundSettled", logs: receipt.logs })[0]!;
    const view = await readRound(env.pc, d, id);
    // What we chose for this round in this run, without anything taken back.
    const steps = rec.run().steps.filter((s) => s.round === id);
    const moved = steps.reduce((sum, s) => sum + BigInt(s.disclosedByUs?.joinDollarUnits ?? 0) + BigInt(s.disclosedByUs?.exitDollarUnits ?? 0), 0n);
    rec.round({
      id, members: view.members, direction: amount === 0n ? "none" : redeem ? "redeem" : "supply",
      net: String(amount), unit: redeem ? "share" : "dollar", settleTx: settled.hash,
      venusAmountRaw: String(redeem ? event.args.underlyingRedeemed : net.netSupply * 10n ** 12n),
      movedTotalDisclosed: String(moved),
    });
    for (const member of view.members) {
      const who = wallets.find((w) => env.sameAddress(w.address, member))?.label ?? member;
      const paid = await act1("claim", "deployer", (x) => x.claim(id, member), { round: id, public: { member: who }, hidden: ["amount paid out"] });
      timings.claim.push(paid.ms);
    }
    return net;
  }

  /** A rescued round stays "closed" for good; it owes nothing once every member has been paid back. */
  async function owes(id: number): Promise<boolean> {
    const { state, members } = await readRound(env.pc, d, id);
    if (state !== "closed") return false;
    return (await Promise.all(members.map((m) => env.hasPending(id, m)))).some(Boolean);
  }

  /** Asserts, before anything is sent, that nobody is waiting in the round this run is about to use. */
  async function requireEmptyRound(): Promise<void> {
    const id = await round();
    const { members } = await readRound(env.pc, d, id);
    if (members.length === 0 && (id === 1 || !(await owes(id - 1)))) return;
    fail(
      members.length
        ? `round ${id} is not empty (${members.map((m) => env.fixedWallets().find((w) => env.sameAddress(w.address, m))?.label ?? m).join(", ")}). Stop the house keeper and take those back first. Nothing sent.`
        : `round ${id - 1} is closed but not settled: run \`pnpm keeper --once --no-house${LOCAL ? " --local" : ""}\` first. Nothing sent.`,
    );
  }

  const current = (notes?: string): EvidenceRun => {
    const run = rec.run(notes);
    if (!LOCAL) return run;
    const mark = "LOCAL MOCK (chain 31337), not a real run: no real encryption, no real market.";
    return { ...run, chainId: 31337 as 97, simulated: true as unknown as false, notes: notes ? `${mark} ${notes}` : mark };
  };

  /** Saves the run. One that failed a check, or a real one the chain id does not back, never reaches evidence/runs. */
  async function save(notes?: string): Promise<void> {
    const run = current(notes);
    const bad = problems(run);
    if (bad.length) fail(`run file not valid: ${bad.join("; ")}`);
    if ((await env.pc.getChainId()) !== Number(run.chainId)) fail("the RPC changed chain; run not saved");
    const failed = run.checks.filter((c) => !c.pass);
    const text = JSON.stringify(run, null, 2) + "\n";
    if (failed.length) {
      writeText(pathJoin(ROOT, "out", "failed", `${runId}.json`), text);
      fail(`${failed.length} check(s) failed: ${failed.map((c) => c.name).join("; ")}. Not saved as a run.`);
    }
    writeText(file ?? outPath("runs", `${runId}.json`), text);
  }

  /** Runs the body; if it stops half way, what was sent is kept in out/failed/ (never in evidence/). */
  async function guarded(body: () => Promise<void>): Promise<void> {
    try {
      await body();
    } catch (error) {
      writeText(pathJoin(ROOT, "out", "failed", `${runId}.json`), JSON.stringify(current("stopped half way"), null, 2) + "\n");
      console.error(reason(error));
      fail(`${runId} stopped half way. A closed round is finished (or, after its deadline, rescued) by \`pnpm keeper --once --no-house${LOCAL ? " --local" : ""}\`.`);
    }
  }

  return {
    d, runId, timings, step, act, act1, check, makePrivate, join, leaveAll, balances, pay, close, settleAndClaim, requireEmptyRound, save, guarded, current,
    round, exit: async (n: string) => publicExit(await context(n)), rounds: rec.round,
  };
}
export type Run = ReturnType<typeof openRun>;

export const publicInOf = (d: Deployment, who: Address) =>
  env.pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicIn", args: [who] }) as Promise<bigint>;

export async function liveWorth(d: Deployment, shareUnits: bigint): Promise<bigint> {
  return sharesToDollars(shareUnits, await exchangeRate(env.pc, d.vToken));
}

export const usd = formatDollars;

