// pnpm sim: every scenario of the contracts on live chain 97 state, without gas and without broadcasting anything.
// pnpm sim --only <text> runs the cases whose name contains <text>; pnpm sim --gas also rewrites contracts/GAS.md.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import {
  concatHex, encodeAbiParameters, formatEther, keccak256, parseAbi, parseGwei, RpcRequestError, toHex, type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  ACL, DOLLAR, KMS, PARAMS, Session, U, VENUS_ROOM, VU, ana, ben, cy, dee, dollars, eli, encrypt, gasSeen, kmsAbi, pc, person, pool, shares, stop,
  stranger, type Call,
} from "./harness.js";

const EVERYONE = [ana, ben, cy, dee, eli];
const HOUR = 3600;
const RATE_SCALE = 1_000_000_000n;
const DOLLAR_RAW = 10n ** 12n; // raw U per dollar unit
const SHARE_RAW = 100n; // raw vU per share unit
const convert = (x: bigint, rate: bigint) => (x * rate) / RATE_SCALE;
const usd = (v: bigint) => (Number(v) / 1e6).toFixed(6);

type Balances = { dollars: bigint; shares: bigint };
const cases: { name: string; run: () => Promise<string | void> }[] = [];
const test = (name: string, run: () => Promise<string | void>) => cases.push({ name, run });

// ---------------------------------------------------------------- shared steps

/** Four joins of 120, 90, 200 and 140 dollars. Round 1 of most scenarios. */
async function fourJoins(opts?: { kms?: "stub" | "real" }) {
  const s = await Session.open([ana, cy, dee, eli], opts);
  s.nextBlock(5);
  await s.join(ana, 120n * DOLLAR);
  await s.join(cy, 90n * DOLLAR);
  await s.join(dee, 200n * DOLLAR);
  await s.join(eli, 140n * DOLLAR);
  return s;
}
async function closeRound(s: Session) {
  s.nextBlock(5);
  const close = s.close();
  await s.run();
  return s.net(close);
}
/** Settles in time, proves solvency before and after the claims, and claims for everyone in the round. */
async function settleRound(s: Session, net: Awaited<ReturnType<typeof closeRound>>, members: Hex[]) {
  s.nextBlock(5);
  const settle = s.settle(net.id, net);
  await assertSolvent(s, `round ${net.id} settled, nobody paid yet`);
  const claims = members.map((m) => s.claim(net.id, m));
  await assertSolvent(s, `round ${net.id} settled and claimed`);
  return { settle, claims };
}
async function fullRound(s: Session, members: Hex[]) {
  return settleRound(s, await closeRound(s), members);
}
/** Round 1 done: Ana, Cy, Dee and Eli hold shares. Then Ana pays Ben 79.9 shares, about 80 dollars. */
async function withPayment() {
  const s = await fourJoins();
  await fullRound(s, [ana, cy, dee, eli]);
  s.nextBlock(5);
  const pay = await s.pay(ana, ben, PAID);
  await s.run();
  return { s, pay };
}
const PAID = 79_900_000n;

/** Leaves with the whole balance by passing the balance handle itself: no encryption, no proof. */
async function leaveAll(s: Session, m: Hex) {
  const handle = s.read(shares, "confidentialBalanceOf", [m]);
  await s.run();
  return s.tx(m, shares, "confidentialTransferAndCall", [pool, handle.value, "0x"], "leave (whole balance handle)");
}

/**
 * Both wrappers hold at least what they owe, and the pool holds at least what it owes its members:
 *  - underlying held by each wrapper covers its whole confidential supply;
 *  - the pool's confidential balances cover every unpaid pending amount, at the pinned rate if the round is settled,
 *    or as an exact return if it is not.
 */
async function assertSolvent(s: Session, when: string) {
  const current = s.read(pool, "currentRound");
  const heldU = s.read(U, "balanceOf", [dollars]);
  const heldV = s.read(VU, "balanceOf", [shares]);
  const supplyD = s.read(dollars, "confidentialTotalSupply");
  const supplyS = s.read(shares, "confidentialTotalSupply");
  await s.run();
  const pending: { round: Call; handles: Call[] }[] = [];
  for (let id = 1n; id <= current.value; id++)
    pending.push({ round: s.read(pool, "rounds", [id]), handles: EVERYONE.map((m) => s.read(pool, "pendingOf", [id, m])) });
  const [ofPool] = (await s.balances(pool)) as [Balances];
  const owed = { dollars: 0n, shares: 0n };
  for (const { round, handles } of pending)
    for (const h of handles) {
      const [join, exit] = (h.value as [Hex, Hex]).map((x) => s.value(x)) as [bigint, bigint];
      const settled = round.value.state === 2;
      owed.dollars += settled ? convert(exit, round.value.dollarsPerShare) : join;
      owed.shares += settled ? convert(join, round.value.sharesPerDollar) : exit;
    }
  assert.ok(heldU.value >= s.value(supplyD.value) * DOLLAR_RAW, `${when}: dollar wrapper is short`);
  assert.ok(heldV.value >= s.value(supplyS.value) * SHARE_RAW, `${when}: share wrapper is short`);
  assert.ok(ofPool.dollars >= owed.dollars, `${when}: pool owes ${owed.dollars} dollar units, has ${ofPool.dollars}`);
  assert.ok(ofPool.shares >= owed.shares, `${when}: pool owes ${owed.shares} share units, has ${ofPool.shares}`);
}

/** Venus storage, checked against the public getter before use. */
async function venusSlot(slot: number, getter: "accrualBlockNumber" | "totalBorrows") {
  const [raw, value] = await Promise.all([
    pc.getStorageAt({ address: VU, slot: toHex(slot) }),
    pc.readContract({ address: VU, abi: parseAbi(["function accrualBlockNumber() view returns (uint256)", "function totalBorrows() view returns (uint256)"]), functionName: getter }),
  ]);
  assert.equal(BigInt(raw!), value, `Venus vU storage slot ${slot} is not ${getter}`);
  return value;
}
const setSlot = (slot: number, value: bigint) => ({ [VU]: { stateDiff: { [toHex(slot, { size: 32 })]: toHex(value, { size: 32 }) } } });
const errorOf = (c: Call) => `${c.error!.name}(${c.error!.args.join(", ")})`;

