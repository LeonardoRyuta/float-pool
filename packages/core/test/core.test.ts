import { whenClockAccepted } from "../src/zama.js";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  createPublicClient, createWalletClient, custom, decodeFunctionData, encodeErrorResult, encodeFunctionResult, multicall3Abi, toFunctionSelector, encodeEventTopics, encodeAbiParameters,
  encodeFunctionData, pad, toHex, TransactionReceiptNotFoundError, type PublicClient, type TransactionReceipt,
} from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import {
  NodeBehind, abis, actions, castFromRuns, disclosedKey, dollarsToShares, explainTx, findTx, formatDollars, getDeployment,
  movedVersusSeen, positionFromRun, readAccessList, readMember, readMemberKinds, readRound, readRoundTxs, sharesToDollars, startRun, txUrl, validateRun, verifyRun,
  type Address, type Deployment, type EvidenceRun, type EvidenceWallet, type Hash, type RoundView, type ZamaClient,
} from "../src/index.js";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hash;
const D: Deployment = {
  generation: 1, purpose: "main", label: "test", pool: addr(0x100), dollars: addr(0x200), shares: addr(0x300),
  underlying: addr(0x400), vToken: addr(0x500), deployBlock: 1, deployedAt: "2027-01-01T00:00:00Z",
  minMembers: 3, rescueDelay: 3600, bufferPpm: 20, verified: false,
};

// ---------------------------------------------------------------- maths

test("formatDollars rounds half up to two decimals", () => {
  assert.equal(formatDollars(119_997_600n), "120.00");
  assert.equal(formatDollars(129_999_000n), "130.00");
  assert.equal(formatDollars(119_994_999n), "119.99");
  assert.equal(formatDollars(5_000n), "0.01");
  assert.equal(formatDollars(4_999n), "0.00");
  assert.equal(formatDollars(0n), "0.00");
  assert.equal(formatDollars(-1_500_000n), "-1.50");
  assert.equal(formatDollars(-1n), "0.00");
});

test("share maths matches the pool's rate definition and never rounds up", () => {
  const rate = 10n ** 28n; // 1 share unit = 1 dollar unit
  assert.equal(sharesToDollars(80_000_000n, rate), 80_000_000n);
  assert.equal(dollarsToShares(80_000_000n, rate), 80_000_000n);
  const real = 200_000_000_000_000_000_000_000_000n; // raw U per raw vU, 1e18 scaled, as on a young market
  const shares = dollarsToShares(100_000_000n, real);
  assert.ok(sharesToDollars(shares, real) <= 100_000_000n);
  assert.ok(sharesToDollars(shares + 1n, real) >= 100_000_000n);
});

test("explorer links and missing deployments", () => {
  assert.equal(txUrl(hash(1)), `https://testnet.bscscan.com/tx/${hash(1)}`);
  assert.throws(() => getDeployment("rescue-demo", 31337), /no "rescue-demo" deployment/);
});

// ---------------------------------------------------------------- explorer cards

const f = fixture("settle-receipt");
const receiptOf = (logs: unknown[], status = "success") =>
  ({ status, transactionHash: hash(7), blockNumber: BigInt(f.blockNumber), logs }) as unknown as TransactionReceipt;
const receiptClient = (logs: unknown[]) => ({ getTransactionReceipt: async () => receiptOf(logs) }) as unknown as PublicClient;

test("explainTx: a settlement is one Venus row and three internal moves", async () => {
  const card = (await explainTx(receiptClient(f.logs), f.deployment, hash(7)))!;
  assert.equal(card.title, "Settlement of round 1");
  assert.equal(card.rows.length, 4);
  const venus = card.rows.filter((r) => r.role === "venus");
  assert.deepEqual(venus, [{ from: "Float pool", to: "Venus", amount: { kind: "clear", text: "550.00 U" }, role: "venus" }]);
  assert.equal(card.internalCount, 3);
});

