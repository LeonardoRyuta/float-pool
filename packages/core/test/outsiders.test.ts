// A run file may hold wallets that are not ours: they get no name of ours and no amount. Invented data, no chain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { castFromRuns, validateRun, type Address, type Deployment, type EvidenceRun } from "../src/index.js";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;

const run = (): EvidenceRun => ({
  schema: "float.evidence/1", name: "invented", title: "invented", chainId: 97, simulated: false, startedAt: "", finishedAt: "",
  deployment: { pool: addr(9) } as Deployment,
  wallets: [{ label: "Member 1", address: addr(1), ours: false }, { label: "Keeper", address: addr(2), ours: true }],
  steps: [{ n: 1, kind: "join", actor: "Member 1", round: 5, at: "", expectStatus: "success", public: {}, hidden: ["amount joined"] }],
  rounds: [], checks: [],
});

test("a run file may hold a wallet that is not ours, and every wallet must say which it is", () => {
  assert.deepEqual(validateRun(run()), []);
  const silent = run();
  delete (silent.wallets[0] as { ours?: boolean }).ours;
  assert.match(validateRun(silent).join(), /Member 1 must say whether it is ours/);
});

test("an amount cannot be disclosed for a wallet that is not ours", () => {
  const told = run();
  told.steps[0]!.disclosedByUs = { joinDollarUnits: "1000000" };
  assert.match(validateRun(told).join(), /Member 1 is not ours/);
});

test("the cast names our wallets only", () => {
  assert.deepEqual(Object.values(castFromRuns([run()]).labels).map((l) => l.label), ["Keeper"]);
});