// ---------------------------------------------------------------- required cases

test("four joins, close, settle: the net is supplied to Venus and shares are paid", async () => {
  const s = await fourJoins();
  const net = await closeRound(s);
  assert.deepEqual([net.supply, net.redeem], [550n * DOLLAR, 0n]);
  const { settle } = await settleRound(s, net, [ana, cy, dee, eli]);
  const e = s.event(settle, "RoundSettled");
  assert.deepEqual([e.netSupply, e.netRedeem, e.underlyingRedeemed], [550n * DOLLAR, 0n, 0n]);
  // The only U that reaches Venus is exactly the decrypted net.
  const transfer = keccak256(toHex("Transfer(address,address,uint256)"));
  const toVenus = settle.logs.filter((l) => l.address.toLowerCase() === U.toLowerCase() && l.topics[0] === transfer && BigInt(l.topics[2]!) === BigInt(VU));
  assert.deepEqual(toVenus.map((l) => BigInt(l.data)), [550n * DOLLAR * DOLLAR_RAW]);
  const paid = await s.balances(ana, cy, dee, eli);
  assert.deepEqual(paid.map((b) => b.shares), [120n, 90n, 200n, 140n].map((d) => convert(d * DOLLAR, net.sharesPerDollar)));
  assert.deepEqual(paid.map((b) => b.dollars), [880n, 910n, 800n, 860n].map((d) => d * DOLLAR));
  s.recordGas();
  return `550.00 U to Venus, ${usd(paid[0]!.shares)} shares for Ana's 120`;
});

test("a share payment moves the exact amount and leaves the pool untouched", async () => {
  const { s, pay } = await withPayment();
  assert.equal(s.value(s.event(pay, "ConfidentialTransfer").amount), PAID);
  const [a, b] = (await s.balances(ana, ben)) as [Balances, Balances];
  assert.equal(b.shares, PAID);
  assert.ok(a.shares > 0n);
  await assertSolvent(s, "after a payment");
  s.recordGas();
  return `Ben received ${usd(b.shares)} shares`;
});

test("netted round to a supply: two join, one leaves with the whole balance handle", async () => {
  const { s } = await withPayment();
  s.nextBlock(5);
  await leaveAll(s, ben);
  await s.join(ana, 200n * DOLLAR);
  await s.join(cy, 100n * DOLLAR);
  const net = await closeRound(s);
  const toBen = convert(PAID, net.dollarsPerShare);
  assert.deepEqual([net.supply, net.redeem], [300n * DOLLAR - toBen, 0n]);
  await settleRound(s, net, [ben, ana, cy]);
  const [b] = (await s.balances(ben)) as [Balances];
  assert.deepEqual(b, { dollars: toBen, shares: 0n });
  s.recordGas();
  return `${usd(300n * DOLLAR + toBen)} moved, ${usd(net.supply)} seen; Ben got ${usd(toBen)}`;
});

test("netted round to a redeem: two leave, one joins", async () => {
  const s = await fourJoins();
  await fullRound(s, [ana, cy, dee, eli]);
  const [d0, e0] = (await s.balances(dee, eli)) as [Balances, Balances];
  s.nextBlock(5);
  await leaveAll(s, dee);
  await leaveAll(s, eli);
  await s.join(cy, 100n * DOLLAR);
  const net = await closeRound(s);
  const exits = d0.shares + e0.shares;
  assert.deepEqual([net.supply, net.redeem], [0n, exits - convert(100n * DOLLAR, net.sharesPerDollar)]);
  const { settle } = await settleRound(s, net, [dee, eli, cy]);
  assert.ok(s.event(settle, "RoundSettled").underlyingRedeemed > 0n);
  const [d, e] = (await s.balances(dee, eli)) as [Balances, Balances];
  assert.deepEqual(d, { dollars: 800n * DOLLAR + convert(d0.shares, net.dollarsPerShare), shares: 0n });
  assert.deepEqual(e, { dollars: 860n * DOLLAR + convert(e0.shares, net.dollarsPerShare), shares: 0n });
  assert.ok(1000n * DOLLAR - d.dollars < 20_000n, "a round trip costs Dee less than two cents");
  s.recordGas();
  return `${usd(net.redeem)} shares redeemed; Dee is back at ${usd(d.dollars)} of 1000`;
});

test("close below three members reverts RoundHeld", async () => {
  const s = await Session.open([ana, cy]);
  s.nextBlock(5);
  s.close().reverts("RoundHeld", [0n, 3n]);
  await s.join(ana, 120n * DOLLAR);
  s.close().reverts("RoundHeld", [1n, 3n]);
  await s.join(cy, 90n * DOLLAR);
  const c = s.close().reverts("RoundHeld", [2n, 3n]);
  await s.run();
  return errorOf(c);
});

test("three join, two take back, close reverts RoundHeld(1,3)", async () => {
  const s = await Session.open([ana, cy, dee, eli]);
  s.nextBlock(5);
  await s.join(ana, 120n * DOLLAR);
  await s.join(cy, 90n * DOLLAR);
  await s.join(dee, 200n * DOLLAR);
  s.nextBlock(5);
  s.tx(ana, pool, "withdrawPending", [], "take back");
  s.tx(cy, pool, "withdrawPending", [], "take back");
  const c = s.close().reverts("RoundHeld", [1n, 3n]);
  const members = s.read(pool, "membersOf", [1n]);
  const [a, y, d] = (await s.balances(ana, cy, dee)) as [Balances, Balances, Balances];
  assert.deepEqual([a.dollars, y.dollars, d.dollars], [1000n * DOLLAR, 1000n * DOLLAR, 800n * DOLLAR]);
  assert.deepEqual(members.value, [dee]);
  // The encrypted totals forgot the two as well: a later round nets only what is still in.
  s.nextBlock(5);
  await s.join(eli, 140n * DOLLAR);
  await s.join(cy, 90n * DOLLAR);
  const net = await closeRound(s);
  assert.equal(net.supply, 430n * DOLLAR);
  await settleRound(s, net, [dee, eli, cy]);
  s.recordGas();
  return `${errorOf(c)}; both have their exact 1000 back`;
});