test("explainTx: a join is sealed, and the encrypted zero handed back is internal", async () => {
  const card = (await explainTx(receiptClient(f.join), f.deployment, hash(7), { [f.people.ana]: "Ana" }))!;
  assert.equal(card.title, "Joined round 1");
  assert.deepEqual(card.rows.map((r) => [r.from, r.to, r.amount.kind, r.role]), [
    ["Ana", "Float pool", "sealed", "join"],
    ["Float pool", "Ana", "sealed", "internal"],
  ]);
});

test("explainTx: claim and payment", async () => {
  const claim = (await explainTx(receiptClient(f.claim), f.deployment, hash(7), { [f.people.ana]: "Ana" }))!;
  assert.equal(claim.title, "Paid out from round 1");
  assert.deepEqual(claim.rows.map((r) => [r.to, r.role, r.amount.kind]), [["Ana", "join", "sealed"]]);
  const pay = (await explainTx(receiptClient(f.pay), f.deployment, hash(7), { [f.people.ana]: "Ana", [f.people.cy]: "Cy" }))!;
  assert.equal(pay.title, "Payment");
  assert.deepEqual(pay.rows, [{ from: "Ana", to: "Cy", amount: { kind: "sealed" }, role: "payment" }]);
});

test("explainTx: only a sealed payment carries its handle, and it is the one in the event", async () => {
  const pay = (await explainTx(receiptClient(f.pay), f.deployment, hash(7)))!;
  const event = f.pay.find((l: any) => l.topics.length === 4 && l.address.toLowerCase() === f.deployment.shares.toLowerCase());
  assert.equal(pay.payment!.handle, event.topics[3]);
  assert.equal(pay.payment!.token.toLowerCase(), f.deployment.shares.toLowerCase());
  assert.deepEqual([pay.payment!.from, pay.payment!.to].map((a) => a.toLowerCase()), [f.people.ana, f.people.cy].map((a: string) => a.toLowerCase()));
  for (const logs of [f.logs, f.join, f.claim]) assert.equal((await explainTx(receiptClient(logs), f.deployment, hash(7)))!.payment, undefined);
  assert.equal((await explainTx({ getTransactionReceipt: async () => receiptOf([], "reverted") } as unknown as PublicClient, D, hash(1)))!.payment, undefined);
});

// ---------------------------------------------------------------- Zama's access list

test("readAccessList: one request to the node, answers in the order asked, with the block they are from", async () => {
  const [ana, cy] = [addr(0xa), addr(0xc)];
  const sent: string[] = [];
  // A real client: only the node is made up, and it answers Multicall3's aggregate3.
  const pc = createPublicClient({ chain: bscTestnet, transport: custom({
    request: async ({ method, params }) => {
      assert.equal(method, "eth_call");
      sent.push(params[0].to);
      const { args } = decodeFunctionData({ abi: multicall3Abi, data: params[0].data });
      const word = (v: bigint) => pad(toHex(v));
      const answers = (args![0] as unknown as { callData: Hash }[]).map(({ callData }) => {
        if (callData === toFunctionSelector("getBlockNumber()")) return word(500n);
        if (callData === toFunctionSelector("getCurrentBlockTimestamp()")) return word(1_800_000_000n);
        assert.ok(callData.includes(hash(9).slice(2)));
        return word(callData.startsWith(toFunctionSelector("persistAllowed(bytes32,address)")) && callData.endsWith(ana.slice(2)) ? 1n : 0n);
      });
      return encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: answers.map((returnData) => ({ success: true, returnData })) });
    },
  }) }) as PublicClient;
  const { acl, ...list } = await readAccessList(pc, hash(9), [cy, ana]);
  assert.deepEqual(list, { publiclyDecryptable: false, allowed: [false, true], block: 500, at: 1_800_000_000 });
  assert.match(acl, /^0x[0-9a-fA-F]{40}$/);
  assert.equal(sent.length, 1);
  // The same answers from before the amount existed are no answers.
  await assert.rejects(readAccessList(pc, hash(9), [ana], 501), (e) => e instanceof NodeBehind && e.block === 500 && e.since === 501);
  assert.deepEqual((await readAccessList(pc, hash(9), [ana], 500)).allowed, [true]);
});

