// Membership, take-back, single payment of a pending amount, access rights and breadcrumbs.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { parseAbi, zeroHash, type Hex } from "viem";
import * as f from "../lib/harness.ts";

const { ana, ben, cy, dee, eli, stranger, deployer, pool, dollars, shares, DOLLAR } = f;

describe("open round", () => {
  beforeEach(f.reset);

  it("close below three members reverts RoundHeld", async () => {
    await f.fund(ana, cy);
    await f.reverts(stranger, pool, "close", [], "RoundHeld", [0n, 3n]);
    await f.join(ana, 120n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await f.reverts(stranger, pool, "close", [], "RoundHeld", [2n, 3n]);
  });

  it("take back lowers the member count: three join, two take back, close reverts RoundHeld(1,3)", async () => {
    await f.fund(ana, cy, dee, eli);
    await f.join(ana, 120n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    await f.tx(ana, pool, "withdrawPending");
    await f.tx(cy, pool, "withdrawPending");
    await f.reverts(stranger, pool, "close", [], "RoundHeld", [1n, 3n]);
    assert.deepEqual(await f.read(pool, "membersOf", [1n]), [dee]);
    assert.equal((await f.balance(ana)).dollars, 1000n * DOLLAR);
    assert.equal((await f.balance(cy)).dollars, 1000n * DOLLAR);
    // The encrypted totals forgot the two as well.
    await f.join(eli, 140n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    assert.equal((await f.close()).supply, 430n * DOLLAR);
  });

  it("take back pays a pending amount once: the second take back reverts NothingPending", async () => {
    await f.fund(ana);
    await f.join(ana, 120n * DOLLAR);
    await f.tx(ana, pool, "withdrawPending");
    await f.reverts(ana, pool, "withdrawPending", [], "NothingPending", [1n]);
    assert.equal((await f.balance(ana)).dollars, 1000n * DOLLAR);
    assert.deepEqual(await f.pending(1n, ana), { join: 0n, exit: 0n });
  });

  it("take back returns both a pending join and a pending exit, exactly", async () => {
    await f.fourJoins();
    await f.fullRound([ana, cy, dee, eli]);
    const before = await f.balance(ana);
    await f.join(ana, 50n * DOLLAR);
    await f.leave(ana, 10n * DOLLAR);
    assert.deepEqual(await f.pending(2n, ana), { join: 50n * DOLLAR, exit: 10n * DOLLAR });
    await f.tx(ana, pool, "withdrawPending");
    assert.deepEqual(await f.balance(ana), before);
  });

  it("a member who joins again after a take back, twice, or also leaves is counted once", async () => {
    await f.fund(ana, cy, dee);
    await f.join(ana, 120n * DOLLAR);
    await f.tx(ana, pool, "withdrawPending");
    await f.join(ana, 100n * DOLLAR);
    await f.join(ana, 100n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await f.reverts(stranger, pool, "close", [], "RoundHeld", [2n, 3n]);
    await f.join(dee, 200n * DOLLAR);
    assert.deepEqual(await f.read(pool, "membersOf", [1n]), [ana, cy, dee]);
    assert.equal((await f.close()).supply, 490n * DOLLAR);
  });

  it("a join above the balance counts as zero", async () => {
    await f.fund(ana, cy, dee);
    await f.join(ana, 5000n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    assert.deepEqual(await f.pending(1n, ana), { join: 0n, exit: 0n });
    assert.equal((await f.close()).supply, 290n * DOLLAR);
    assert.deepEqual(await f.balance(ana), { dollars: 1000n * DOLLAR, shares: 0n });
  });

  it("only the two wrappers can report a transfer to the pool: OnlyToken for anyone else", async () => {
    await f.reverts(stranger, pool, "onConfidentialTransferReceived", [stranger, stranger, zeroHash, "0x"], "OnlyToken");
  });
});

describe("paid once, never both", () => {
  beforeEach(f.reset);

  it("a pending amount is claimed once; claim before settle, settle twice and rescue after settle revert WrongState", async () => {
    await f.fourJoins();
    await f.reverts(stranger, pool, "claim", [1n, ana], "WrongState", [1n, 0]);
    const net = await f.close();
    await f.reverts(stranger, pool, "claim", [1n, ana], "WrongState", [1n, 1]);
    await f.settle(net);
    await f.reverts(stranger, pool, "settle", f.settleArgs(net), "WrongState", [1n, 2]);
    await f.claim(1n, ana);
    const paid = await f.balance(ana);
    assert.equal((await f.claim(1n, ana)).logs.length, 0);
    assert.deepEqual(await f.balance(ana), paid);
    await f.increaseTime(f.PARAMS.rescueDelay);
    await f.reverts(stranger, pool, "rescue", [1n, ana], "WrongState", [1n, 2]);
  });

  it("rescue only after the deadline: TooEarly before it, one payment after it, and no settle or claim", async () => {
    await f.fourJoins();
    const net = await f.close();
    await f.increaseTime(f.PARAMS.rescueDelay - 60);
    await f.reverts(stranger, pool, "rescue", [1n, ana], "TooEarly", [1n]);
    await f.increaseTime(60);
    await f.rescue(1n, ana);
    assert.deepEqual(await f.balance(ana), { dollars: 1000n * DOLLAR, shares: 0n });
    assert.equal((await f.rescue(1n, ana)).logs.length, 0);
    assert.equal((await f.balance(ana)).dollars, 1000n * DOLLAR);
    await f.reverts(stranger, pool, "claim", [1n, ana], "WrongState", [1n, 1]);
    await f.reverts(stranger, pool, "settle", f.settleArgs(net), "TooLate", [1n]);
  });
});

describe("who can do and read what", () => {
  beforeEach(f.reset);

  it("release can be called only by the pool, and the pool is set once, by the deployer", async () => {
    await f.reverts(stranger, dollars, "release", [1n], "OnlyPool");
    await f.reverts(deployer, shares, "release", [1n], "OnlyPool");
    await f.reverts(stranger, dollars, "setPool", [stranger], "OnlyDeployer");
    await f.reverts(deployer, dollars, "setPool", [stranger], "PoolAlreadySet");
  });

  it("only the member can user-decrypt a pending amount, the pool lets only itself use a round total and publishes only the net", async () => {
    await f.fourJoins();
    const [handle] = await f.read<[Hex, Hex]>(pool, "pendingOf", [1n, ana]);
    const own = await f.userDecrypt(handle, pool, ana);
    assert.equal(own, 120n * DOLLAR);
    await f.refusesReader(handle, pool, cy);
    await assert.rejects(f.fhevm.helpers.decryptPublicUint64({ euint64: handle }));
    const net = await f.close();
    const r = await f.round(net.id);
    assert.equal(await f.fhevm.helpers.decryptPublicUint64({ euint64: r.netSupplyHandle }), 550n * DOLLAR);
    await assert.rejects(f.fhevm.helpers.decryptPublicUint64({ euint64: handle }));
  });

  it("sender and receiver can decrypt a payment, a third member cannot, and the pool is untouched", async () => {
    await f.fourJoins();
    await f.fullRound([ana, cy, dee, eli]);
    const poolBefore = await f.balance(pool);
    const receipt = await f.pay(ana, ben, 80n * DOLLAR);
    const [, from, handle] = await f.read<[bigint, string, Hex]>(shares, "lastReceived", [ben]);
    assert.equal(from, ana);
    for (const user of [ana, ben])
      assert.equal(await f.userDecrypt(handle, shares, user), 80n * DOLLAR);
    await f.refusesReader(handle, shares, cy);
    assert.equal((await f.balance(ben)).shares, 80n * DOLLAR);
    assert.deepEqual(await f.balance(pool), poolBefore);
    assert.ok(receipt.logs.length > 0);
  });

  it("breadcrumbs hold block numbers and kinds, survive the claim, and pool transfers never overwrite a payment", async () => {
    await f.fund(ana, cy, dee);
    const joined = await f.join(ana, 120n * DOLLAR);
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    assert.deepEqual(await f.read(pool, "memberInfo", [1n, ana]), [1, joined.blockNumber, 0n]);
    await f.tx(stranger, pool, "close");
    const net = await f.decryptNet(1n);
    const settled = await f.settle(net);
    const claimed = await f.claim(1n, ana);
    await f.claim(1n, cy);
    const r = await f.round(1n);
    assert.ok(r.closedBlock > joined.blockNumber);
    assert.equal(r.settledBlock, settled.blockNumber);
    assert.deepEqual(await f.read(pool, "memberInfo", [1n, ana]), [1, joined.blockNumber, claimed.blockNumber]);
    const paid = await f.pay(ana, cy, 5n * DOLLAR);
    await f.leave(cy, 10n * DOLLAR);
    const [block, from] = await f.read<[bigint, string]>(shares, "lastReceived", [cy]);
    assert.deepEqual([block, from], [paid.blockNumber, ana]);
    const takenBack = await f.tx(cy, pool, "withdrawPending");
    assert.deepEqual(await f.read(pool, "memberInfo", [2n, cy]), [0, takenBack.blockNumber, 0n]);
  });

  it("cash out is a two-step unwrap with a proof, and the public counters record both directions", async () => {
    await f.fund(ana);
    assert.equal(await f.read(dollars, "publicIn", [ana]), 1000n * DOLLAR * f.DOLLAR_RAW);
    const amount = await f.encrypt(dollars, ana, 120n * DOLLAR);
    const unwrap = await f.tx(ana, dollars, "unwrap", [ana, ana, ...amount]);
    const [request] = f.events(unwrap.logs, "UnwrapRequested");
    const out = await f.fhevm.client.decryptPublicValuesWithSignatures({ encryptedValues: [request!.args.amount] });
    await f.reverts(stranger, dollars, "finalizeUnwrap", [request!.args.unwrapRequestId, 121n * DOLLAR, out.checkSignaturesArgs.decryptionProof], "KMSInvalidSigner");
    await f.tx(stranger, dollars, "finalizeUnwrap", [request!.args.unwrapRequestId, 120n * DOLLAR, out.checkSignaturesArgs.decryptionProof]);
    const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
    assert.equal(await f.pc.readContract({ address: f.underlying, abi: erc20, functionName: "balanceOf", args: [ana] }), 120n * DOLLAR * f.DOLLAR_RAW);
    assert.equal(await f.read(dollars, "publicOut", [ana]), 120n * DOLLAR * f.DOLLAR_RAW);
    assert.equal((await f.balance(ana)).dollars, 880n * DOLLAR);
  });

  // docs/PRIVACY.md, "Can you do without a round?", rests on this test.
  it("vU supplied at Venus alone can be wrapped and paid with sealed, without a round; the way in is public", async () => {
    const erc20 = parseAbi(["function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)", "function mint(uint256) returns (uint256)", "function faucet(uint256)"]);
    const send = async (address: typeof ana, functionName: "approve" | "mint" | "faucet", args: readonly unknown[]) => {
      const wc = f.wallets.find((w) => w.account.address.toLowerCase() === ana.toLowerCase())!;
      await f.pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address, abi: erc20, functionName, args } as never), pollingInterval: 20 });
    };
    const raw = 100n * DOLLAR * f.DOLLAR_RAW;
    await send(f.underlying, "faucet", [raw]);
    await send(f.underlying, "approve", [f.vToken, raw]);
    await send(f.vToken, "mint", [raw]);
    const vU = await f.pc.readContract({ address: f.vToken, abi: erc20, functionName: "balanceOf", args: [ana] });
    await send(f.vToken, "approve", [shares, vU]);
    await f.tx(ana, shares, "wrap", [ana, vU]);
    const mine = (await f.balance(ana)).shares;
    assert.equal(mine, vU / f.SHARE_RAW);
    assert.ok((await f.read<bigint>(shares, "publicIn", [ana])) > 0n, "what was wrapped is public");
    await f.pay(ana, ben, 10n * DOLLAR);
    assert.equal((await f.balance(ben)).shares, 10n * DOLLAR);
    assert.equal((await f.balance(ana)).shares, mine - 10n * DOLLAR);
    assert.equal(await f.read(pool, "currentRound"), 1n, "no round was needed");
  });
});
