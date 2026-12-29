// Reveal warnings and inference rules: pure functions over figures a reader could have.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HOUSE_RANGES, inferences, revealRisk, startRun, validateRun, type Address, type Deployment, type PublicRound } from "../src/index.js";

const D = 1_000_000n;
const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const [ANA, BEN, CY, H1, H2] = [addr(0xa), addr(0xb), addr(0xc), addr(0xe1), addr(0xe2)];
const kindsOf = (i: Parameters<typeof revealRisk>[0]) => revealRisk(i).map((r) => r.kind);

test("revealRisk: all 80 of 80 with nothing made private is everythingYouWerePaid and suggests a part; 30 is fine", () => {
  const ben = { privateDollarUnits: 80n * D, madePrivate: 0n };
  const [risk, ...rest] = revealRisk({ ...ben, amountDollarUnits: 80n * D });
  assert.equal(risk!.kind, "everythingYouWerePaid");
  assert.match(risk!.message, /paid 80\.00/);
  assert.deepEqual(rest, []);
  assert.ok(risk!.suggestDollarUnits! > 0n && risk!.suggestDollarUnits! < 80n * D);
  assert.deepEqual(revealRisk({ ...ben, amountDollarUnits: risk!.suggestDollarUnits! }), []);
  assert.deepEqual(revealRisk({ ...ben, amountDollarUnits: 30n * D }), []);
  // The balance after a round is a hair under 80; typing 80.00, or leaving a fraction of a cent, changes nothing.
  assert.deepEqual(kindsOf({ ...ben, privateDollarUnits: 79_997_412n, amountDollarUnits: 80n * D }), ["everythingYouWerePaid"]);
  assert.deepEqual(kindsOf({ ...ben, amountDollarUnits: 79_995_000n }), ["everythingYouWerePaid"]);
  // Somebody who made 1,000 private themselves may cash out everything without showing a payment.
  assert.deepEqual(kindsOf({ amountDollarUnits: 80n * D, privateDollarUnits: 80n * D, madePrivate: 1000n * D }), []);
});

test("revealRisk: an amount equal to the last payment, exit or join is flagged, others are not", () => {
  const i = {
    privateDollarUnits: 900n * D, madePrivate: 1000n * D,
    lastIncomingDollarUnits: 80n * D, lastExitDollarUnits: 200n * D, lastJoinDollarUnits: 100n * D,
  };
  assert.deepEqual(kindsOf({ ...i, amountDollarUnits: 80_001_600n }), ["equalsIncomingPayment"]);
  assert.deepEqual(kindsOf({ ...i, amountDollarUnits: 199_996_000n }), ["equalsLastExit"]);
  assert.deepEqual(kindsOf({ ...i, amountDollarUnits: 100n * D }), ["equalsYourJoin"]);
  assert.deepEqual(kindsOf({ ...i, amountDollarUnits: 81n * D }), []);
  assert.deepEqual(kindsOf({ ...i, amountDollarUnits: 0n }), []);
  // Half of 200 is the last join, so the suggestion has to be something else.
  const suggested = revealRisk({ ...i, amountDollarUnits: 200n * D })[0]!.suggestDollarUnits!;
  assert.deepEqual(revealRisk({ ...i, amountDollarUnits: suggested }), []);
});

const joined = { joined: true, left: false };
const left = { joined: false, left: true };
const round = (kinds: PublicRound["kinds"], more: Partial<PublicRound> = {}): PublicRound => ({
  id: 5, state: "settled", rescueOpen: false, members: Object.keys(kinds) as Address[], kinds,
  sharesPerDollar: 1_000_000_000n, dollarsPerShare: 1_000_000_000n, netSupply: 0n, netRedeem: 0n, ...more,
});
const only = (r: PublicRound, house: Address[] = []) => inferences({ rounds: [r], facts: {}, house });

test("inferences: made nothing private and 30 public gives 'was paid at least 30'", () => {
  const facts = { [BEN]: { madePrivate: 0n, madePublic: 30n * D }, [ANA]: { madePrivate: 1000n * D, madePublic: 30n * D }, [CY]: { madePrivate: 0n, madePublic: 0n } };
  const found = inferences({ rounds: [], facts, house: [] });
  assert.equal(found.length, 1);
  assert.deepEqual([found[0]!.subject, found[0]!.who, found[0]!.lowDollarUnits, found[0]!.highDollarUnits], [BEN, "outsider", 30n * D, undefined]);
  assert.match(found[0]!.text, /was paid at least 30\.00/);
});

test("inferences: a member knows the others' sum, and N-1 seats know the last amount", () => {
  const found = only(round({ [ANA]: joined, [BEN]: left, [CY]: joined }, { netSupply: 220n * D }));
  assert.deepEqual(found.map((x) => [x.subject, x.who, x.round]), [["round", "member", 5], ["round", "twoSeats", 5]]);
  assert.match(found[0]!.text, /other 2/);
  assert.match(found[1]!.text, /2 of the 3 seats/);
  // True from close on, before anything is settled; nothing to say while the round is open.
  assert.equal(only(round({ [ANA]: joined, [BEN]: left, [CY]: joined }, { state: "closed" })).length, 2);
  assert.deepEqual(only(round({ [ANA]: joined, [BEN]: left, [CY]: joined }, { state: "open" })), []);
});