test("a member joins again after a take-back and is counted once", async () => {
  const s = await Session.open([ana, cy, dee]);
  s.nextBlock(5);
  await s.join(ana, 120n * DOLLAR);
  s.tx(ana, pool, "withdrawPending", [], "take back");
  await s.join(ana, 200n * DOLLAR);
  await s.join(cy, 90n * DOLLAR);
  s.close().reverts("RoundHeld", [2n, 3n]);
  await s.join(dee, 200n * DOLLAR);
  const members = s.read(pool, "membersOf", [1n]);
  const net = await closeRound(s);
  assert.deepEqual(members.value, [ana, cy, dee]);
  assert.equal(net.supply, 490n * DOLLAR);
  await settleRound(s, net, [ana, cy, dee]);
  return "3 members, net 490";
});

test("take-back twice pays nothing the second time", async () => {
  const s = await Session.open([ana]);
  s.nextBlock(5);
  await s.join(ana, 120n * DOLLAR);
  s.tx(ana, pool, "withdrawPending", [], "take back");
  const [first] = (await s.balances(ana)) as [Balances];
  const again = s.tx(ana, pool, "withdrawPending", [], "").reverts("NothingPending", [1n]);
  const [second] = (await s.balances(ana)) as [Balances];
  assert.equal(first.dollars, 1000n * DOLLAR);
  assert.deepEqual(second, first);
  assert.equal(again.logs.length, 0);
});

test("settle after a rate jump above the buffer reverts RateMoved, and rescue then returns exact amounts", async () => {
  const { s } = await withPayment();
  const before = await s.balances(ben, ana, cy);
  s.nextBlock(5);
  await leaveAll(s, ben);
  await s.join(ana, 200n * DOLLAR);
  await s.join(cy, 100n * DOLLAR);
  const net = await closeRound(s);
  // Interest that a normal hour cannot produce: Venus's "last accrued" block is moved back 100,000 blocks (12 hours).
  // (Sending U to the market does not move the rate: Venus counts its own cash. Tried on this market.)
  const accrued = s.read(pool, "rounds", [net.id]);
  await s.run();
  await venusSlot(9, "accrualBlockNumber");
  s.nextBlock(5, setSlot(9, accrued.value.closedBlock - 100_000n));
  const refused = s.settle(net.id, net).reverts("RateMoved");
  await s.run();
  const [atClose, now] = refused.error!.args as [bigint, bigint];
  const ppm = Number(((now - atClose) * 1_000_000_000n) / atClose) / 1000;
  assert.ok(ppm > PARAMS.bufferPpm);
  s.nextBlock(HOUR);
  s.settle(net.id, net).reverts("TooLate", [net.id]);
  for (const m of [ben, ana, cy]) s.rescue(net.id, m);
  const after = await s.balances(ben, ana, cy);
  assert.deepEqual(after, before);
  await assertSolvent(s, "after a rescue");
  s.recordGas();
  return `rate +${ppm.toFixed(1)} ppm refused; Ben, Ana and Cy have exactly what they had`;
});

test("wrong clear values are rejected by the real verifier (no stub)", async () => {
  const s = await fourJoins({ kms: "real" });
  const net = await closeRound(s);
  const wrong = { supply: net.supply + 1n, redeem: 0n };
  const genuine = JSON.parse(readFileSync(new URL("./fixtures/genuine-proof.json", import.meta.url), "utf8")) as {
    handles: Hex[]; values: [string, string]; abiEncodedClearValues: Hex; decryptionProof: Hex;
  };
  const threshold = await pc.readContract({ address: KMS, abi: kmsAbi, functionName: "getThreshold" });
  const signature = await privateKeyToAccount(generatePrivateKey()).sign({ hash: keccak256(toHex("not a KMS signer")) });
  const forged = concatHex([toHex(threshold, { size: 1 }), ...Array(Number(threshold)).fill(signature)]);
  s.nextBlock(5);
  s.settle(1n, wrong, "0x").reverts("EmptyDecryptionProof");
  s.settle(1n, wrong, forged).reverts("KMSInvalidSigner");
  // Signatures by Zama's key network, but for other ciphertexts: rejected although the clear values match the proof.
  const [v0, v1] = genuine.values.map(BigInt) as [bigint, bigint];
  const replayed = s.settle(1n, { supply: v0, redeem: v1 }, genuine.decryptionProof).reverts("KMSInvalidSigner");
  // Positive control: the same verifier accepts that proof for its own two uint64 values, encoded as settle encodes
  // them, and rejects it when one value changes by one.
  const encode = (a: bigint, b: bigint) => encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }], [a, b]);
  const check = "verifyDecryptionEIP712KMSSignatures";
  assert.equal(encode(v0, v1), genuine.abiEncodedClearValues);
  const accepted = s.tx(stranger, KMS, check, [genuine.handles, encode(v0, v1), genuine.decryptionProof], "");
  s.tx(stranger, KMS, check, [genuine.handles, encode(v0 + 1n, v1), genuine.decryptionProof], "").reverts("KMSInvalidSigner");
  const round = s.read(pool, "rounds", [1n]);
  await s.run();
  assert.equal(accepted.value, true);
  assert.equal(round.value.state, 1);
  return `empty, forged and replayed proofs rejected (${replayed.error!.name}); a genuine one is accepted for its own values only`;
});

test("settle after the deadline reverts TooLate", async () => {
  const s = await fourJoins();
  const net = await closeRound(s);
  s.nextBlock(HOUR);
  s.settle(1n, net).reverts("TooLate", [1n]);
  await s.run();
});

test("rescue before the deadline reverts TooEarly", async () => {
  const s = await fourJoins();
  await closeRound(s);
  s.nextBlock(HOUR - 1);
  s.rescue(1n, ana).reverts("TooEarly", [1n]);
  s.nextBlock(1);
  s.rescue(1n, ana);
  await s.run();
});

