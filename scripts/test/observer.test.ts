import assert from "node:assert/strict";
import { test } from "node:test";
import type { EvidenceRun, EvidenceStep } from "@float/core";
import { impliedBy, observe } from "../lib/observer.js";

const A = (n: number) => `0x${String(n).padStart(40, "0")}` as const;
const wallets = [["Ana", 1], ["Ben", 2], ["Eli", 3]].map(([label, n]) => ({ label: label as string, address: A(n as number), ours: true as const }));
const runOf = (steps: Partial<EvidenceStep>[]): EvidenceRun =>
  ({ wallets, steps: steps.map((s, i) => ({ n: i + 1, at: "", expectStatus: "success", public: {}, hidden: [], ...s })), rounds: [] }) as unknown as EvidenceRun;

const paid = { kind: "pay", actor: "Ana", public: { to: "Ben" }, disclosedByUs: { payDollarUnits: "80000000" } } as const;
const cashOut = (units: string) => ({ kind: "cashOutFinalize", actor: "Ben", public: { cashOutDollarUnits: units } }) as const;
const only = (steps: Partial<EvidenceStep>[], history: Partial<EvidenceStep>[][] = []) => {
  const run = runOf(steps);
  return observe(run, [...history.map(runOf), run], [], [])[0]!;
};

test("cashing out 30 of 80 pins nothing, and says at least 30", () => {
  const h = only([paid, cashOut("30000000")]);
  assert.equal(h.pinned, null);
  assert.match(h.implied.join(), /paid at least 30\.00/);
});

test("a run with only the cash-out still says at least 30, and never the 80", () => {
  const run = runOf([cashOut("30000000")]);
  assert.deepEqual(observe(run, [run], [], []), []);
  const said = impliedBy(run, [run], [], []).map((i) => i.text).join();
  assert.match(said, /paid at least 30\.00/);
  assert.doesNotMatch(said, /80/);
});

test("cashing out all 80 pins the payment, and no run may do that silently", () => {
  const h = only([paid, cashOut("80000000")]);
  assert.match(h.pinned!, /Ben took out 80\.00/);
  assert.equal(h.intended, false);
});

test("a public exit pins the join; the run has to say it is intended", () => {
  const join = { kind: "join", actor: "Eli", disclosedByUs: { joinDollarUnits: "140000000" } } as const;
  const exit = (intended: boolean): Partial<EvidenceStep>[] => [
    { kind: "publicExitRequest", actor: "Eli", public: intended ? { intendedDisclosure: "yes" } : {} },
    { kind: "publicExitRedeem", actor: "Eli", public: { exitDollarUnits: "140012000" } },
  ];
  assert.equal(only([join, ...exit(false)]).intended, false);
  assert.ok(only([join, ...exit(false)]).pinned);
  assert.equal(only([join, ...exit(true)]).intended, true);
});

test("wrapping exactly the amount joined with is caught, also when the wrap is in an earlier run", () => {
  const join = { kind: "join", actor: "Ana", disclosedByUs: { joinDollarUnits: "120000000" } } as const;
  const wrap = (units: string) => ({ kind: "wrap", actor: "Ana", public: { wrappedDollarUnits: units } }) as const;
  assert.ok(only([join], [[wrap("120000000")]]).pinned);
  assert.equal(only([join], [[wrap("1000000000")]]).pinned, null);
});