test("readAccessList: a read that fails is an error, never a no", async () => {
  const silent = { chain: bscTestnet, multicall: async () => { throw new Error("no answer"); } } as unknown as PublicClient;
  await assert.rejects(readAccessList(silent, hash(9), [addr(1)]), /no answer/);
  // Without Multicall3 each address is asked by itself, at one block.
  const partly = {
    chain: { id: 31337 }, getBlock: async () => ({ number: 5n, timestamp: 6n }),
    readContract: async ({ args, blockNumber }: any) => {
      assert.equal(blockNumber, 5n);
      if (args[1] === addr(2)) throw new Error("no answer");
      return args[1] === addr(1);
    },
  } as unknown as PublicClient;
  assert.deepEqual((await readAccessList(partly, hash(9), [addr(1), addr(3)])).allowed, [true, false]);
  await assert.rejects(readAccessList(partly, hash(9), [addr(1), addr(2)]), /no answer/);
  await assert.rejects(readAccessList(partly, hash(9), [addr(1)], 6), NodeBehind);
});

test("explainTx: null without a receipt, and a reverted transaction says so", async () => {
  const missing = { getTransactionReceipt: async () => { throw new TransactionReceiptNotFoundError({ hash: hash(1) }); } } as unknown as PublicClient;
  assert.equal(await explainTx(missing, D, hash(1)), null);
  const reverted = { getTransactionReceipt: async () => receiptOf([], "reverted") } as unknown as PublicClient;
  assert.equal((await explainTx(reverted, D, hash(1)))!.title, "Reverted: nothing changed");
});

// ---------------------------------------------------------------- findTx and breadcrumbs

const blockFixture = fixture("block");
const blockClient = (transactions: unknown[]) =>
  ({
    getBlock: async () => ({ transactions }),
    getTransactionReceipt: async ({ hash: h }: { hash: Hash }) => ({ status: h === hash(2) ? "reverted" : "success" }),
  }) as unknown as PublicClient;

test("findTx picks a transaction of a real block by target, sender and selector", async () => {
  const pc = blockClient(blockFixture.transactions);
  const n = Number(blockFixture.number);
  for (const t of blockFixture.transactions) {
    const found = await findTx(pc, n, { to: t.to, from: t.from, selector: t.input.slice(0, 10) });
    const same = blockFixture.transactions.filter((x: any) => x.to === t.to && x.from === t.from && x.input.slice(0, 10) === t.input.slice(0, 10));
    assert.equal(found, same.at(-1).hash);
  }
  assert.equal(await findTx(pc, n, { to: addr(1) }), null);
});

test("findTx skips a reverted candidate and matches calldata arguments", async () => {
  const data = encodeFunctionData({ abi: abis.pool, functionName: "close" });
  const txs = [
    { hash: hash(1), from: addr(9), to: D.pool, input: data },
    { hash: hash(2), from: addr(9), to: D.pool, input: data },
  ];
  assert.equal(await findTx(blockClient(txs), 5, { to: D.pool, data }), hash(1));
  assert.equal(await findTx(blockClient(txs), 5, { to: D.pool, includes: [pad(addr(3))] }), null);
});

test("findTx falls back to a one-block eth_getLogs when the block is not served", async () => {
  const pc = { getBlock: async () => { throw new Error("pruned"); }, getTransactionReceipt: async () => ({ status: "success" }) } as unknown as PublicClient;
  const logsClient = {
    getLogs: async (q: any) => (assert.equal(q.fromBlock, q.toBlock), [{ transactionHash: hash(4) }, { transactionHash: hash(4) }]),
    getTransaction: async () => ({ hash: hash(4), from: addr(9), to: D.pool, input: "0x12345678" }),
  } as unknown as PublicClient;
  assert.equal(await findTx(pc, 5, { to: D.pool, selector: "0x12345678" }, { logsClient }), hash(4));
});

