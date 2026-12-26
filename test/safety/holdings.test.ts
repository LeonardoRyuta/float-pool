// A seeded random test. FLOAT_SEED=<n> plays another set of sequences; a failure prints the seed and the steps.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { BaseError, ContractFunctionRevertedError, type Address, type Hex } from "viem";
import * as f from "../lib/harness.ts";

const { ana, ben, cy, dee, eli, stranger, pool, dollars, shares, vToken, DOLLAR, EVERYONE } = f;
const SEED = Number(process.env.FLOAT_SEED ?? 1);
const SEQUENCES = 200;
const STEPS = 12;
const PPM = 1_000_000n;

/** mulberry32 */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The error name if `settle` is refused for one of the reasons a rate move can give; any other failure is a bug. */
async function trySettle(net: f.Net): Promise<string | null> {
  try {
    await f.settle(net);
    return null;
  } catch (e) {
    const revert = e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;
    const name = revert?.data?.errorName;
    if (name === "RateMoved" || name === "VenusShortfall") return name;
    throw e;
  }
}

describe("safety", () => {
  beforeEach(f.reset); // the suites share one process and one chain

  it("claims never exceed holdings", async () => {
    const rnd = random(SEED);
    const below = (n: number) => Math.floor(rnd() * n);
    const pick = <T>(list: readonly T[]) => list[below(list.length)]!;

    // Everybody starts with private dollars and pool shares, so that every kind of step is possible from the first one.
    await f.fund(...EVERYONE);
    for (const m of EVERYONE) await f.join(m, 300n * DOLLAR);
    await f.fullRound(EVERYONE);

    // Encrypted amounts made up front, because encrypting is the slow part: dust, ordinary, and more than anybody has.
    const amount = () => [BigInt(1 + below(60)), BigInt(1 + below(250_000_000)), BigInt(1 + below(250_000_000)), BigInt(5_000_000_000 + below(1000))][below(4)]!;
    const sealed = new Map<string, (readonly [Hex, Hex])[]>();
    for (const m of EVERYONE)
      for (const token of [dollars, shares]) {
        const list = [];
        for (let i = 0; i < 20; i++) list.push(await f.encrypt(token, m, amount()));
        sealed.set(m + token, list);
      }
    const input = (token: Address, m: Address) => pick(sealed.get(m + token)!);

    let start = await f.provider.request({ method: "evm_snapshot" });
    const count: Record<string, number> = {};
    const did = (what: string) => (count[what] = (count[what] ?? 0) + 1);

    for (let n = 0; n < SEQUENCES; n++) {
      assert.ok(await f.provider.request({ method: "evm_revert", params: [start] }));
      start = await f.provider.request({ method: "evm_snapshot" });
      const trace: string[] = [];
      const step = async (what: string, run: () => Promise<unknown>) => {
        trace.push(what);
        await run();
        did(what);
        await f.assertSolvent(what);
      };
      const moveRate = async (ppm: number) => {
        const rate = await f.read<bigint>(vToken, "exchangeRateStored");
        await f.tx(stranger, vToken, "setExchangeRate", [(rate * (PPM + BigInt(ppm))) / PPM]);
      };
      const unpaid = new Map<bigint, { settled: boolean; members: Address[] }>();
      const payOut = async (id: bigint, most: number) => {
        const r = unpaid.get(id)!;
        for (const m of r.members.splice(0, most)) await step(r.settled ? "claim" : "rescue", () => (r.settled ? f.claim : f.rescue)(id, m));
        if (r.members.length === 0) unpaid.delete(id);
      };
      const playRound = async () => {
        const id = await f.read<bigint>(pool, "currentRound");
        const members = [...(await f.read<Address[]>(pool, "membersOf", [id]))];
        let net!: f.Net;
        await step("close", async () => (net = await f.close()));
        if (below(2)) await step("rate moves before settle", () => moveRate(below(81) - 40));
        const refused = await trySettle(net);
        did(refused ?? (net.redeem ? "settle: redeem" : "settle: supply"));
        trace.push(refused ?? "settle");
        await f.assertSolvent("settle");
        if (refused) await f.increaseTime(f.PARAMS.rescueDelay);
        unpaid.set(id, { settled: !refused, members });
        await payOut(id, 1 + below(members.length)); // the rest is paid later, across the next rounds
      };
      try {
        for (let i = 0; i < STEPS; i++) {
          const m = pick(EVERYONE);
          const open = await f.read<bigint>(pool, "currentRound");
          const members = await f.read<Address[]>(pool, "membersOf", [open]);
          const kind = below(100);
          if (members.length >= 3 && kind < 45) await playRound();
          else if (unpaid.size && kind < 50) await payOut(pick([...unpaid.keys()]), 1);
          else if (kind >= 94) await step("rate moves", () => moveRate(below(400) - 100));
          else if (kind >= 84) await step("pay", () => f.tx(m, shares, "confidentialTransfer", [pick(EVERYONE.filter((x) => x !== m)), ...input(shares, m)]));
          else if (members.length && kind >= 78) await step("take back", () => f.tx(pick(members), pool, "withdrawPending"));
          else if (kind >= 70) await step("leave with everything", () => f.leaveAll(m));
          else {
            const token = kind % 2 ? dollars : shares;
            await step(token === dollars ? "join" : "leave", () => f.tx(m, token, "confidentialTransferAndCall", [pool, ...input(token, m), "0x"]));
          }
        }
        for (const id of [...unpaid.keys()]) await payOut(id, EVERYONE.length);
      } catch (e) {
        throw new Error(`FLOAT_SEED=${SEED}, sequence ${n}: ${trace.join(", ")}`, { cause: e });
      }
    }
    console.log(`      ${SEQUENCES} sequences, seed ${SEED}: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    // Not a vacuous pass: every kind of step really happened, in both directions and with both ways out.
    for (const k of ["join", "leave", "leave with everything", "pay", "take back", "rate moves", "settle: supply", "settle: redeem", "RateMoved", "VenusShortfall", "claim", "rescue"])
      assert.ok((count[k] ?? 0) >= 10, `only ${count[k] ?? 0} of "${k}"`);
  });

  it("rounding favours the pool as a whole", async () => {
    for (const rate of [10_023_000_000n, 10_712_345_678n, 13_333_333_333n]) {
      await f.reset();
      await f.tx(stranger, vToken, "setExchangeRate", [rate * 10n ** 18n]);
      await f.fund(...EVERYONE);
      const sum = (list: bigint[]) => list.reduce((a, b) => a + b, 0n);
      const held = async (who: Address[]) => {
        const all = [];
        for (const m of who) all.push(await f.balance(m));
        return { dollars: sum(all.map((b) => b.dollars)), shares: sum(all.map((b) => b.shares)) };
      };
      // Ana puts in one amount; the other four split the same amount between them.
      const split = [1n, 33n, 777n, 100n * DOLLAR + 7n];
      const others = [ben, cy, dee, eli];
      const before = { whole: await held([ana]), parts: await held(others) };
      await f.join(ana, sum(split));
      for (const [i, m] of others.entries()) await f.join(m, split[i]!);
      const joined = await f.fullRound(EVERYONE);
      const whole = (await held([ana])).shares;
      const parts = (await held(others)).shares;
      assert.ok(parts <= whole, `splitting a join gained ${parts - whole} units`);
      assert.ok(whole <= f.convert(sum(split), joined.sharesPerDollar));

      // The way back: everything leaves, once whole and once in four parts.
      for (const m of EVERYONE) await f.leaveAll(m);
      await f.fullRound(EVERYONE);
      const after = { whole: await held([ana]), parts: await held(others) };
      assert.deepEqual([after.whole.shares, after.parts.shares], [0n, 0n]);
      assert.ok(after.parts.dollars <= after.whole.dollars + (before.parts.dollars - before.whole.dollars), "splitting an exit gained");
      // At an unchanged rate a round trip never pays more than it took, whole or split.
      assert.ok(after.whole.dollars < before.whole.dollars);
      assert.ok(after.parts.dollars < before.parts.dollars);
      // What the members lost to rounding and the buffer is still in the contracts, not gone.
      await f.assertSolvent("after the round trip");
    }
  });

  it("join above balance moves zero and the round still settles", async () => {
    await f.fund(ana, cy, dee);
    await f.join(ana, 5000n * DOLLAR); // she holds 1000
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    assert.deepEqual(await f.pending(1n, ana), { join: 0n, exit: 0n });
    const net = await f.fullRound([ana, cy, dee]);
    assert.deepEqual([net.supply, net.redeem], [290n * DOLLAR, 0n]);
    assert.equal((await f.round(1n)).state, 2);
    assert.deepEqual(await f.balance(ana), { dollars: 1000n * DOLLAR, shares: 0n });
    assert.equal((await f.balance(cy)).shares, f.convert(90n * DOLLAR, net.sharesPerDollar));
    await f.assertSolvent("after the round");
  });
});
