// What happens when Venus says no, who holds power over the contracts, and what members can work out about each other.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { getAddress, type Address, type Hex } from "viem";
import { floatArtifact } from "../lib/deploy.ts";
import * as f from "../lib/harness.ts";

const { ana, ben, cy, dee, eli, stranger, deployer, pool, dollars, shares, underlying, vToken, DOLLAR } = f;

/** Every public and private balance that a settlement could touch. */
async function everything(members: Address[]) {
  const out: Record<string, unknown> = {};
  for (const token of [underlying, vToken])
    for (const who of [pool, dollars, shares, vToken]) out[`${token} of ${who}`] = await f.read<bigint>(token, "balanceOf", [who]);
  for (const m of [pool, ...members]) out[m] = await f.balance(m);
  for (const token of [dollars, shares]) out[`supply ${token}`] = await f.clear(await f.read<Hex>(token, "confidentialTotalSupply"));
  return out;
}

/** The settlement is really sent, with a fixed gas limit so that no estimate stops it, and must fail on chain. */
async function sendRefusedSettle(net: f.Net) {
  await f.reverts(stranger, pool, "settle", f.settleArgs(net), "VenusError", [3n]);
  const wc = f.wallets.find((w) => w.account.address.toLowerCase() === stranger.toLowerCase())!;
  await f.provider.request({ method: "evm_setAutomine", params: [false] });
  try {
    const hash = await wc.writeContract({ address: pool, abi: f.poolAbi, functionName: "settle", args: f.settleArgs(net), gas: 5_000_000n });
    await f.provider.request({ method: "evm_mine" });
    assert.equal((await f.pc.getTransactionReceipt({ hash })).status, "reverted");
  } finally {
    await f.provider.request({ method: "evm_setAutomine", params: [true] });
  }
}

type Balances = Awaited<ReturnType<typeof f.balance>>;
async function refusedThenRescued(net: f.Net, members: Address[], before: Balances[], poolBefore: Balances) {
  const closed = await everything(members);
  await f.tx(stranger, vToken, "setFailCode", [3n]);
  await sendRefusedSettle(net);
  assert.deepEqual(await everything(members), closed, "a refused settlement moved something");
  assert.equal((await f.round(net.id)).state, 1);
  await f.reverts(stranger, pool, "rescue", [net.id, members[0]], "TooEarly", [net.id]);
  await f.increaseTime(f.PARAMS.rescueDelay);
  for (const m of members) await f.rescue(net.id, m);
  for (const [i, m] of members.entries()) assert.deepEqual(await f.balance(m), before[i], "rescue returned another amount");
  assert.deepEqual(await f.balance(pool), poolBefore);
  await f.assertSolvent("after the rescue");
}