test("readMember and readRoundTxs follow the breadcrumbs", async () => {
  const me = addr(0xa);
  const join_ = encodeFunctionData({
    abi: abis.wrapper, functionName: "confidentialTransferAndCall", args: [D.pool, hash(1), "0x1234", "0x"],
  });
  const claim = encodeFunctionData({ abi: abis.pool, functionName: "claim", args: [1n, me] });
  const close = encodeFunctionData({ abi: abis.pool, functionName: "close" });
  const settle = encodeFunctionData({ abi: abis.pool, functionName: "settle", args: [1n, 5n, 0n, "0x01"] });
  const blocks: Record<string, unknown[]> = {
    "10": [{ hash: hash(10), from: me, to: D.dollars, input: join_ }],
    "20": [{ hash: hash(20), from: addr(2), to: D.pool, input: close }],
    "30": [{ hash: hash(30), from: addr(2), to: D.pool, input: settle }],
    "40": [{ hash: hash(40), from: addr(2), to: D.pool, input: claim }],
  };
  const round = {
    state: 2, members: 3, closedAt: 100n, deadline: 3700n, rateAtClose: 1n, sharesPerDollar: 1n, dollarsPerShare: 1n,
    netSupplyHandle: hash(1), netRedeemHandle: hash(2), netSupply: 5n, netRedeem: 0n, closedBlock: 20n, settledBlock: 30n,
  };
  const pc = {
    readContract: async ({ functionName }: { functionName: string }) =>
      functionName === "memberInfo" ? [1, 10n, 40n] : functionName === "rounds" ? round : [me],
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ transactions: blocks[String(blockNumber)] }),
  } as unknown as PublicClient;
  assert.deepEqual(await readMember(pc, D, 1, me), { joined: true, left: false, actionTx: hash(10), claimTx: hash(40) });
  assert.deepEqual(await readRoundTxs(pc, D, 1), { closeTx: hash(20), settleTx: hash(30) });
});

test("readMemberKinds asks one question and no block; readRound leaves a redeem's receipt out when told to", async () => {
  let kinds = 3;
  const asked: string[] = [];
  const round = {
    state: 2, members: 3, closedAt: 100n, deadline: 3700n, rateAtClose: 1n, sharesPerDollar: 1n, dollarsPerShare: 1n,
    netSupplyHandle: hash(1), netRedeemHandle: hash(2), netSupply: 0n, netRedeem: 5n, closedBlock: 20n, settledBlock: 30n,
  };
  const pc = {
    readContract: async ({ functionName }: { functionName: string }) => (asked.push(functionName), functionName === "memberInfo" ? [kinds, 10n, 0n] : functionName === "rounds" ? round : [addr(0xa)]),
    getBlock: async () => (asked.push("block"), { transactions: [] }),
  } as unknown as PublicClient;
  assert.deepEqual(await readMemberKinds(pc, D, 1, addr(0xa)), { joined: true, left: true, lastActionBlock: 10n, claimedBlock: 0n });
  kinds = 0; // took their part back
  assert.deepEqual(await readMemberKinds(pc, D, 1, addr(0xa)), { joined: false, left: false, lastActionBlock: 10n, claimedBlock: 0n });
  assert.deepEqual(asked, ["memberInfo", "memberInfo"]);
  asked.length = 0;
  assert.equal((await readRound(pc, D, 1, { receipt: false })).netRedeem, 5n);
  assert.deepEqual(asked.sort(), ["membersOf", "rounds"]);
  await readRound(pc, D, 1);
  assert.ok(asked.includes("block"));
});

// ---------------------------------------------------------------- canClose

function closingClient(revertData: `0x${string}` | null) {
  const transport = custom({
    async request({ method }) {
      if (method === "eth_call") {
        if (!revertData) return "0x";
        throw Object.assign(new Error("execution reverted"), { code: 3, data: revertData });
      }
      return toHex(97);
    },
  }, { retryCount: 0 });
  const account = privateKeyToAccount(generatePrivateKey()); // signs nothing here
  const pc = createPublicClient({ chain: bscTestnet, transport }) as PublicClient;
  const wc = createWalletClient({ account, chain: bscTestnet, transport });
  return actions({ pc, wc, zama: {} as ZamaClient, d: D });
}

test("canClose decodes RoundHeld into the member counts", async () => {
  const held = encodeErrorResult({ abi: abis.pool, errorName: "RoundHeld", args: [1n, 3n] });
  assert.deepEqual(await closingClient(held).canClose(), { ok: false, members: 1, minMembers: 3 });
  assert.deepEqual(await closingClient(null).canClose(), { ok: true });
});

