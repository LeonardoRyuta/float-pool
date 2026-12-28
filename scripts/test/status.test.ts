import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { comesFirst, listRounds, pickRound, statusOf, unfinished } from "../../web/src/features/round/status.js";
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
      const impossible = v === "member" && s.key === "empty";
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
    assert.equal(/a newer round has closed since/.test(text), c.facts.passed === 1 && c.status.phase === "closed", name(c));
    assert.equal(/newer rounds have closed since/.test(text), (c.facts.passed ?? 0) > 1 && c.status.phase === "closed", name(c));
    assert.equal(!!c.status.slow, own?.step === "asking" && own.seconds >= 120, name(c));
    // Somebody else may go on: said only when the chain shows a step of seconds ago.
    if (/may go on/.test(text)) assert.ok(c.recent && c.facts.state !== "open", name(c));
    // The keeper is a condition, and only where both of its wallets sit; or it has let a ready round wait too long.
    const off = c.status.phase === "ready" && !own && !!c.facts.others && !c.facts.keeperOut && (c.facts.ready ?? 0) > 1800;
    assert.equal(/keeper is not working now/.test(text), off, name(c));
    if (/keeper/i.test(text) && !off) assert.ok(/only while it runs/.test(text) && c.facts.house, name(c));
    if (off) assert.doesNotMatch(text, /only while it runs/, name(c));
    assert.ok(c.status.because.length > 0 && c.status.because.every((b) => /^(chain|this page|not observable|not read yet): /.test(b)), name(c));
  }
});

test("our keeper: said to be off only when a round it would have closed has waited for more than 30 minutes", () => {
  const PLAIN = "Our keeper is not working now: while it runs it closes a round like this within minutes, and this one has been ready for 40 min. Do not wait for it.";
  const IF = "Our keeper does it too, but only while it runs";
  const f = { id: 47, state: "open", members: 3, minMembers: 3, viewer: "member", house: true, others: true, since: 18_000 } as const;
  const says = (more: object) => statusOf({ ...f, ...more }).detail;
  const conditional = (text: string, what: string) => assert.ok(text.includes(IF) && !/not working|Do not wait/.test(text), `${what}: ${text}`);
  conditional(says({ ready: 300 }), "ready for 5 min");
  conditional(says({ ready: 1_800 }), "ready for 30 min");
  conditional(says({}), "not read yet");
  conditional(says({ ready: 2_400, others: false }), "only house wallets");
  conditional(says({ ready: 2_400, keeperOut: true }), "the notice about test BNB says it already");
  assert.equal(says({ ready: 2_400 }), `It has 3 members, so it can close, and anyone can do it: press the button now. ${PLAIN}`);
  assert.ok(says({ ready: 2_400, house: false, viewer: "other" }).endsWith(PLAIN), "it closes rounds without house wallets too");
  assert.match(says({ ready: 18_000 }), /has been ready for 5 h\. Do not wait for it\.$/);
  // Two members: nothing about closing by the keeper, however old the round.
  for (const viewer of VIEWERS) assert.doesNotMatch(statusOf({ ...f, viewer, members: 2, ready: 2_400 }).detail, /keeper|wait for it/);
  // At work, or closed: not this sentence.
  assert.doesNotMatch(says({ ready: 2_400, own: { step: "closing", seconds: 1 } }), /keeper/);
  assert.doesNotMatch(says({ ready: 2_400, state: "closed", since: 2_400 }), /not working/);
});

test("every cell: money that waits has a way on, and the button fits the state", () => {
  for (const c of CELLS) {
    const { phase, action, busy } = c.status;
    const wants = { filling: c.viewer === "member" ? "take-back" : null, ready: "finish", closed: "finish", asking: "finish", answered: "finish", refused: "retry", late: "rescue", rescued: null, settled: null, unpaid: "payout", paid: c.viewer === "member" ? "balance" : null }[phase];
    assert.equal(action, c.viewer === "visitor" && wants ? (busy ? null : "wallet") : wants, name(c));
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

test("numbers: none, one and more read right wherever a count is in a sentence", () => {
  const agree = (text: string, what: string) => {
    assert.doesNotMatch(text, /\b1 (more )?(members|rounds|days|wallets)\b|\b(0|[2-9]|\d\d+) (more )?(member|round|wallet)\b|\b(0|[2-9]) members? joins\b|\b0 (s|min|h|more)\b|\brounds \d+ (has|waits|is)\b/, `${what}: ${text}`);
    assert.doesNotMatch(text, /undefined|NaN|-\d/, `${what}: ${text}`);
  };
  for (const viewer of VIEWERS)
    for (const state of ["open", "closed", "settled"] as const)
      for (const minMembers of [1, 2, 3, 4])
        for (const members of [0, 1, 2, 3, 4])
          for (const n of [0, 1, 2, 3]) {
            if (state !== "open" && members < minMembers) continue; // it could not have closed
            for (const since of [0, 0.4, 1, 59, 60, 100, 5_400, 90_000, 172_800]) {
              const f = { id: 5, state, members, minMembers, viewer, since, passed: n, unpaid: Math.min(n, members), house: true, rescueAt: "15:02" };
              const s = statusOf(f);
              agree(`${s.headline} ${s.detail}`, JSON.stringify(f));
              if (s.phase === "closed") assert.equal(/newer/.test(s.detail) ? /a newer round has|newer rounds have/.exec(s.detail)![0] : "", ["", "a newer round has", "newer rounds have", "newer rounds have"][n]);
            }
            for (const seconds of [0, 1, 130, 5_400]) agree(statusOf({ id: 5, state: "closed", members: 3, minMembers: 3, viewer, usual: n, own: { step: "asking", seconds } }).detail, `asking ${seconds}`);
          }
  for (const { facts, says } of NOTES) agree(says, JSON.stringify(facts));
  assert.deepEqual([[4], [4, 5], [4, 5, 7]].map(listRounds), ["round 4", "rounds 4 and 5", "rounds 4, 5 and 7"]);
});

test("a round with only payouts left comes before a new one for whoever is owed, not for everybody for good", () => {
  const unpaid = (since: number) => statusOf({ id: 5, state: "settled", members: 3, minMembers: 3, viewer: "other", unpaid: 1, since });
  assert.deepEqual([comesFirst(unpaid(12), false), comesFirst(unpaid(600), false), comesFirst(unpaid(600), true)], [true, false, true]);
  for (const c of CELLS) if (unfinished(c.status) && c.status.phase !== "unpaid") assert.ok(comesFirst(c.status, false), name(c));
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
    const seen = { id: 45, status: c.status, mine: c.viewer === "member", owed: c.viewer === "member" };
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
