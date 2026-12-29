// The parts of core that need a chain, on Zama's local mock stack: a node on its own port, started and stopped here.
// It needs the test/ package and `pnpm compile`, which `test/safety/chain.ts` uses to deploy.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, parseEventLogs, type PublicClient } from "viem";
import { hardhat } from "viem/chains";
import { abis, actions, dollarsToShares, exchangeRate, letRead, publicExit, readAccessList, readBalanceOf, readPermission, readSealProof, recentRoundTimes, sharesToDollars, stopReading, type Address, type Deployment, type Hash, type ZamaClient } from "../src/index.js";
import { createLocalZama } from "../src/local.js";

const DOLLAR = 1_000_000n;
let node: ChildProcess;
let rpcUrl: string;
let pc: PublicClient;
let d: Deployment;
let accounts: Address[];
const clients: ZamaClient[] = [];

async function freePort() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const { port } = s.address() as AddressInfo;
  s.close();
  await once(s, "close");
  return port;
}

async function as(i: number) {
  const wc = createWalletClient({ account: accounts[i]!, chain: hardhat, transport: http(rpcUrl) });
  const zama = await createLocalZama(wc, { rpcUrl });
  clients.push(zama);
  const ctx = { pc, wc, zama, d };
  return { ...actions(ctx), ctx, exit: publicExit(ctx), address: accounts[i]! };
}