test("a second rescue pays nothing", async () => {
  const s = await fourJoins();
  await closeRound(s);
  s.nextBlock(HOUR);
  s.rescue(1n, ana);
  const [first] = (await s.balances(ana)) as [Balances];
  const again = s.tx(stranger, pool, "rescue", [1n, ana], "");
  const [second] = (await s.balances(ana)) as [Balances];
  assert.equal(first.dollars, 1000n * DOLLAR);
  assert.deepEqual(second, first);
  assert.equal(again.logs.length, 0);
});

test("a join larger than the balance counts as zero", async () => {
  const s = await Session.open([ana, cy, dee]);
  s.nextBlock(5);
  await s.join(ana, 5000n * DOLLAR);
  await s.join(cy, 90n * DOLLAR);
  await s.join(dee, 200n * DOLLAR);
  const pending = s.read(pool, "pendingOf", [1n, ana]);
  const net = await closeRound(s);
  assert.equal(s.value(pending.value[0]), 0n);
  assert.equal(net.supply, 290n * DOLLAR);
  await settleRound(s, net, [ana, cy, dee]);
  const [a] = (await s.balances(ana)) as [Balances];
  assert.deepEqual(a, { dollars: 1000n * DOLLAR, shares: 0n });
  return "Ana tried 5000 with 1000: pending 0, balance unchanged";
});

// Four rounds is what fits in one request: the public RPC caps a simulation at 50M gas in total.
test("both wrappers stay solvent through four rounds in both directions, before and after every claim", async () => {
  const s = await fourJoins();
  const seen: string[] = [];
  const play = async (members: Hex[]) => {
    const net = await closeRound(s);
    seen.push(net.supply ? `+${usd(net.supply)}` : `-${usd(net.redeem)}`);
    await settleRound(s, net, members);
    s.nextBlock(1200);
  };
  await play([ana, cy, dee, eli]);
  await leaveAll(s, ana);
  await s.join(cy, 100n * DOLLAR);
  await s.join(dee, 200n * DOLLAR);
  await play([ana, cy, dee]);
  await leaveAll(s, dee);
  await s.join(ana, 120n * DOLLAR);
  await s.join(cy, 90n * DOLLAR);
  await play([dee, ana, cy]);
  await leaveAll(s, ana);
  await leaveAll(s, cy);
  await leaveAll(s, eli);
  await play([ana, cy, eli]);
  const all = await s.balances(ana, cy, dee, eli);
  for (const b of all) {
    assert.equal(b.shares, 0n);
    assert.ok(1000n * DOLLAR - b.dollars < 50_000n, "four rounds cost a member less than five cents");
  }
  s.recordGas();
  return `nets ${seen.join(", ")}; everyone out`;
});

test("settle 59 minutes after close passes with an hour of interest, and both wrappers stay solvent", async () => {
  const s = await fourJoins();
  await fullRound(s, [ana, cy, dee, eli]);
  s.nextBlock(5);
  await leaveAll(s, dee);
  await s.join(ana, 200n * DOLLAR);
  await s.join(cy, 100n * DOLLAR);
  const net = await closeRound(s);
  const closed = s.read(pool, "rounds", [2n]);
  await s.run();
  // Venus accrues per block. The simulator allows few empty blocks, so Venus's own "last accrued" block is moved back
  // by the number of blocks chain 97 makes in 59 minutes.
  const head = await pc.getBlock();
  const older = await pc.getBlock({ blockNumber: head.number - 10_000n });
  const perBlock = Number(head.timestamp - older.timestamp) / 10_000;
  const blocks = BigInt(Math.ceil((59 * 60) / perBlock));
  await venusSlot(9, "accrualBlockNumber");
  s.nextBlock(59 * 60, setSlot(9, closed.value.closedBlock + 1n - blocks));
  s.settle(2n, net);
  const rate = s.read(VU, "exchangeRateCurrent");
  await assertSolvent(s, "settled at 59 minutes, before claims");
  for (const m of [dee, ana, cy]) s.claim(2n, m);
  await assertSolvent(s, "settled at 59 minutes, after claims");
  const ppm = Number((((rate.value as bigint) - closed.value.rateAtClose) * 1_000_000_000n) / closed.value.rateAtClose) / 1000;
  assert.ok(ppm > 0 && ppm < PARAMS.bufferPpm);
  return `${blocks} blocks of interest moved the rate ${ppm.toFixed(2)} ppm, buffer ${PARAMS.bufferPpm}`;
});

test("cash out: unwrap request, then finalize pays public dollars", async () => {
  const s = await Session.open([ana]);
  s.nextBlock(5);
  const part = s.tx(ana, dollars, "unwrap", [ana, ana, ...(await encrypt(dollars, ana, 120n * DOLLAR))], "cash out: request");
  await s.run();
  const first = s.event(part, "UnwrapRequested");
  assert.equal(s.value(first.amount), 120n * DOLLAR);
  s.nextBlock(5);
  const publiclyReadable = s.read(ACL, "isAllowedForDecryption", [first.unwrapRequestId]);
  s.tx(stranger, dollars, "finalizeUnwrap", [first.unwrapRequestId, 120n * DOLLAR, "0x01"], "cash out: finalize");
  s.tx(stranger, dollars, "finalizeUnwrap", [first.unwrapRequestId, 120n * DOLLAR, "0x01"], "").reverts("InvalidUnwrapRequest");
  const u1 = s.read(U, "balanceOf", [ana]);
  const out1 = s.read(dollars, "publicOut", [ana]);
  // The rest, with the balance handle, to somebody else's address: still counted for the holder.
  const handle = s.read(dollars, "confidentialBalanceOf", [ana]);
  await s.run();
  const rest = s.tx(ana, dollars, "unwrap", [ana, ben, handle.value], "");
  await s.run();
  const id = s.event(rest, "UnwrapRequested").unwrapRequestId;
  s.tx(stranger, dollars, "finalizeUnwrap", [id, 880n * DOLLAR, "0x01"], "");
  const [u2, outAna, outBen, inAna] = [s.read(U, "balanceOf", [ben]), s.read(dollars, "publicOut", [ana]), s.read(dollars, "publicOut", [ben]), s.read(dollars, "publicIn", [ana])];
  const [a] = (await s.balances(ana)) as [Balances];
  assert.equal(publiclyReadable.value, true);
  assert.deepEqual([u1.value, out1.value], [120n * DOLLAR * DOLLAR_RAW, 120n * DOLLAR * DOLLAR_RAW]);
  assert.deepEqual([u2.value, outAna.value, outBen.value, inAna.value], [880n, 1000n, 0n, 1000n].map((x): bigint => x * DOLLAR * DOLLAR_RAW));
  assert.equal(a.dollars, 0n);
  await assertSolvent(s, "after cash-out");
  s.recordGas();
  return "120 to Ana, 880 to Ben; public counters match";
});

