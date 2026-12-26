// Netting and settlement. Test titles name the invariants of the architecture.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { getAddress, keccak256, toHex } from "viem";
import * as f from "../lib/harness.ts";

const { ana, ben, cy, dee, eli, stranger, pool, dollars, shares, underlying, vToken, DOLLAR } = f;
const TRANSFER = keccak256(toHex("Transfer(address,address,uint256)"));
const transfers = (logs: any[], token: string) =>
  logs
    .filter((l) => getAddress(l.address) === token && l.topics[0] === TRANSFER)
    .map((l) => ({ from: getAddress(`0x${l.topics[1].slice(26)}`), to: getAddress(`0x${l.topics[2].slice(26)}`), value: BigInt(l.data) }));

describe("netted rounds", () => {
  beforeEach(f.reset);

  it("supply round: Venus receives exactly the decrypted net, proven to the real KMS verifier", async () => {
    await f.fourJoins();
    const net = await f.close();
    assert.deepEqual([net.supply, net.redeem], [550n * DOLLAR, 0n]);
    const receipt = await f.settle(net);
    assert.deepEqual(transfers(receipt.logs, underlying).filter((t) => t.to === vToken).map((t) => t.value), [550n * DOLLAR * f.DOLLAR_RAW]);
    for (const m of [ana, cy, dee, eli]) await f.claim(net.id, m);
    for (const [m, joined] of [[ana, 120n], [cy, 90n], [dee, 200n], [eli, 140n]] as const)
      assert.deepEqual(await f.balance(m), { dollars: (1000n - joined) * DOLLAR, shares: f.convert(joined * DOLLAR, net.sharesPerDollar) });
    await f.assertSolvent("after the claims");
  });

  it("netted round to a supply: only the difference between joins and the leaver reaches Venus", async () => {
    await f.fourJoins();
    await f.fullRound([ana, cy, dee, eli]);
    const paid = 79_900_000n;
    await f.pay(ana, ben, paid);
    await f.leaveAll(ben);
    await f.join(ana, 200n * DOLLAR);
    await f.join(cy, 100n * DOLLAR);
    const net = await f.close();
    const toBen = f.convert(paid, net.dollarsPerShare);
    assert.deepEqual([net.supply, net.redeem], [300n * DOLLAR - toBen, 0n]);
    const receipt = await f.settle(net);
    assert.deepEqual(transfers(receipt.logs, underlying).filter((t) => t.to === vToken).map((t) => t.value), [net.supply * f.DOLLAR_RAW]);
    for (const m of [ben, ana, cy]) await f.claim(net.id, m);
    assert.deepEqual(await f.balance(ben), { dollars: toBen, shares: 0n });
    await f.assertSolvent("after the netted round");
  });

  it("netted round to a redeem: only the excess of the leavers is redeemed from Venus", async () => {
    await f.fourJoins();
    await f.fullRound([ana, cy, dee, eli]);
    const exits = (await f.balance(dee)).shares + (await f.balance(eli)).shares;
    const deeShares = (await f.balance(dee)).shares;
    await f.leaveAll(dee);
    await f.leaveAll(eli);
    await f.join(cy, 100n * DOLLAR);
    const net = await f.close();
    assert.deepEqual([net.supply, net.redeem], [0n, exits - f.convert(100n * DOLLAR, net.sharesPerDollar)]);
    const receipt = await f.settle(net);
    const [event] = f.events(receipt.logs, "RoundSettled");
    assert.ok(event!.args.underlyingRedeemed > 0n);
    assert.equal(transfers(receipt.logs, underlying).find((t) => t.from === vToken)!.value, event!.args.underlyingRedeemed);
    for (const m of [dee, eli, cy]) await f.claim(net.id, m);
    assert.deepEqual(await f.balance(dee), { dollars: 800n * DOLLAR + f.convert(deeShares, net.dollarsPerShare), shares: 0n });
    await f.assertSolvent("after the redeem round");
  });

  it("solvency: both wrappers and the pool cover what they owe after every round, before and after every claim", async () => {
    await f.fourJoins();
    const play = async (members: `0x${string}`[]) => {
      const net = await f.close();
      await f.assertSolvent(`round ${net.id} closed`);
      await f.settle(net);
      await f.assertSolvent(`round ${net.id} settled`);
      for (const m of members) await f.claim(net.id, m);
      await f.assertSolvent(`round ${net.id} claimed`);
    };
    await play([ana, cy, dee, eli]);
    await f.leaveAll(ana);
    await f.join(cy, 100n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    await play([ana, cy, dee]);
    await f.leaveAll(dee);
    await f.join(ana, 120n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await play([dee, ana, cy]);
    for (const m of [ana, cy, eli]) await f.leaveAll(m);
    await play([ana, cy, eli]);
    for (const m of [ana, cy, dee, eli]) {
      const b = await f.balance(m);
      assert.equal(b.shares, 0n);
      assert.ok(1000n * DOLLAR - b.dollars < 50_000n, "four rounds cost a member less than five cents");
    }
  });

  it("settle needs a valid proof: wrong values, an empty proof and another round's proof are rejected", async () => {
    await f.fourJoins();
    const net = await f.close();
    await f.reverts(stranger, pool, "settle", [net.id, net.supply + 1n, 0n, net.proof], "KMSInvalidSigner");
    await f.reverts(stranger, pool, "settle", [net.id, 0n, net.supply, net.proof], "KMSInvalidSigner");
    await f.reverts(stranger, pool, "settle", [net.id, net.supply, 0n, "0x"], "EmptyDecryptionProof");
    await f.settle(net);
    await f.join(ana, 120n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    const next = await f.close();
    await f.reverts(stranger, pool, "settle", [next.id, net.supply, net.redeem, net.proof], "KMSInvalidSigner");
    await f.settle(next);
  });

  it("settle happens only before the deadline: TooLate afterwards", async () => {
    await f.fourJoins();
    const net = await f.close();
    await f.increaseTime(f.PARAMS.rescueDelay);
    await f.reverts(stranger, pool, "settle", f.settleArgs(net), "TooLate", [net.id]);
  });

  it("RateMoved: settle refuses a Venus rate above the buffer and rescue returns the exact amounts", async () => {
    await f.fourJoins();
    await f.fullRound([ana, cy, dee, eli]);
    await f.pay(ana, ben, 50n * DOLLAR);
    const before = [await f.balance(ben), await f.balance(ana), await f.balance(cy)];
    await f.leaveAll(ben);
    await f.join(ana, 200n * DOLLAR);
    await f.join(cy, 100n * DOLLAR);
    const net = await f.close();
    const atClose = (await f.round(net.id)).rateAtClose as bigint;
    const moved = (atClose * 1_000_021n) / 1_000_000n;
    await f.tx(stranger, vToken, "setExchangeRate", [moved]);
    await f.reverts(stranger, pool, "settle", f.settleArgs(net), "RateMoved", [atClose, moved]);
    await f.increaseTime(f.PARAMS.rescueDelay);
    for (const m of [ben, ana, cy]) await f.rescue(net.id, m);
    assert.deepEqual([await f.balance(ben), await f.balance(ana), await f.balance(cy)], before);
    await f.assertSolvent("after a rescue");
  });

  it("RateMoved boundary: a rise equal to the buffer still settles and stays solvent", async () => {
    await f.fourJoins();
    const net = await f.close();
    const atClose = (await f.round(net.id)).rateAtClose as bigint;
    await f.tx(stranger, vToken, "setExchangeRate", [(atClose * 1_000_020n) / 1_000_000n]);
    await f.settle(net);
    for (const m of [ana, cy, dee, eli]) await f.claim(net.id, m);
    await f.assertSolvent("settled at the edge of the buffer");
  });

  it("Venus paying less than the pinned rate reverts VenusShortfall, so members are never short", async () => {
    await f.fourJoins();
    const net = await f.close();
    await f.tx(stranger, vToken, "setFeePpm", [100n]);
    const minted = (net.supply * f.DOLLAR_RAW * 10n ** 18n) / ((await f.round(net.id)).rateAtClose as bigint);
    const received = (minted * 999_900n) / 1_000_000n / f.SHARE_RAW;
    await f.reverts(stranger, pool, "settle", f.settleArgs(net), "VenusShortfall", [received, f.convert(net.supply, net.sharesPerDollar)]);
    assert.equal((await f.round(net.id)).state, 1);
  });

  it("a Venus error code reverts settle with VenusError and the round can still be rescued", async () => {
    await f.fourJoins();
    const net = await f.close();
    await f.tx(stranger, vToken, "setFailCode", [9n]);
    await f.reverts(stranger, pool, "settle", f.settleArgs(net), "VenusError", [9n]);
    await f.increaseTime(f.PARAMS.rescueDelay);
    await f.rescue(net.id, ana);
    assert.deepEqual(await f.balance(ana), { dollars: 1000n * DOLLAR, shares: 0n });
  });
});