describe("safety", () => {
  beforeEach(f.reset);

  it("Venus refuses the supply: settle reverts VenusError, nothing moves, rescue after the deadline returns exact amounts", async () => {
    const members = [ana, cy, dee, eli];
    await f.fourJoins();
    const net = await f.close();
    assert.ok(net.supply > 0n);
    const before = members.map(() => ({ dollars: 1000n * DOLLAR, shares: 0n }));
    await refusedThenRescued(net, members, before, { dollars: 0n, shares: 0n });
  });

  it("Venus refuses the redeem: settle reverts VenusError, nothing moves, rescue after the deadline returns exact amounts", async () => {
    await f.fourJoins();
    await f.fullRound([ana, cy, dee, eli]);
    const members = [dee, eli, cy];
    const before = [];
    for (const m of members) before.push(await f.balance(m));
    const poolBefore = await f.balance(pool);
    await f.leaveAll(dee);
    await f.leaveAll(eli);
    await f.join(cy, 100n * DOLLAR);
    const net = await f.close();
    assert.ok(net.redeem > 0n);
    await refusedThenRescued(net, members, before, poolBefore);
  });

  it("no owner: the pool has no owner, no pause, no upgrade path, and release reverts for every caller but the pool", async () => {
    const writes = (name: "FloatPool" | "FloatWrapper") =>
      [...new Set(floatArtifact(name).abi.flatMap((x) => (x.type === "function" && !/view|pure/.test(x.stateMutability) ? [x.name] : [])))].sort();
    // The complete list of what anybody can call. Adding an admin function to either contract fails here.
    assert.deepEqual(writes("FloatPool"), ["claim", "close", "onConfidentialTransferReceived", "rescue", "settle", "withdrawPending"]);
    // The two "disclose" functions are OpenZeppelin's: a holder may publish an amount that holder can already decrypt.
    assert.deepEqual(writes("FloatWrapper"), [
      "confidentialTransfer", "confidentialTransferAndCall", "confidentialTransferFrom", "confidentialTransferFromAndCall",
      "discloseEncryptedAmount", "finalizeUnwrap", "onTransferReceived", "release", "requestDiscloseEncryptedAmount",
      "setOperator", "setPool", "unwrap", "wrap",
    ]);
    for (const at of [pool, dollars, shares]) {
      const found = opcodes((await f.pc.getCode({ address: at }))!);
      for (const [name, op] of [["DELEGATECALL", 0xf4], ["CALLCODE", 0xf2], ["SELFDESTRUCT", 0xff]] as const)
        assert.ok(!found.has(op), `${at} contains ${name}`);
    }
    await f.fourJoins(); // the wrappers hold money worth taking
    for (const token of [dollars, shares]) {
      for (const who of [deployer, ana, ben, cy, dee, eli, stranger, dollars, shares, underlying, vToken])
        await f.reverts(who, token, "release", [1n], "OnlyPool");
      await f.reverts(deployer, token, "setPool", [deployer], "PoolAlreadySet");
    }
  });

  it("two seats work out the third", async () => {
    await f.fund(ana, cy, dee);
    await f.join(ana, 123_456_789n);
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    const net = await f.close();
    const [target] = await f.read<[Hex, Hex]>(pool, "pendingOf", [1n, ana]);
    // Cy and Dee may not decrypt Ana's amount. They read their own two and the public net, and subtract.
    for (const who of [cy, dee]) await f.refusesReader(target, pool, who);
    let rest = net.supply;
    for (const who of [cy, dee]) {
      const [own] = await f.read<[Hex, Hex]>(pool, "pendingOf", [1n, who]);
      rest -= await f.userDecrypt(own, pool, who);
    }
    assert.equal(rest, 123_456_789n);
    assert.equal(await f.userDecrypt(target, pool, ana), rest);
  });

  it("close costs the same for 3, 5 and 10 members", async () => {
    const crowd = f.wallets.slice(1, 11).map((w) => getAddress(w.account.address));
    const costs: { members: number; leaver: boolean; units: number; depth: number }[] = [];
    for (const members of [3, 5, 10])
      for (const leaver of [false, true]) {
        await f.reset();
        const seats = crowd.slice(0, members);
        await f.fund(...seats);
        if (leaver) {
          for (const m of seats) await f.join(m, 50n * DOLLAR);
          await f.fullRound(seats);
          await f.leaveAll(seats[0]!);
          for (const m of seats.slice(1)) await f.join(m, 50n * DOLLAR);
        } else for (const m of seats) await f.join(m, 50n * DOLLAR);
        const receipt = await f.tx(stranger, pool, "close");
        const { globalHCU, maxHCUDepth } = await f.fhevm.computeTransactionHCU(receipt.transactionHash);
        costs.push({ members, leaver, units: globalHCU, depth: maxHCUDepth });
      }
    for (const c of costs) console.log(`      close, ${c.members} members, ${c.leaver ? "one leaves" : "all join"}: ${c.units} compute units, depth ${c.depth}`);
    for (const leaver of [false, true]) {
      const same = costs.filter((c) => c.leaver === leaver);
      assert.equal(new Set(same.map((c) => `${c.units}/${c.depth}`)).size, 1);
    }
    // Zama's limits per transaction, read from its contract on chain 97.
    for (const c of costs) assert.ok(c.units < 20_000_000 && c.depth < 5_000_000);
  });
});

/** The opcodes of a runtime, without push data and without the compiler's metadata at the end. */
function opcodes(code: Hex): Set<number> {
  const bytes = Buffer.from(code.slice(2), "hex");
  const end = bytes.length - 2 - bytes.readUInt16BE(bytes.length - 2);
  const found = new Set<number>();
  for (let i = 0; i < end; i++) {
    const op = bytes[i]!;
    found.add(op);
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
  }
  return found;
}