test("canClose passes any other revert on", async () => {
  const other = encodeErrorResult({ abi: abis.pool, errorName: "OnlyToken" });
  await assert.rejects(closingClient(other).canClose(), /OnlyToken/);
});

// ---------------------------------------------------------------- evidence

const WALLETS: EvidenceWallet[] = [
  { label: "Ana", address: addr(0xa), team: "Team 1", ours: true },
  { label: "Cy", address: addr(0xc), ours: true },
  { label: "Ben", address: addr(0xb), ours: true },
];

function nettedRun(): EvidenceRun {
  const rec = startRun("netted-test", "fixture", D, WALLETS);
  const usd = (n: number) => String(BigInt(n) * 1_000_000n);
  rec.step({ kind: "join", actor: "Ana", round: 2, tx: hash(1), disclosedByUs: { joinDollarUnits: usd(200) } });
  rec.step({ kind: "join", actor: "Cy", round: 2, tx: hash(2), disclosedByUs: { joinDollarUnits: usd(100) } });
  rec.step({ kind: "leave", actor: "Ben", round: 2, tx: hash(3), disclosedByUs: { exitDollarUnits: usd(80) } });
  return rec.run();
}
const settledRound: RoundView = {
  id: 2, state: "settled", rescueOpen: false, members: [addr(0xb), addr(0xa), addr(0xc)],
  netSupply: 220_000_000n, netRedeem: 0n, dollarsPerShare: 1_000_000_000n,
};

test("movedVersusSeen: 380 moved, 220 seen, and it matches the chain", () => {
  const cast = castFromRuns([nettedRun()]);
  assert.equal(cast.labels[Object.keys(cast.labels)[0] as Address]!.label, "Ana");
  assert.deepEqual(movedVersusSeen(cast, D, settledRound), {
    movedDollarUnits: 380_000_000n, seenDollarUnits: 220_000_000n, matchesChain: true,
  });
});

test("movedVersusSeen: an altered amount or an undisclosed member does not match; nothing disclosed is null", () => {
  const cast = castFromRuns([nettedRun()]);
  const key = disclosedKey(D.pool, 2);
  const [first] = Object.keys(cast.disclosed[key]!.joins) as Address[];
  cast.disclosed[key]!.joins[first!] = "210000000";
  assert.equal(movedVersusSeen(cast, D, settledRound)!.matchesChain, false);
  const whole = castFromRuns([nettedRun()]);
  assert.equal(movedVersusSeen(whole, D, { ...settledRound, members: [...settledRound.members, addr(0xd)] })!.matchesChain, false);
  assert.equal(movedVersusSeen(whole, D, { ...settledRound, id: 3 }), null);
  assert.equal(movedVersusSeen(whole, D, { ...settledRound, state: "closed" }), null);
});

test("movedVersusSeen: a redeem shows what Venus paid, not the pinned member rate", () => {
  const rec = startRun("redeem", "fixture", D, WALLETS);
  rec.step({ kind: "leave", actor: "Ana", round: 5, disclosedByUs: { exitDollarUnits: "629990000" } });
  // Round 5 on BSC testnet: 629.987412 U in the receipt, 629.97 at the rate its members are paid at.
  const got = movedVersusSeen(castFromRuns([rec.run()]), D, {
    ...settledRound, id: 5, members: [addr(0xa)], netSupply: 0n, netRedeem: 629_184_788n, dollarsPerShare: 1_001_254_000n, venusPaidDollarUnits: 629_987_412n,
  });
  assert.equal(got!.seenDollarUnits, 629_987_412n);
  assert.equal(got!.matchesChain, true);
});

test("movedVersusSeen: without the receipt a redeem net is converted at the pinned rate", () => {
  const rec = startRun("redeem", "fixture", D, WALLETS);
  rec.step({ kind: "leave", actor: "Ana", round: 2, disclosedByUs: { exitDollarUnits: "300000000" } });
  rec.step({ kind: "join", actor: "Cy", round: 2, disclosedByUs: { joinDollarUnits: "100000000" } });
  const got = movedVersusSeen(castFromRuns([rec.run()]), D, {
    ...settledRound, members: [addr(0xa), addr(0xc)], netSupply: 0n, netRedeem: 160_000_000n, dollarsPerShare: 1_250_000_000n,
  });
  assert.deepEqual(got, { movedDollarUnits: 400_000_000n, seenDollarUnits: 200_000_000n, matchesChain: true });
});