describe("on the local mock chain", () => {
  before(async () => {
    assert.ok(existsSync(new URL("../../../contracts/out/FloatPool.json", import.meta.url)), "run `pnpm compile` first");
    const port = await freePort();
    rpcUrl = `http://127.0.0.1:${port}`;
    const cwd = fileURLToPath(new URL("../../../test/", import.meta.url));
    node = spawn(process.execPath, ["hh.mjs", "run", "safety/chain.ts"], { cwd, env: { ...process.env, FLOAT_TEST_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    const ready = await new Promise<string>((done, fail) => {
      const read = (chunk: Buffer) => {
        output += chunk;
        const line = /^READY (.*)$/m.exec(output);
        if (line && output.indexOf("\n", line.index) !== -1) done(line[1]!);
      };
      node.stdout!.on("data", read);
      node.stderr!.on("data", read);
      node.on("exit", () => fail(new Error(`the local chain stopped:\n${output}`)));
      // A script that failed after its node had started keeps running, so its exit alone does not tell.
      setTimeout(() => { node.kill(); fail(new Error(`the local chain was not ready after 3 minutes.\n${output}`)); }, 180_000).unref();
    });
    ({ deployment: d, accounts } = JSON.parse(ready));
    pc = createPublicClient({ chain: hardhat, transport: http(rpcUrl), pollingInterval: 50 }) as PublicClient;
  });
  after(() => {
    for (const c of clients) c.close();
    node?.kill();
  });

  it("readSealProof, recentRoundTimes and publicExit", async (t) => {
    const [keeper, ana, cy, dee] = [await as(0), await as(1), await as(2), await as(3)];
    const others = accounts;

    await t.test("recentRoundTimes is all zero before the first round", async () => {
      assert.deepEqual(await recentRoundTimes(pc, d, 20), { count: 0, medianSeconds: 0, worstSeconds: 0, unsettled: 0, unsettledIds: [] });
    });

    await ana.addToPool(120n * DOLLAR);
    await cy.addToPool(90n * DOLLAR);
    await dee.addToPool(200n * DOLLAR);
    await t.test("readSealProof while the round is open: joins sealed, no exits, no net yet", async () => {
      const p = await readSealProof(pc, d, 1, others);
      assert.deepEqual(p.joinTotal, { publiclyDecryptable: false, allowedToPool: true, allowedToOthers: [] });
      assert.equal(p.exitTotal.empty, true);
      assert.equal(p.net.publiclyDecryptable, false);
    });
    await keeper.finishRound();

    await ana.leave("all"); // one leaver, as in the demo
    await cy.join(100n * DOLLAR);
    await dee.join(200n * DOLLAR);
    await keeper.close();
    await t.test("readSealProof after close: both totals not publicly decryptable, the net publicly decryptable", async () => {
      const sealed = { publiclyDecryptable: false, allowedToPool: true, allowedToOthers: [] };
      assert.deepEqual(await readSealProof(pc, d, 2, others), { joinTotal: sealed, exitTotal: sealed, net: { publiclyDecryptable: true } });
    });

    await t.test("recentRoundTimes counts settled and unsettled rounds from chain time", async () => {
      const waiting = await recentRoundTimes(pc, d, 20);
      assert.deepEqual([waiting.count, waiting.unsettled, waiting.unsettledIds], [1, 1, [2]]);
      await pc.request({ method: "evm_increaseTime", params: [90] } as never);
      await keeper.finishRound();
      const all = await recentRoundTimes(pc, d, 20);
      assert.deepEqual([all.count, all.unsettled], [2, 0]);
      assert.ok(all.worstSeconds >= 90 && all.worstSeconds < 200, `worst ${all.worstSeconds}`);
      assert.ok(all.medianSeconds < all.worstSeconds);
      assert.equal((await recentRoundTimes(pc, d, 1)).medianSeconds, all.worstSeconds);
    });

    await t.test("publicExit: a lone holder turns part of the share, then the rest, into public dollars", async () => {
      const publicDollars = async () => ((await pc.readContract({ address: d.underlying, abi: abis.erc20, functionName: "balanceOf", args: [dee.address] })) as bigint) / 10n ** 12n;
      const rate = await exchangeRate(pc, d.vToken);
      const start = await publicDollars();
      const { shareUnits } = await dee.balances();
      const part = dollarsToShares(50n * DOLLAR, rate);
      await assert.rejects(dee.exit.request(shareUnits + 1n), /more than the pool balance/);
      await assert.rejects(dee.exit.redeem(), /holds no Venus deposit tokens/);

      const first = await dee.exit.request(part);
      await dee.exit.finalize(first.requestId);
      await assert.rejects(dee.exit.finalize(first.requestId), /unknown or already finished/);
      await dee.exit.redeem();
      assert.equal(await publicDollars(), start + sharesToDollars(part, rate));
      assert.equal((await dee.balances()).shareUnits, shareUnits - part);

      const rest = await dee.exit.request("all");
      await dee.exit.finalize(rest.requestId);
      await dee.exit.redeem();
      assert.equal((await dee.balances()).shareUnits, 0n);
      assert.ok((await publicDollars()) > start + 390n * DOLLAR);
      // No round was needed and nobody else moved.
      assert.deepEqual(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "membersOf", args: [3n] }), []);
    });

    await t.test("publicExit: a code returned by Venus is an error, not a silent success", async () => {
      const { requestId } = await cy.exit.request("all");
      await cy.exit.finalize(requestId);
      const wc = createWalletClient({ account: accounts[0]!, chain: hardhat, transport: http(rpcUrl) });
      const abi = [{ type: "function", name: "setFailCode", inputs: [{ type: "uint256" }], outputs: [], stateMutability: "nonpayable" }] as const;
      const set = async (code: bigint) => pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: d.vToken, abi, functionName: "setFailCode", args: [code] }) });
      await set(14n);
      await assert.rejects(cy.exit.redeem(), /refused the redeem with code 14/);
      await set(0n);
      await cy.exit.redeem();
    });
  });

  // The exact extent of a permission, over every sealed amount this wallet has had a part in. docs/PRIVACY.md and the page say
  // what this test finds; if it changes, so must they.
  it("what a permission covers: everything sealed at the share contract, old and new, and a waiting exit; no private dollars and no waiting join", async () => {
    const [owner, reader, payee, third, accountant] = [await as(1), await as(0), await as(2), await as(3), await as(4)];
    const opens = (handle: Hash, contract: Address, by = reader, of = owner) =>
      by.ctx.zama.decryptFor(of.address, handle, contract).then((v) => v as bigint | null, (e: Error) => {
        assert.match(`${e.message} ${(e.cause as Error)?.message}`, /No active delegation|not (allowed|authorized|delegated)|denied|permission/i);
        return null;
      });
    const amounts = async (token: Address) =>
      (await pc.getContractEvents({ address: token, abi: abis.wrapper, eventName: "ConfidentialTransfer", fromBlock: 0n }))
        .filter((e) => [e.args.from, e.args.to].includes(owner.address)).map((e) => e.args.amount!);
    const lastOf = async (token: Address) => (await amounts(token)).at(-1)!;
    const shareBalance = () => pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [owner.address] });

    for (const [who, dollars] of [[owner, 100n], [payee, 90n], [third, 80n]] as const) await who.addToPool(dollars * DOLLAR);
    await owner.finishRound();
    const [oldBalance, oldUnits] = [await shareBalance(), (await owner.balances()).shareUnits];
    const paid = await owner.pay(payee.address, 11n * DOLLAR); // so that the balance above is an earlier one

    await letRead(owner.ctx, reader.address, 7);
    assert.equal(await opens(oldBalance, d.shares), oldUnits, "a balance from before the permission");

    // An exit that waits in the open round: closed to the reader at the pool, open where it was sent from.
    await owner.leave(5_000_000n);
    const exit = await lastOf(d.shares);
    const round = await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" });
    const [, waitingExit] = await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [round, owner.address] });
    assert.equal((await owner.pendingAmounts(Number(round))).exitShareUnits, 5_000_000n);
    const sentShares = await amounts(d.shares);
    const found = await Promise.all(sentShares.map((h) => opens(h, d.shares)));
    assert.ok(found.includes(5_000_000n), "the waiting exit");
    assert.ok(exit && !found.includes(null), `every amount moved at the share contract opens: ${found}`);
    for (const contract of [d.pool, d.shares, d.dollars]) assert.equal(await opens(waitingExit, contract), null, "the pool's own copy");

    // A join that waits stays closed, by every contract. Its pay-out in shares opens.
    await owner.join(37n * DOLLAR);
    const [waitingJoin] = await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [round, owner.address] });
    const dollarBalance = await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [owner.address] });
    const dollarsMoved = await amounts(d.dollars);
    assert.ok(dollarsMoved.length >= 2);
    for (const handle of [waitingJoin, dollarBalance, ...dollarsMoved])
      for (const contract of [d.dollars, d.shares, d.pool]) assert.equal(await opens(handle, contract), null, "private dollars and a waiting join");
    for (const who of [payee, third]) await who.addToPool(20n * DOLLAR);
    await owner.finishRound();
    const payout = await opens(await lastOf(d.shares), d.shares);
    const rate = await exchangeRate(pc, d.vToken);
    const worth = sharesToDollars(payout!, rate);
    assert.ok(worth > 36_990_000n && worth <= 37n * DOLLAR, `the join can be worked out from its pay-out: ${worth}`);

    // docs/PRIVACY.md says so, in the words of the page (e2e/specs/reader.spec.ts has the page's).
    const doc = readFileSync(new URL("../../../docs/PRIVACY.md", import.meta.url), "utf8");
    assert.match(doc, /what you leave with, also while that waits in a round, and what a round pays you in shares/);
    assert.match(doc, /It does not open your private dollars, or a join while it waits\./);

    // The other side of a payment can let somebody in as well: no permission from the payer is needed.
    await letRead(payee.ctx, accountant.address, 7);
    const payment = parseEventLogs({ abi: abis.wrapper, eventName: "ConfidentialTransfer", logs: (await pc.getTransactionReceipt({ hash: paid.hash })).logs })[0]!.args.amount;
    assert.equal((await readPermission(pc, d, owner.address, accountant.address)).active, false);
    assert.equal(await opens(payment, d.shares, accountant, payee), await owner.transferAmount(paid.hash));
    // And the access list says so for this one amount, in the reading behind "Who can open this?".
    const list = await readAccessList(pc, payment, [reader.address, accountant.address, third.address], 0, { parties: [owner.address, payee.address], contract: d.shares });
    assert.deepEqual([list.allowed, list.letIn], [[false, false, false], [[owner.address], [payee.address], []]]);
    await stopReading(owner.ctx, reader.address);
    assert.deepEqual((await readAccessList(pc, payment, [reader.address], 0, { parties: [owner.address, payee.address], contract: d.shares })).letIn, [[]]);
  });

  // Nothing is stubbed: the mock's verifier contract asks the mock access list about the permission, as Zama's network does.
  // That Zama's own network answers the same way is shown on BSC testnet, not here (docs/PRIVACY.md).
  it("a second reader opens the balance and the payments, for as long as the permission runs", async () => {
    const [owner, reader, payee, stranger] = [await as(3), await as(4), await as(1), await as(5)];
    const read = (who: typeof reader, handle: Hash) => who.ctx.zama.decryptFor(owner.address, handle, d.shares);
    const balance = (who = reader) => readBalanceOf(pc, who.ctx.zama, d, owner.address);
    const amountOf = async (hash: Hash) =>
      parseEventLogs({ abi: abis.wrapper, eventName: "ConfidentialTransfer", logs: (await pc.getTransactionReceipt({ hash })).logs })[0]!.args.amount;

    for (const [who, dollars] of [[owner, 100n], [payee, 90n], [stranger, 80n]] as const) await who.addToPool(dollars * DOLLAR);
    await owner.finishRound();
    const paid = await owner.pay(payee.address, 10n * DOLLAR);
    const got = await payee.pay(owner.address, 3n * DOLLAR);
    const own = await owner.balances();

    assert.deepEqual(await readPermission(pc, d, owner.address, reader.address), { ends: 0, active: false, everywhere: false });
    await assert.rejects(balance(), /No active delegation/);

    const { gasUsed } = await letRead(owner.ctx, reader.address, 7);
    const { timestamp } = await pc.getBlock();
    const p = await readPermission(pc, d, owner.address, reader.address);
    assert.ok(p.active && !p.everywhere && Math.abs(p.ends - Number(timestamp) - 7 * 86_400) < 60, JSON.stringify(p));
    assert.ok(gasUsed < 100_000n, `${gasUsed} gas`);
    assert.deepEqual(await balance(), { shareUnits: own.shareUnits, dollarUnits: own.poolBalanceDollarUnits });
    // Both directions of a payment, so also what the other side sent or got.
    assert.equal(await read(reader, await amountOf(paid.hash)), await owner.transferAmount(paid.hash));
    assert.equal(await read(reader, await amountOf(got.hash)), await payee.transferAmount(got.hash));
    // A balance written after the permission is covered too.
    await owner.pay(payee.address, DOLLAR);
    assert.equal((await balance())!.shareUnits, (await owner.balances()).shareUnits);

    // Nobody else, not the other way round, and no other contract.
    await assert.rejects(balance(stranger), /No active delegation/);
    assert.equal((await readPermission(pc, d, reader.address, owner.address)).active, false);
    const dollars = await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [owner.address] });
    await assert.rejects(reader.ctx.zama.decryptFor(owner.address, dollars, d.dollars), /No active delegation/);

    await stopReading(owner.ctx, reader.address);
    assert.deepEqual(await readPermission(pc, d, owner.address, reader.address), { ends: 0, active: false, everywhere: false });
    await assert.rejects(balance(), /No active delegation/);
    await assert.rejects(stopReading(owner.ctx, reader.address), /NotDelegatedYet/);
    await assert.rejects(letRead(owner.ctx, owner.address, 7), /SenderCannotBeDelegate/);

    // It ends by itself. Last, because it moves the chain's clock.
    await letRead(owner.ctx, reader.address, 7);
    assert.equal((await balance())!.shareUnits, (await owner.balances()).shareUnits);
    await pc.request({ method: "evm_increaseTime", params: [7 * 86_400 + 60] } as never);
    await pc.request({ method: "evm_mine", params: [] } as never);
    const ended = await readPermission(pc, d, owner.address, reader.address);
    assert.ok(!ended.active && ended.ends > 0);
    await assert.rejects(balance(), /has expired/);
  });
});