test("breadcrumbs: blocks and kinds of join, close, settle, claim, take-back and payment", async () => {
  const s = await fourJoins();
  s.tx(eli, pool, "withdrawPending", [], "take back");
  const open = [s.read(pool, "memberInfo", [1n, ana]), s.read(pool, "memberInfo", [1n, eli])] as const;
  await s.run();
  const joined = open[0].block;
  assert.deepEqual(open[0].value, [1, joined, 0n]);
  assert.deepEqual(open[1].value, [0, joined, 0n]); // the kind is cleared, the block of the take-back stays
  s.nextBlock(5);
  const close = s.close();
  await s.run();
  const net = s.net(close);
  s.nextBlock(5);
  const settle = s.settle(1n, net);
  s.nextBlock(5);
  const claims = [ana, cy, dee].map((m) => s.claim(1n, m));
  const [round, info, claimLeaves] = [s.read(pool, "rounds", [1n]), s.read(pool, "memberInfo", [1n, ana]), s.read(shares, "lastReceived", [ana])];
  s.nextBlock(5);
  const pay = await s.pay(ana, ben, PAID);
  const crumb = s.read(shares, "lastReceived", [ben]);
  await s.run();
  assert.deepEqual([round.value.closedBlock, round.value.settledBlock], [close.block, settle.block]);
  assert.deepEqual(info.value, [1, joined, claims[0]!.block]);
  assert.equal(claimLeaves.value[0], 0n); // the pool's own transfers are not payments
  const [block, from, handle] = crumb.value as [bigint, Hex, Hex];
  assert.deepEqual([block, from], [pay.block, ana]);
  assert.equal(s.value(handle), PAID);
  // Ben leaves: kinds, and the pool's encrypted zero refund does not overwrite the payment.
  s.nextBlock(5);
  const leave = await leaveAll(s, ben);
  const left = s.read(pool, "memberInfo", [2n, ben]);
  const crumbAfter = s.read(shares, "lastReceived", [ben]);
  const may = [ben, ana, cy].map((m) => s.read(ACL, "persistAllowed", [handle, m]));
  await s.run();
  assert.deepEqual(left.value, [2, leave.block, 0n]);
  assert.deepEqual(crumbAfter.value, crumb.value);
  assert.deepEqual(may.map((r) => r.value), [true, true, false]);
  s.recordGas();
  return "Ben and Ana can decrypt the payment handle, Cy cannot";
});

// ---------------------------------------------------------------- further cases

test("a member who joins twice and also leaves in one round is counted once and paid both ways", async () => {
  const s = await fourJoins();
  await fullRound(s, [ana, cy, dee, eli]);
  const [before] = (await s.balances(ana)) as [Balances];
  s.nextBlock(5);
  await s.join(ana, 200n * DOLLAR);
  await s.join(ana, 120n * DOLLAR);
  await leaveAll(s, ana);
  await s.join(cy, 100n * DOLLAR);
  s.close().reverts("RoundHeld", [2n, 3n]);
  await s.join(dee, 200n * DOLLAR);
  const info = s.read(pool, "memberInfo", [2n, ana]);
  const net = await closeRound(s);
  await settleRound(s, net, [ana, cy, dee]);
  const [after] = (await s.balances(ana)) as [Balances];
  assert.equal(info.value[0], 3);
  assert.deepEqual(after, {
    dollars: before.dollars - 320n * DOLLAR + convert(before.shares, net.dollarsPerShare),
    shares: convert(320n * DOLLAR, net.sharesPerDollar),
  });
});

test("a second claim pays nothing; claim before settle, settle twice and rescue after settle revert WrongState", async () => {
  const s = await fourJoins();
  const net = await closeRound(s);
  s.claim(1n, ana, "").reverts("WrongState", [1n, 1]);
  await settleRound(s, net, [ana]);
  const [first] = (await s.balances(ana)) as [Balances];
  s.claim(1n, ana, "");
  s.settle(1n, net).reverts("WrongState", [1n, 2]);
  s.nextBlock(2 * HOUR);
  s.rescue(1n, cy).reverts("WrongState", [1n, 2]);
  s.claim(1n, cy);
  const [second, other] = (await s.balances(ana, cy)) as [Balances, Balances];
  assert.deepEqual(second, first);
  assert.equal(other.shares, convert(90n * DOLLAR, net.sharesPerDollar)); // a late claim still pays in full
});

test("only the pool can release, only the deployer sets the pool, only the wrappers can report a transfer", async () => {
  const s = await Session.open([]);
  s.nextBlock(5);
  s.tx(stranger, dollars, "release", [1n]).reverts("OnlyPool");
  s.tx(stranger, dollars, "setPool", [stranger]).reverts("OnlyDeployer");
  s.tx(stranger, pool, "onConfidentialTransferReceived", [stranger, stranger, toHex(0, { size: 32 }), "0x"]).reverts("OnlyToken");
  await s.run();
});

test("Venus paying less than the pinned rate reverts VenusShortfall, so members are never short", async () => {
  const s = await fourJoins();
  await fullRound(s, [ana, cy, dee, eli]);
  s.nextBlock(5);
  for (const m of [cy, dee, eli]) await leaveAll(s, m);
  const net = await closeRound(s);
  const borrows = await venusSlot(11, "totalBorrows");
  s.nextBlock(5, setSlot(11, (borrows * 99n) / 100n)); // as if Venus wrote off 1% of its loans
  const refused = s.settle(2n, net).reverts("VenusShortfall");
  await s.run();
  return errorOf(refused);
});