test("positionFromRun: principal, date and join link; a take-back and a leave undo it", () => {
  const run = nettedRun();
  assert.deepEqual(positionFromRun(run, "Ana"), { principalDollarUnits: 200_000_000n, joinedAt: run.steps[0]!.at, joinTx: hash(1) });
  assert.equal(positionFromRun(run, "Ben"), null);
  run.steps.push({ ...run.steps[0]!, n: 4, round: 3, tx: hash(9) });
  run.steps.push({ ...run.steps[0]!, n: 5, round: 3, kind: "withdrawPending" });
  assert.equal(positionFromRun(run, "Ana")!.principalDollarUnits, 200_000_000n);
});

test("evidence schema: a recorded run is valid and saves; broken ones are refused", async () => {
  const run = nettedRun();
  assert.deepEqual(validateRun(run), []);
  assert.ok(validateRun({ ...run, chainId: 31337 }).length);
  assert.ok(validateRun({ ...run, simulated: true }).length);
  assert.ok(validateRun({ ...run, steps: [{ ...run.steps[0], actor: "Mallory" }] }).length);
  const dir = await mkdtemp(join(tmpdir(), "float-run-"));
  const rec = startRun("x", "t", D, WALLETS);
  rec.step({ kind: "faucet", actor: "Ana", tx: hash(1) });
  await rec.save(join(dir, "x.json"));
  assert.deepEqual(validateRun(JSON.parse(await readFile(join(dir, "x.json"), "utf8"))), []);
  rec.step({ kind: "faucet", actor: "Mallory" });
  await assert.rejects(rec.save(join(dir, "y.json")), /not saved/);
  await rm(dir, { recursive: true });
});

test("verifyRun: pass, fail only on a contradiction, not re-checked without a receipt", async () => {
  const transferTopics = (from: Address, to: Address) => encodeEventTopics({ abi: abis.erc20, eventName: "Transfer", args: { from, to } });
  const amount = (v: bigint) => encodeAbiParameters([{ type: "uint256" }], [v]);
  const settledLogs = (received: bigint) => [
    { address: D.underlying, topics: transferTopics(D.pool, D.vToken), data: amount(received) },
    {
      address: D.pool,
      topics: encodeEventTopics({ abi: abis.pool, eventName: "RoundSettled", args: { round: 2n } }),
      data: encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }, { type: "uint256" }, { type: "uint256" }], [220n, 0n, 1n, 0n]),
    },
  ];
  const rec = startRun("v", "t", D, WALLETS);
  rec.step({ kind: "settle", actor: "Ana", round: 2, tx: hash(1) });
  rec.step({ kind: "decrypt", actor: "Ana" });
  rec.step({ kind: "close", actor: "Ana", tx: hash(2) });
  const client = (received: bigint) =>
    ({
      getChainId: async () => 97,
      getTransaction: async () => ({ from: addr(0xa), to: D.pool }),
      getTransactionReceipt: async ({ hash: h }: { hash: Hash }) => {
        if (h === hash(2)) throw new TransactionReceiptNotFoundError({ hash: h });
        return { status: "success", logs: settledLogs(received) };
      },
    }) as unknown as PublicClient;
  const good = await verifyRun(client(220n * 10n ** 12n), rec.run());
  assert.deepEqual(good.steps.map((s) => s.result), ["pass", "not-rechecked", "not-rechecked"]);
  assert.equal(good.steps[0]!.detail, "Venus received exactly the decrypted net");
  assert.ok(good.pass);
  const bad = await verifyRun(client(219n * 10n ** 12n), rec.run());
  assert.equal(bad.steps[0]!.result, "fail");
  assert.ok(!bad.pass);
});