test("inferences: two house joins put a visitor between net minus 240 and net minus 80", () => {
  assert.deepEqual(HOUSE_RANGES, { joinMin: 40n * D, joinMax: 120n * D, leaveMin: 40n * D, leaveMax: 120n * D });
  const visitor = { [H1]: joined, [H2]: joined, [ANA]: joined };
  const bound = (r: PublicRound) => only(r, [H1, H2]).find((x) => x.who === "outsider");
  const wide = bound(round(visitor, { netSupply: 250n * D }))!;
  assert.deepEqual([wide.subject, wide.lowDollarUnits, wide.highDollarUnits], [ANA, 10n * D, 170n * D]);
  assert.match(wide.text, /between 10\.00 and 170\.00/);
  assert.deepEqual([bound(round(visitor, { netSupply: 100n * D }))!.lowDollarUnits, bound(round(visitor, { netSupply: 100n * D }))!.highDollarUnits], [0n, 20n * D]);
  assert.equal(only(round(visitor, { netSupply: 250n * D }), [H1, H2]).find((x) => x.who === "twoSeats")!.subject, ANA);
  // Before the net is known the rule itself is stated, without numbers.
  const open = bound(round(visitor, { state: "open" }))!;
  assert.equal(open.lowDollarUnits, undefined);
  assert.match(open.text, /is 80\.00 to 240\.00 U less than the round's net\.$/);
  // One house wallet each way, the other mixes, and the direction of the net said wherever it can be either.
  const rule = (h1: typeof joined, h2: typeof joined, me: typeof joined) => bound(round({ [H1]: h1, [H2]: h2, [ANA]: me }, { state: "open" }))!.rule;
  assert.equal(rule(joined, left, joined), "at most 80.00 U above or below the round's net into Venus (below zero if money came out)");
  assert.equal(rule(joined, left, left), "at most 80.00 U above or below the round's net out of Venus (below zero if money went in)");
  assert.equal(rule(left, left, joined), "80.00 to 240.00 U more than the round's net into Venus (below zero if money came out)");
  assert.equal(rule(joined, joined, left), "80.00 to 240.00 U more than the round's net out of Venus (below zero if money went in)");
  assert.equal(rule(left, left, left), "80.00 to 240.00 U less than the round's net");
  // Nothing to bound when two members are not ours, or the visitor went both ways.
  assert.equal(bound(round({ ...visitor, [CY]: joined })), undefined);
  assert.equal(bound(round({ ...visitor, [ANA]: { joined: true, left: true } })), undefined);
});

test("inferences: the house bound contains the true amount for every mix of joins and leaves", () => {
  const sharesPerDollar = 997_685_365n, dollarsPerShare = 1_002_279_954n; // a real rate, 20 ppm withheld on both
  for (const [kinds, house, amount] of [
    [{ [H1]: joined, [H2]: joined, [ANA]: joined }, [40n, 120n], 100n], [{ [H1]: joined, [H2]: joined, [ANA]: left }, [40n, 50n], 120n],
    [{ [H1]: left, [H2]: joined, [ANA]: joined }, [120n, 40n], 100n], [{ [H1]: left, [H2]: left, [ANA]: left }, [40n, 120n], 77n],
    [{ [H1]: left, [H2]: left, [ANA]: joined }, [60n, 60n], 500n],
  ] as [PublicRound["kinds"], [bigint, bigint], bigint][]) {
    // The contract's own arithmetic: exits are share units worth the stated dollars at the live rate.
    let [joins, exits] = [0n, 0n];
    for (const [who, dollars] of [[H1, house[0]], [H2, house[1]], [ANA, amount]] as const)
      if (kinds[who]!.joined) joins += dollars * D;
      else exits += (dollars * D * 1_000_020_000n * sharesPerDollar) / 10n ** 18n;
    const owed = (exits * dollarsPerShare) / 1_000_000_000n;
    const net = joins >= owed ? { netSupply: joins - owed, netRedeem: 0n } : { netSupply: 0n, netRedeem: exits - (joins * sharesPerDollar) / 1_000_000_000n };
    const b = only(round(kinds, { ...net, sharesPerDollar, dollarsPerShare }), [H1, H2]).find((x) => x.who === "outsider")!;
    assert.ok(b.lowDollarUnits! <= amount * D && amount * D <= b.highDollarUnits!, `${amount} is outside ${b.text}`);
  }
});

test("publicExit steps are evidence step kinds", () => {
  const d = { pool: addr(1) } as Deployment;
  const rec = startRun("x", "t", d, [{ label: "Dee", address: ANA, ours: true }]);
  for (const kind of ["publicExitRequest", "publicExitFinalize", "publicExitRedeem"] as const) rec.step({ kind, actor: "Dee" });
  assert.deepEqual(validateRun(rec.run()), []);
});