test("who can read what: only the member reads a pending amount, everyone reads the net", async () => {
  const s = await fourJoins();
  const net = await closeRound(s);
  const [round, pending] = [s.read(pool, "rounds", [1n]), s.read(pool, "pendingOf", [1n, ana])];
  await s.run();
  const [join] = pending.value as [Hex, Hex];
  const reads = [
    s.read(ACL, "persistAllowed", [join, ana]),
    s.read(ACL, "persistAllowed", [join, cy]),
    s.read(ACL, "isAllowedForDecryption", [join]),
    s.read(ACL, "isAllowedForDecryption", [round.value.netSupplyHandle]),
    s.read(ACL, "isAllowedForDecryption", [round.value.netRedeemHandle]),
  ];
  await s.run();
  assert.equal(net.supply, 550n * DOLLAR);
  assert.deepEqual(reads.map((r) => r.value), [true, false, false, true, true]);
});

test("round totals are allowed to the pool only and the pool publishes none, even when one member is a whole side", async () => {
  const { s } = await withPayment();
  s.nextBlock(5);
  await leaveAll(s, ben); // the only leaver: the exit total is Ben's amount, but not his handle
  await s.join(ana, 200n * DOLLAR);
  await s.join(cy, 100n * DOLLAR);
  const net = await closeRound(s);
  const [first, second, pending, round] = [s.read(pool, "totalsOf", [1n]), s.read(pool, "totalsOf", [2n]), s.read(pool, "pendingOf", [2n, ben]), s.read(pool, "rounds", [2n])];
  await s.run();
  const totals = [...(first.value as [Hex, Hex]), ...(second.value as [Hex, Hex])].filter((h) => BigInt(h) !== 0n);
  assert.equal(totals.length, 3);
  assert.equal(s.value(second.value[0]), 300n * DOLLAR);
  assert.equal(s.value(second.value[1]), PAID);
  assert.notEqual(second.value[1], pending.value[1]);
  const isPublic = totals.map((h) => s.read(ACL, "isAllowedForDecryption", [h]));
  const toPool = totals.map((h) => s.read(ACL, "persistAllowed", [h, pool]));
  const toOthers = totals.flatMap((h) => [...EVERYONE, stranger, dollars, shares].map((m) => s.read(ACL, "persistAllowed", [h, m])));
  const nets = [round.value.netSupplyHandle, round.value.netRedeemHandle].map((h: Hex) => s.read(ACL, "isAllowedForDecryption", [h]));
  await s.run();
  assert.deepEqual(isPublic.map((r) => r.value), [false, false, false]);
  assert.deepEqual(toPool.map((r) => r.value), [true, true, true]);
  assert.ok(toOthers.every((r) => r.value === false));
  assert.deepEqual(nets.map((r) => r.value), [true, true]);
  return `asked Zama's access control list; only the net ${usd(net.supply)} is public`;
});

test("a contract that is a side's only member can publish that total, which is its own amount", async () => {
  const s = await Session.open([ana]);
  s.nextBlock(5);
  const lone = s.deployLoneMember();
  s.tx(ana, U, "faucet", [50n * DOLLAR * DOLLAR_RAW], "");
  s.tx(ana, U, "approve", [dollars, 50n * DOLLAR * DOLLAR_RAW], "");
  s.tx(ana, dollars, "wrap", [lone, 50n * DOLLAR * DOLLAR_RAW], "");
  s.nextBlock(5);
  const join = s.tx(ana, lone, "join", [dollars, pool], "");
  await s.run();
  const own = s.event(join, "ConfidentialTransfer").amount as Hex; // contract to pool, the first transfer of the join
  s.tx(ana, lone, "publish", [own, stranger], ""); // same block as the join
  const totals = s.read(pool, "totalsOf", [1n]);
  await s.run();
  const [total] = totals.value as [Hex, Hex];
  const seal = (h: Hex) => [s.read(ACL, "isAllowedForDecryption", [h]), s.read(ACL, "persistAllowed", [h, stranger])];
  const open = seal(total);
  await s.run();
  assert.deepEqual(open.map((r) => r.value), [true, true]);
  assert.equal(s.value(total), 50n * DOLLAR);
  // The next join on that side makes a new total, which is sealed again.
  s.nextBlock(5);
  await s.join(ana, 120n * DOLLAR);
  const after = s.read(pool, "totalsOf", [1n]);
  await s.run();
  const [next] = after.value as [Hex, Hex];
  const sealed = seal(next);
  await s.run();
  assert.notEqual(next, total);
  assert.deepEqual(sealed.map((r) => r.value), [false, false]);
  assert.equal(s.value(next), 170n * DOLLAR);
  return `its own ${usd(s.value(total))} became public; the total after the next join is sealed`;
});

test("close costs the same gas for 3, 5 and 10 members", async () => {
  const crowd = Array.from({ length: 10 }, (_, i) => person(`crowd ${i}`));
  const gas: number[] = [];
  for (const members of [3, 5, 10]) {
    const s = await Session.open(crowd.slice(0, members));
    s.nextBlock(5);
    for (const m of crowd.slice(0, members)) await s.join(m, 50n * DOLLAR);
    s.nextBlock(5);
    const close = s.close();
    await s.run();
    assert.equal(s.net(close).supply, BigInt(members) * 50n * DOLLAR);
    gas.push(close.gas);
  }
  assert.ok(Math.max(...gas) - Math.min(...gas) < 1_000, `gas ${gas.join(", ")}`);
  return gas.map((g, i) => `${[3, 5, 10][i]} members ${g.toLocaleString("en-US")}`).join("; ");
});

// ---------------------------------------------------------------- cases from the contract review

const MAX_UNITS = 2n ** 64n;
const CAP = 1_000_000n * DOLLAR; // FloatWrapper.maxWrap()