test("verifyRun: a wrong block or a wrong wrap amount fails", async () => {
  const [ana, cy, ben] = WALLETS.map((w) => w.address);
  const who = ["Ana", "Cy", "Ben"];
  const addresses = [ana!, cy!, ben!];
  // Each step's transaction hash says who sent it and how many dollars moved into the wrapper.
  const tx = (i: number, dollars: number) => hash(i * 1_000_000 + dollars);
  const client = {
    getChainId: async () => 97,
    getTransaction: async ({ hash: h }: { hash: Hash }) => {
      const n = Number(BigInt(h));
      return { from: addresses[Math.floor(n / 1_000_000)]!, to: D.dollars };
    },
    getTransactionReceipt: async ({ hash: h }: { hash: Hash }) => {
      const n = Number(BigInt(h));
      const from = addresses[Math.floor(n / 1_000_000)]!;
      const moved = BigInt(n % 1_000_000) * 10n ** 18n;
      const log = {
        address: D.underlying,
        topics: encodeEventTopics({ abi: abis.erc20, eventName: "Transfer", args: { from, to: D.dollars } }),
        data: encodeAbiParameters([{ type: "uint256" }], [moved]),
      };
      return { status: "success", blockNumber: 585n, logs: moved ? [log] : [] };
    },
  } as unknown as PublicClient;
  const usd = (n: number) => String(n * 1_000_000);
  type Wrap = { actor: 0 | 1 | 2; dollars: number; block?: number; said?: number };
  const check = async (wraps: Wrap[], only?: number) => {
    const rec = startRun("w", "t", D, WALLETS);
    for (const w of wraps)
      rec.step({ kind: "wrap", actor: who[w.actor]!, tx: tx(w.actor, w.dollars), block: w.block ?? 585, public: { amountDollarUnits: usd(w.said ?? w.dollars) } });
    rec.step({ kind: "join", actor: "Ana", tx: tx(0, 0), disclosedByUs: { joinDollarUnits: usd(200) } });
    rec.step({ kind: "join", actor: "Cy", tx: tx(1, 0), disclosedByUs: { joinDollarUnits: usd(100) } });
    const run = rec.run();
    const out = await verifyRun(client, only === undefined ? run : { ...run, steps: [run.steps[only]!] });
    return { pass: out.pass, details: out.steps.map((s) => s.detail).join(" | ") };
  };
  const good: Wrap[] = [{ actor: 0, dollars: 1000 }, { actor: 1, dollars: 1000 }];
  assert.ok((await check(good)).pass, (await check(good)).details);
  const fails = async (wraps: Wrap[], why: RegExp) => {
    const out = await check(wraps);
    assert.equal(out.pass, false);
    assert.match(out.details, why);
  };
  await fails([{ actor: 0, dollars: 1000, block: 1 }, good[1]!], /block is 585, the file says 1/);
  await fails([{ actor: 0, dollars: 1000, said: 5 }, good[1]!], /amountDollarUnits is 5000000 in the file, the chain shows 1000000000/);
  await fails([{ actor: 0, dollars: 200 }, { actor: 1, dollars: 200 }], /exactly what Ana joined with/);
  await fails([good[0]!, { actor: 1, dollars: 500 }], /different amounts private/);
  await fails([...good, { actor: 2, dollars: 1000 }], /Ben never joins/);
  // One step alone, as the replay page asks: its own block and amount are still checked.
  assert.ok((await check(good, 0)).pass);
  assert.equal((await check([{ actor: 0, dollars: 1000, block: 1 }, good[1]!], 0)).pass, false);
});

// ---------------------------------------------------------------- finishRound

