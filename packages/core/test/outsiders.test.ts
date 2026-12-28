// A run file may hold wallets that are not ours: they get no name of ours and no amount. Invented data, no chain.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { castFromRuns, oursAmongOthers, validateRun, type Address, type Deployment, type EvidenceRun } from "../src/index.js";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;

const run = (): EvidenceRun => ({
  schema: "float.evidence/1", name: "invented", title: "invented", chainId: 97, simulated: false, startedAt: "", finishedAt: "",
  deployment: { pool: addr(9) } as Deployment,
  wallets: [
    ...[1, 3, 4].map((n, i) => ({ label: `Member ${i + 1}`, address: addr(n), ours: false })),
    { label: "Keeper", address: addr(2), ours: true },
  ],
  steps: [{ n: 1, kind: "join", actor: "Member 1", round: 5, at: "", expectStatus: "success", public: {}, hidden: ["amount joined"] }],
  rounds: [{ id: 5, members: [addr(1), addr(3), addr(4)], direction: "supply", net: "1", unit: "dollar" }], checks: [],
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

const refused = (change: (r: EvidenceRun) => void, why: RegExp) => {
  const changed = run();
  change(changed);
  assert.match(validateRun(changed).join(), why);
};

test("a run of outside wallets is refused when the file says more, or other, than we know", () => {
  refused((r) => (r.wallets[0]!.ours = true), /none of them marked ours/);
  refused((r) => r.rounds[0]!.members.pop(), /at least three members/);
  refused((r) => (r.rounds = []), /needs its round/);
  refused((r) => { r.name = "independent-01"; r.wallets.forEach((w) => (w.ours = true)); }, /none of them marked ours/);
  refused((r) => (r.steps[0]!.public = { joinDollarUnits: "1000000" }), /amount we do not know/);
  refused((r) => (r.steps[0]!.note = "joined with 123.45"), /name an amount/);
  refused((r) => (r.notes = "Ana put in 80 U"), /name an amount/);
  refused((r) => (r.checks = [{ name: "sum", pass: true, detail: "123.45 in" }]), /name an amount/);
});

test("a wallet marked as not ours that is on a list of ours is found", () => {
  assert.deepEqual(oursAmongOthers(run(), [addr(2)]), []);
  assert.deepEqual(oursAmongOthers(run(), [addr(3).toUpperCase().replace("0X", "0x")]), [`Member 2 (${addr(3)})`]);
});

test("a broken entry is a problem in the list, never a crash", () => {
  refused((r) => (r.rounds = [{ id: 2 } as never]), /members must be addresses/);
  refused((r) => delete (r.wallets[0] as { address?: string }).address, /has no address/);
  refused((r) => (r.wallets = [null as never]), /not an object/);
  refused((r) => (r.steps = [null as never]), /not an object/);
  refused((r) => (r.checks = [{} as never]), /needs a name/);
  refused((r) => (r.steps[0]!.public = { members: 3 as never }), /hold text/);
});

// CI runs this: a committed run file that the site would drop, or that calls a wallet of ours somebody else's, fails here.
test("every committed run file is valid, and none calls a wallet of ours somebody else's", () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8"));
  const runs = readdirSync(new URL("../../../evidence/runs/", import.meta.url)).filter((f) => f.endsWith(".json")).map((f) => read(`evidence/runs/${f}`) as EvidenceRun);
  for (const r of runs) assert.deepEqual(validateRun(r), [], r.name);
  const ours = [
    ...[...read("evidence/wallets.json"), ...read("web/public/guest-wallets.json")].map((w: { address: string }) => w.address),
    ...Object.keys(read("evidence/casts.json").labels),
    ...runs.flatMap((r) => r.wallets.filter((w) => w.ours).map((w) => w.address)),
  ];
  for (const r of runs) assert.deepEqual(oursAmongOthers(r, ours), [], r.name);
});