test("donation attack: 2^64 units of free U sent straight to the wrapper block neither wrap nor a net-redeem settle", async () => {
  const s = await fourJoins();
  await fullRound(s, [ana, cy, dee, eli]);
  s.nextBlock(5);
  s.tx(stranger, U, "faucet", [MAX_UNITS * DOLLAR_RAW], "");
  s.tx(stranger, U, "transfer", [dollars, MAX_UNITS * DOLLAR_RAW], "");
  s.wrapDollars(ben, 1000n);
  await leaveAll(s, dee);
  await leaveAll(s, eli);
  await s.join(cy, 100n * DOLLAR);
  const net = await closeRound(s);
  assert.ok(net.redeem > 0n && net.supply === 0n);
  await settleRound(s, net, [dee, eli, cy]);
  // A cash-out lowers the tracked supply again, so the tracked and the encrypted supply end equal.
  s.nextBlock(5);
  const request = s.tx(ben, dollars, "unwrap", [ben, ben, ...(await encrypt(dollars, ben, 120n * DOLLAR))], "");
  await s.run();
  s.tx(stranger, dollars, "finalizeUnwrap", [s.event(request, "UnwrapRequested").unwrapRequestId, 120n * DOLLAR, "0x01"], "");
  const reads = [dollars, shares].map((t) => [s.read(t, "inferredTotalSupply"), s.read(t, "confidentialTotalSupply")] as const);
  const [b] = (await s.balances(ben)) as [Balances];
  assert.equal(b.dollars, 880n * DOLLAR);
  for (const [tracked, supply] of reads) assert.equal(tracked.value, s.value(supply.value));
  return `wrap works; round settled ${usd(net.redeem)} shares out; tracked supply ${usd(reads[0]![0].value)} ignores the donation`;
});

test("one wrap is capped for everyone except the pool, whose settlements may be larger", async () => {
  const s = await Session.open([cy, dee]);
  s.nextBlock(5);
  s.tx(ana, U, "faucet", [2n * CAP * DOLLAR_RAW], "");
  s.tx(ana, U, "approve", [dollars, 2n * CAP * DOLLAR_RAW], "");
  s.tx(ana, dollars, "wrap", [ana, (CAP + 1n) * DOLLAR_RAW], "").reverts("WrapTooLarge", [CAP + 1n, CAP]);
  s.tx(U, dollars, "onTransferReceived", [ana, ana, (CAP + 1n) * DOLLAR_RAW, "0x"], "").reverts("WrapTooLarge", [CAP + 1n, CAP]);
  s.tx(ana, dollars, "wrap", [ana, CAP * DOLLAR_RAW], "");
  s.tx(ana, dollars, "wrap", [ana, CAP * DOLLAR_RAW], "");
  const cap = s.read(dollars, "maxWrap");
  await s.join(ana, 2n * CAP);
  await s.join(cy, 90n * DOLLAR);
  await s.join(dee, 200n * DOLLAR);
  const supplied = await closeRound(s);
  assert.equal(supplied.supply, 2n * CAP + 290n * DOLLAR); // the pool wraps about two million shares at once
  await settleRound(s, supplied, [ana, cy, dee]);
  s.nextBlock(5);
  for (const m of [ana, cy, dee]) await leaveAll(s, m);
  const redeemed = await closeRound(s);
  assert.ok(convert(redeemed.redeem, redeemed.dollarsPerShare) > CAP); // and about two million dollars on the way back
  await settleRound(s, redeemed, [ana, cy, dee]);
  assert.equal(cap.value, CAP);
  return `cap ${usd(CAP)}; the pool moved ${usd(supplied.supply)} in and back out`;
});

test("a second payer, or a stranger's empty transfer, does not erase an earlier payment", async () => {
  const { s, pay } = await withPayment();
  s.nextBlock(5);
  const second = await s.pay(cy, ben, 10n * DOLLAR);
  s.nextBlock(5);
  const spam = s.tx(stranger, shares, "confidentialTransfer", [ben, toHex(0, { size: 32 }), "0x"], "");
  const count = s.read(shares, "receivedCount", [ben]);
  const crumbs = [0n, 1n, 2n].map((i) => s.read(shares, "receivedAt", [ben, i]));
  const latest = s.read(shares, "lastReceived", [ben]);
  const nobody = [s.read(shares, "receivedCount", [stranger]), s.read(shares, "lastReceived", [stranger])] as const;
  await s.run();
  assert.equal(count.value, 3n);
  assert.deepEqual(crumbs.map((c) => [c.value[0], c.value[1], s.value(c.value[2])]), [
    [pay.block, ana, PAID], [second.block, cy, 10n * DOLLAR], [spam.block, stranger, 0n],
  ]);
  assert.deepEqual(latest.value, crumbs[2]!.value);
  assert.equal(nobody[0].value, 0n);
  assert.equal(nobody[1].value[0], 0n);
  return "three entries for Ben: Ana 79.9, Cy 10, a stranger's zero";
});

test("a take-back that loses the race to close reverts NothingPending instead of succeeding silently", async () => {
  const s = await fourJoins();
  s.nextBlock(5);
  s.close();
  const late = s.tx(ana, pool, "withdrawPending", [], "").reverts("NothingPending", [2n]);
  await s.run();
  return errorOf(late);
});

test("sending money to the pool without joining is refused on every path", async () => {
  const s = await Session.open([ana]);
  s.nextBlock(5);
  s.tx(ana, dollars, "setOperator", [stranger, 2n ** 48n - 1n], "");
  const mine = await encrypt(dollars, ana, 120n * DOLLAR);
  const theirs = await encrypt(dollars, stranger, 120n * DOLLAR);
  const handle = s.read(dollars, "confidentialBalanceOf", [ana]);
  await s.run();
  s.tx(ana, U, "faucet", [1000n * DOLLAR * DOLLAR_RAW], "");
  for (const to of [pool, dollars]) {
    const refused = (from: Hex, fn: string, args: readonly unknown[]) =>
      s.tx(from, dollars, fn, args, "").reverts("ERC7984InvalidReceiver", [to]);
    refused(ana, "confidentialTransfer", [to, ...mine]);
    refused(ana, "confidentialTransfer", [to, handle.value]);
    refused(stranger, "confidentialTransferFrom", [ana, to, ...theirs]);
    refused(ana, "confidentialTransferFrom", [ana, to, handle.value]);
    refused(ana, "wrap", [to, 1000n * DOLLAR * DOLLAR_RAW]);
    refused(ana, "unwrap", [ana, to, ...mine]);
    refused(ana, "unwrap", [ana, to, handle.value]);
  }
  const [a, p] = (await s.balances(ana, pool)) as [Balances, Balances];
  assert.deepEqual([a.dollars, p.dollars], [1000n * DOLLAR, 0n]);
  // The one path that registers the amount still works.
  await s.join(ana, 120n * DOLLAR);
  const pending = s.read(pool, "pendingOf", [1n, ana]);
  await s.run();
  assert.equal(s.value(pending.value[0]), 120n * DOLLAR);
});