/** A pool state machine behind just enough of the two viem clients. */
function fakePool(now: bigint) {
  const members = [addr(0xa), addr(0xb), addr(0xc)];
  const pending = new Set(members);
  const rounds = new Map([[1, 0]]); // id -> state
  let current = 1;
  const calls: string[] = [];
  const round = (id: number) => ({
    state: rounds.get(id) ?? 0, members: 3, closedAt: 100n, deadline: 3700n, sharesPerDollar: 1n, dollarsPerShare: 1n,
    netSupplyHandle: hash(1), netRedeemHandle: hash(2), netSupply: 5n, netRedeem: 0n, closedBlock: 2n, settledBlock: 3n,
  });
  const pc = {
    readContract: async ({ functionName, args }: any) => {
      if (functionName === "currentRound") return BigInt(current);
      if (functionName === "rounds") return round(Number(args[0]));
      if (functionName === "membersOf") return Number(args[0]) === 1 ? members : [];
      if (functionName === "pendingOf") return [pending.has(args[1]) ? hash(5) : hash(0), hash(0)];
      throw new Error(functionName);
    },
    getBlock: async () => ({ timestamp: now }),
    simulateContract: async () => ({}),
    estimateContractGas: async () => 100n,
    getTransactionReceipt: async () => ({ logs: [] }),
    waitForTransactionReceipt: async () => ({ status: "success", blockNumber: 1n, gasUsed: 1n }),
  } as unknown as PublicClient;
  const wc = {
    account: { address: addr(9) }, chain: bscTestnet,
    writeContract: async ({ functionName, args }: any) => {
      calls.push(functionName);
      if (functionName === "close") (rounds.set(1, 1), (current = 2));
      if (functionName === "settle") rounds.set(1, 2);
      if (functionName === "claim" || functionName === "rescue") pending.delete(args[1]);
      return hash(calls.length);
    },
  } as any;
  const zama = { publicDecrypt: async () => ({ values: [5n, 0n], encoded: "0x", proof: "0x01", ms: 1 }) } as unknown as ZamaClient;
  return { calls, rounds, pending, members, run: () => actions({ pc, wc, zama, d: D }).finishRound(), open: () => (current = 2) };
}

test("finishRound closes, settles and claims; a second call does nothing", async () => {
  const s = fakePool(200n);
  assert.equal((await s.run()).length, 5);
  assert.deepEqual(s.calls, ["close", "settle", "claim", "claim", "claim"]);
  assert.deepEqual(await s.run(), []);
});

test("finishRound resumes a half-claimed round and rescues one past its deadline", async () => {
  const half = fakePool(200n);
  half.rounds.set(1, 2);
  half.open();
  half.pending.delete(half.members[0]!);
  await half.run();
  assert.deepEqual(half.calls, ["claim", "claim"]);
  const late = fakePool(4000n);
  late.rounds.set(1, 1);
  late.open();
  await late.run();
  assert.deepEqual(late.calls, ["rescue", "rescue", "rescue"]);
});

// ---------------------------------------------------------------- lastReceived

test("lastReceived skips entries that decrypt to zero and finds the newest real payment", async () => {
  // Oldest first: Ana's 80, Cy's 10, then two empty transfers from a stranger.
  const list = [[5n, addr(0xa), hash(80)], [6n, addr(0xc), hash(10)], [7n, addr(0xe), hash(1)], [8n, addr(0xe), hash(1)]] as const;
  const received = (entries: readonly (readonly [bigint, Address, Hash])[]) => {
    const pc = {
      readContract: async ({ functionName, args }: any) =>
        functionName === "receivedCount" ? BigInt(entries.length) : entries[Number(args[1])],
      simulateContract: async () => ({ result: 10n ** 28n }),
      getBlock: async () => ({ transactions: [] }),
    } as unknown as PublicClient;
    const zama = { userDecrypt: async (h: Hash) => (h === hash(1) ? 0n : BigInt(h)) } as unknown as ZamaClient;
    return actions({ pc, wc: { account: { address: addr(0xb) } } as any, zama, d: D }).lastReceived();
  };
  assert.deepEqual(await received(list), { from: addr(0xc), shareUnits: 10n, dollarValueUnits: 10n, hash: null });
  assert.equal(await received(list.slice(2)), null);
  assert.equal(await received([]), null);
});

test("a permit stamped ahead of the relayer's clock is asked again, and other failures are not", async () => {
  let calls = 0;
  const late = () => (++calls < 3 ? Promise.reject(new Error("Validation failed for 1 field in the request: requestValidity")) : Promise.resolve(7n));
  assert.equal(await whenClockAccepted(late, 0), 7n);
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(whenClockAccepted(() => (calls++, Promise.reject(new Error("not entitled"))), 0), /not entitled/);
  assert.equal(calls, 1);
});
