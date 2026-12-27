import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pickRound, statusOf, unfinished } from "../../web/src/features/round/status.js";
import { CELLS, FILE, markdown, NOTES, PICKS, STATES, VIEWERS } from "./states.js";

const said = (c: (typeof CELLS)[number]) => [c.status.headline, c.status.detail, c.status.slow, c.status.net, c.status.outside, c.status.steps.now].filter(Boolean).join(" ");
const name = (c: (typeof CELLS)[number]) => `${c.state.key}, ${c.viewer}, ${c.recent ? "lately" : "long ago"}: ${said(c)}`;

test("docs/STATES.md is the table of this code", () => {
  assert.equal(readFileSync(FILE, "utf8").replace(/\r/g, ""), markdown(), "run: npx tsx scripts/test/states.ts");
});

test("the table has every phase, viewer and age", () => {
  const phases = new Set(CELLS.map((c) => c.status.phase));
  for (const p of ["filling", "ready", "closed", "asking", "answered", "refused", "late", "rescued", "settled", "unpaid", "paid"]) assert.ok(phases.has(p as never), p);
  for (const s of STATES)
    for (const v of VIEWERS) {
      const cells = CELLS.filter((c) => c.state === s && c.viewer === v).length;
      const impossible = (v === "visitor" && s.ownOnly) || (v === "member" && s.key === "empty");
      assert.equal(cells, impossible ? 0 : 2, `${s.key} ${v}`);
    }
});

test("every cell: a cause is named only where this page has seen it", () => {
  for (const c of CELLS) {
    const text = said(c);
    const { own, refused } = c.facts;
    if (!own) assert.doesNotMatch(text, /This page is|has been asking|no answer yet|being decrypted|waiting for Zama/i, name(c));
    if (!refused || own) assert.doesNotMatch(text, /refused|too little|further than/i, name(c));
    assert.doesNotMatch(text, /slow|usual|longer|nothing to do|nobody has|will settle|by itself/i, name(c));
    if (!own) assert.equal(c.status.steps.spinner, false, name(c));
    if (c.status.steps.spinner) assert.match(c.status.because.join(), /this page:/, name(c));
    // Waiting for an answer is long only once it has been long.
    assert.equal(/newer rounds have closed/.test(text), !!c.facts.passed && c.status.phase === "closed", name(c));
    assert.equal(!!c.status.slow, own?.step === "asking" && own.seconds >= 120, name(c));
    // Somebody else may go on: said only when the chain shows a step of seconds ago.
    if (/may go on/.test(text)) assert.ok(c.recent && c.facts.state !== "open", name(c));
    // The keeper is a condition, and only where both of its wallets sit.
    if (/keeper/i.test(text)) assert.ok(/only while it runs/.test(text) && c.facts.house, name(c));
    assert.ok(c.status.because.length > 0 && c.status.because.every((b) => /^(chain|this page|not observable|not read yet): /.test(b)), name(c));
  }
});

test("every cell: money that waits has a way on, and the button fits the state", () => {
  for (const c of CELLS) {
    const { phase, action, busy } = c.status;
    const wants = { filling: c.viewer === "member" ? "take-back" : null, ready: "finish", closed: "finish", asking: "finish", answered: "finish", refused: "retry", late: "rescue", rescued: null, settled: null, unpaid: "payout", paid: c.viewer === "member" ? "balance" : null }[phase];
    assert.equal(action, c.viewer === "visitor" && wants ? "wallet" : wants, name(c));
    assert.equal(busy, !!c.facts.own, name(c));
    if (busy) assert.doesNotMatch(said(c).replace("anyone can press Rescue", ""), /press|Next:/, `at work already: ${name(c)}`);
    if (["closed", "refused"].includes(phase)) assert.match(said(c), /not settled by 15:02, anyone can press Rescue/, name(c));
    assert.equal(unfinished(c.status), !!wants && !["take-back", "balance"].includes(wants), name(c));
    assert.doesNotMatch(said(c), /undefined|NaN| {2}|\.\.| \./, name(c));
  }
});

test("a figure that is not read yet leaves no hole and no claim", () => {
  const f = { id: 5, state: "closed", members: 3, minMembers: 3, viewer: "other" } as const;
  assert.equal(statusOf(f).detail, "It closed and is not settled. Anyone can finish it, and then everyone in it is paid out.");
  assert.doesNotMatch(statusOf({ ...f, state: "settled" }).headline, /paid/);
});

test("several rounds: the box is about the right one, and names every other that waits", () => {
  for (const p of PICKS) {
    const pick = pickRound(p.rounds, !!p.own);
    assert.equal(pick?.id ?? null, p.box, p.when);
    assert.deepEqual((pick?.also.match(/\d+/g) ?? []).map(Number), p.also, p.when);
  }
});

test("an older round that waits is never without a box for its member, a visitor or another wallet", () => {
  for (const c of CELLS.filter((c) => c.facts.passed && c.viewer !== "payee" && !(c.recent && c.viewer !== "member"))) {
    const seen = { id: 45, status: c.status, mine: c.viewer === "member" };
    assert.equal(pickRound([seen], false)?.id, 45, name(c));
    assert.ok(unfinished(c.status), name(c));
  }
});

test("the note about a new round never stands above a round that can be finished", () => {
  assert.ok(NOTES.length > 10);
  for (const { facts: f, says } of NOTES) {
    assert.equal(says === "", f.unfinished || f.company === "enough", JSON.stringify(f));
    if (/keeper/.test(says)) assert.match(says, /If our keeper is running|only while our keeper runs/);
    if (f.settledIn) assert.doesNotMatch(says, /You could not/);
  }
});