test("a join above Venus's supply cap makes settle revert, and rescue returns everything", async () => {
  const s = await Session.open([cy, dee]);
  s.nextBlock(5);
  const wraps = VENUS_ROOM / 1_000_000n + 1n; // one wrap more than there is room for under Venus's supply cap
  s.tx(ana, U, "faucet", [wraps * CAP * DOLLAR_RAW], "");
  s.tx(ana, U, "approve", [dollars, wraps * CAP * DOLLAR_RAW], "");
  for (let i = 0n; i < wraps; i++) s.tx(ana, dollars, "wrap", [ana, CAP * DOLLAR_RAW], "");
  await s.join(ana, wraps * CAP);
  await s.join(cy, 90n * DOLLAR);
  await s.join(dee, 200n * DOLLAR);
  const net = await closeRound(s);
  s.nextBlock(5);
  const refused = s.settle(1n, net).reverts("Error", ["market supply cap reached"]);
  s.nextBlock(HOUR);
  for (const m of [ana, cy, dee]) s.rescue(1n, m);
  const after = await s.balances(ana, cy, dee);
  assert.deepEqual(after.map((b) => b.dollars), [wraps * CAP, 1000n * DOLLAR, 1000n * DOLLAR]);
  return errorOf(refused);
});

// The next two describe limits that the contracts cannot remove. They are here so that the wording in
// contracts/LIMITS.md stays tied to what really happens.

test("known limit: a refused round shows its net, so repeating the same amounts exposes a newcomer's amount", async () => {
  const s = await Session.open([ana, cy, dee, eli]);
  const again = async () => {
    await s.join(ana, 120n * DOLLAR);
    await s.join(cy, 90n * DOLLAR);
    await s.join(dee, 200n * DOLLAR);
  };
  s.nextBlock(5);
  await again();
  const first = await closeRound(s);
  s.nextBlock(HOUR);
  for (const m of [ana, cy, dee]) s.rescue(1n, m);
  s.nextBlock(5);
  await again();
  await s.join(eli, 140n * DOLLAR);
  const second = await closeRound(s);
  assert.deepEqual([first.supply, second.supply], [410n * DOLLAR, 550n * DOLLAR]);
  assert.equal(second.supply - first.supply, 140n * DOLLAR);
  return "nets 410 and 550: the difference is Eli's 140";
});

test("known limit: two empty wallets fill the three-member minimum, and the net is then one member's exact amount", async () => {
  const s = await Session.open([ana]);
  s.nextBlock(5);
  await s.join(ana, 123_456_789n);
  for (const m of [cy, stranger]) s.tx(m, dollars, "confidentialTransferAndCall", [pool, toHex(0, { size: 32 }), "0x", "0x"], "");
  const net = await closeRound(s);
  assert.equal(net.supply, 123_456_789n);
  return "net 123.456789 is Ana's amount";
});

// ---------------------------------------------------------------- run

function writeGas(gasPriceGwei: string, block: bigint) {
  const price = parseGwei(gasPriceGwei);
  const rows = [...gasSeen].map(([label, all]) => {
    const [min, max] = [Math.min(...all), Math.max(...all)];
    return `| ${label} | ${min.toLocaleString("en-US")} | ${max.toLocaleString("en-US")} | ${Number(formatEther(BigInt(max) * price)).toFixed(6)} |`;
  });
  writeFileSync(
    new URL("../contracts/GAS.md", import.meta.url),
    `# Gas

Generated by \`pnpm sim --gas\` from the simulation suite, on live chain 97 state at block ${block}. These are simulated
figures (\`eth_simulateV1\` \`gasUsed\`), not receipts. \`settle\` and \`cash out: finalize\` run with Zama's KMS verifier
stubbed, so the real calls also pay for checking the key network's signatures (seven today); the first real settle will
give that number. Cost is the highest figure at ${gasPriceGwei} gwei.

| Transaction | Lowest | Highest | Test BNB |
|---|---:|---:|---:|
${rows.join("\n")}

A round costs each member one \`join\` or \`leave\`; anyone can send \`close\`, \`settle\` and one \`claim\` per member.
`,
  );
}

const argument = (name: string) => process.argv[process.argv.indexOf(name) + 1];
const only = process.argv.includes("--only") ? argument("--only")! : "";
const block = await pc.getBlockNumber();
console.log(`eth_simulateV1 on BSC testnet (chain 97) from block ${block}. Nothing is broadcast.`);
console.log("Venus and Zama's host contracts are live state; only the KMS verifier is stubbed, except where a case says otherwise.");
console.log(`Venus's supply cap is seeded to leave ${VENUS_ROOM.toLocaleString("en-US")} U of room.\n`);
let failed = 0;
const selected = cases.filter((c) => c.name.includes(only));
for (const c of selected) {
  const started = Date.now();
  try {
    // A failed request (a busy node, or a base block that aged out while inputs were being encrypted) is repeated once
    // from a new base block. A failed check never is.
    const detail = await c.run().catch((e) => {
      if (!(e instanceof RpcRequestError)) throw e;
      return c.run();
    });
    console.log(`PASS  ${c.name}  [${((Date.now() - started) / 1000).toFixed(1)}s]${detail ? `\n        ${detail}` : ""}`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${c.name}\n${String((e as { details?: string }).details ?? (e as Error).stack).slice(0, 1500)}`);
  }
}
console.log(`\n${selected.length - failed} of ${selected.length} cases passed`);
if (!failed && !only) {
  console.log("\nGas (lowest / highest seen):");
  for (const [label, all] of gasSeen) console.log(`  ${label.padEnd(32)} ${String(Math.min(...all)).padStart(9)} ${String(Math.max(...all)).padStart(9)}`);
  if (process.argv.includes("--gas")) writeGas("0.1", block);
}
stop();
process.exit(failed ? 1 : 0);
