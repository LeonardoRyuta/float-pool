import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MATCH_TOLERANCE } from "@float/core";
import { amountsOf, CHECKED, comesFirst, did, FINAL, joinNote, listRounds, moving, notAdding, notOnChain, oneSided, pickRound, readHere, span, statusOf, unfinished, whose, withVenus } from "../../web/src/features/round/status.js";
import { CELLS, FILE, markdown, NOTES, PICKS, STATES, VIEWERS } from "./states.js";

const said = (c: (typeof CELLS)[number]) => [c.status.headline, c.status.detail, c.status.stuck, c.status.slow, c.status.net, c.status.outside, c.status.steps.now].filter(Boolean).join(" ");
const name = (c: (typeof CELLS)[number]) => `${c.state.key}, ${c.viewer}, ${c.recent ? "lately" : "long ago"}: ${said(c)}`;
const KEEPER = "While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it.";
const RESCUE_RULE = "If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back.";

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
    // What the chain shows of a long wait, and the one sentence about our keeper beside it; both checked on their own below.
    const WAITED = /It has 3 members, and nobody has closed it for [^.]+\. Anyone can\./;
    assert.doesNotMatch(text.replace(WAITED, "").replace(KEEPER, "").replace(/Our keeper usually tries too, but only while it runs/, ""), /slow|usual|longer|nothing to do|nobody has|will settle|by itself/i, name(c));
    if (!own) assert.equal(c.status.steps.spinner, false, name(c));
    if (c.status.steps.spinner) assert.match(c.status.because.join(), /this page:/, name(c));
    // Waiting for an answer is long only once it has been long.
    assert.equal(/a newer round has closed since/.test(text), c.facts.passed === 1 && c.status.phase === "closed", name(c));
    assert.equal(/newer rounds have closed since/.test(text), (c.facts.passed ?? 0) > 1 && c.status.phase === "closed", name(c));
    assert.equal(!!c.status.slow, own?.step === "asking" && own.seconds >= 120, name(c));
    // Somebody else may go on: said only when the chain shows a step of seconds ago.
    if (/may go on/.test(text)) assert.ok(c.recent && c.facts.state !== "open", name(c));
    // An open round: about the keeper only once its time is read, only what it does while it runs, and only in the fold.
    // A closed one: the keeper is a condition, and only where both of its wallets sit; after a long wait, only "do not wait".
    const ready = c.status.phase === "ready" && !own;
    const waits = c.status.phase === "closed" && !own && !c.facts.noKeeper && (c.facts.since ?? 0) > 1800;
    assert.equal(WAITED.test(c.status.detail), ready && (c.facts.ready ?? 0) > 1800, name(c));
    assert.equal(c.status.stuck.includes(KEEPER), ready && c.facts.ready !== undefined && !!c.facts.others && !c.facts.noKeeper, name(c));
    if (c.facts.state === "open") assert.doesNotMatch(c.status.headline + c.status.detail, /keeper|probably/i, name(c));
    assert.doesNotMatch(text, /probably/, name(c));
    assert.equal(/Do not wait for our keeper: anyone can try to finish it\./.test(text), waits, name(c));
    assert.doesNotMatch(text, /keeper (is|has) (not|stopped|off|on)\b/i, name(c));
    if (/keeper/i.test(text) && !ready && !waits) assert.ok(/only while it runs/.test(text) && c.facts.house, name(c));
    if (waits) assert.doesNotMatch(text, /only while it runs/, name(c));
    assert.ok(c.status.because.length > 0 && c.status.because.every((b) => /^(chain|this page|not observable|not read yet): /.test(b)), name(c));
  }
});

test("a round that can close: at most 30 words in view, the end of taking back among them, and the rescue rule in the fold", () => {
  const ready = CELLS.filter((c) => c.status.phase === "ready" && !c.status.busy);
  assert.ok(ready.length > 40);
  for (const c of ready) {
    assert.ok(c.status.detail.split(/\s+/).length <= 30, `${c.status.detail.split(/\s+/).length} words: ${name(c)}`);
    assert.match(c.status.detail, /Once it closes, nobody can take their part back\./, name(c));
    assert.doesNotMatch(c.status.detail, /Rescue/, name(c));
    assert.ok(c.status.stuck.endsWith(RESCUE_RULE), name(c));
  }
  for (const c of CELLS) if (!ready.includes(c)) assert.equal(c.status.stuck, "", name(c));
});

test("one member short of the minimum: whoever is not in the round reads, before joining, that a close is final", () => {
  const short = CELLS.filter((c) => c.status.phase === "filling" && c.facts.members === 2);
  assert.equal(short.length, 8);
  for (const c of short)
    if (c.viewer === "member") assert.match(c.status.detail, /You can take your part back until it closes\./, name(c));
    else assert.equal(c.status.detail, "One more member and it can close. Once it closes, nobody can take their part back.", name(c));
  for (const minMembers of [2, 4]) assert.match(statusOf({ id: 5, state: "open", members: minMembers - 1, minMembers, viewer: "other" }).detail, /Once it closes, nobody can take their part back\.$/);
});

test("the form for joining says of a round what its card says, and calls a join the start only for whoever cannot pay yet", () => {
  const f = { id: 47, state: "open", minMembers: 3, viewer: "other", house: true, others: true } as const;
  const note = (members: number, first: boolean) => joinNote(statusOf({ ...f, members, ready: 2_400 }), first);
  assert.deepEqual(note(2, true), { lead: "Start here: join the open round with 100.", text: "Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back." });
  assert.equal(note(2, false).lead, "Join the open round with 100.");
  for (const first of [true, false]) {
    const { lead, text } = note(3, first);
    assert.equal(lead, "Round 47 can close.");
    assert.equal(text, 'It has 3 members, and nobody has closed it for 40 min. Anyone can. Once it closes, nobody can take their part back. You can join it first.');
  }
});

test("our keeper: nothing before the time is read, then one sentence that stays, and never a guess at the cause", () => {
  const FINAL = "Once it closes, nobody can take their part back.";
  const IF = /Our keeper usually tries too, but only while it runs/;
  const f = { id: 47, state: "open", members: 3, minMembers: 3, viewer: "member", house: true, others: true, since: 18_000 } as const;
  const says = (more: object) => statusOf({ ...f, ...more }).detail;
  const conditional = (text: string, what: string) => assert.ok(IF.test(text) && !/probably|Do not wait/.test(text), `${what}: ${text}`);
  const folded = (more: object) => statusOf({ ...f, ...more }).stuck;
  const SHORT = `It has 3 members, so it can close, and anyone can do it. ${FINAL}`;
  assert.equal(says({}), SHORT, "not read yet");
  assert.equal(folded({}), RESCUE_RULE, "not read yet: nothing about the keeper");
  assert.equal(says({ ready: 1_800 }), SHORT, "ready for 30 min");
  assert.equal(says({ ready: 2_400 }), `It has 3 members, and nobody has closed it for 40 min. Anyone can. ${FINAL}`);
  assert.match(says({ ready: 68_400 }), /nobody has closed it for 19 h\./);
  // The same words however long it has been, so that nothing said about the keeper is taken back.
  for (const ready of [0, 300, 1_800, 2_400, 68_400]) assert.equal(folded({ ready }), `${KEEPER} ${RESCUE_RULE}`, `${ready}`);
  assert.equal(folded({ ready: 2_400, house: false, viewer: "other" }), `${KEEPER} ${RESCUE_RULE}`, "it closes rounds without house wallets too");
  assert.equal(folded({ ready: 2_400, others: false }), RESCUE_RULE, "only house wallets: it closes no such round");
  assert.equal(folded({ ready: 2_400, noKeeper: true }), RESCUE_RULE, "the notice about test BNB says it already");
  // Two members: nothing about closing by the keeper, however old the round.
  for (const viewer of VIEWERS) assert.doesNotMatch(statusOf({ ...f, viewer, members: 2, ready: 2_400 }).detail, /keeper|wait for it/);
  // At work: nothing about the keeper.
  assert.doesNotMatch(says({ ready: 2_400, own: { step: "closing", seconds: 1 } }), /keeper/);
  assert.equal(folded({ ready: 2_400, own: { step: "closing", seconds: 1 } }), "");
  // Closed: how long, and not to wait, but no guess at the cause.
  const shut = { state: "closed", rescueAt: "15:02" };
  const RESCUE = "If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back.";
  assert.equal(says({ ...shut, since: 2_400 }), `It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. ${RESCUE}`);
  assert.equal(says({ ...shut, since: 2_400, house: false }), says({ ...shut, since: 2_400 }), "it finishes rounds without house wallets too");
  conditional(says({ ...shut, since: 1_800 }), "closed for 30 min");
  assert.doesNotMatch(says({ ...shut, since: undefined }), /keeper/, "how long ago is not read yet");
  conditional(says({ ...shut, since: 2_400, noKeeper: true }), "no keeper here, or the notice says it already");
  // What this page did itself is a known cause, and stays.
  const refused = says({ ...shut, since: 2_400, refused: { reason: "VenusError", at: "14:05" } });
  assert.match(refused, /When this page tried at 14:05, Venus refused the transfer/);
  assert.doesNotMatch(refused, /keeper/);
  assert.doesNotMatch(says({ ...shut, since: 2_400, own: { step: "asking", seconds: 130 } }), /keeper/);
});

test("every cell: nothing promises that a closed round can be finished, and what happens if it cannot is said", () => {
  for (const c of CELLS) {
    const { phase, busy } = c.status;
    const text = said(c);
    if (c.facts.state === "closed" && phase !== "rescued") {
      assert.doesNotMatch(text, /can finish|then everyone|(is|are|gets?) paid|for someone to finish|Next: finish|will (settle|pay|be paid)/i, name(c));
      if (/paid out/.test(text)) assert.match(text, /Once it is settled, everyone in it can be paid out\./, name(c));
    }
    // This page's own run is further than the round it read last: nothing is offered, and nothing said about how it ends.
    if (phase === "closed" && busy) assert.match(text, /^[^:]*This page is finishing round \d+\. The round is closed now, and this page goes on\./, name(c));
    if (phase === "closed" && !busy) {
      assert.match(text, c.recent && (c.facts.since ?? 0) < 60 ? /anyone else can try as well\./ : /(A|a)nyone can try to finish it\./, name(c));
      assert.match(text, /If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back\./, name(c));
    }
    // Before the close, because afterwards nobody can take their part back.
    if (phase === "ready" && !busy) assert.match(text, /Once it closes, nobody can take their part back\..* If the round is not settled within one hour after it closes, anyone can press Rescue/, name(c));
    if (c.facts.state === "open") assert.doesNotMatch(text, /at any time/, name(c));
  }
  for (const { says } of NOTES) assert.doesNotMatch(says, /back at any time/);
  const demo = statusOf({ id: 5, state: "open", members: 3, minMembers: 3, viewer: "member", rescueWait: "two minutes" }).stuck;
  assert.match(demo, /not settled within two minutes/);
});

test("a time that has passed is never said longer than it was", () => {
  assert.deepEqual([0.2, 45, 119, 2_399, 5_399, 5_400, 23_640, 172_799, 260_000].map(span), ["a moment", "45 s", "1 min", "39 min", "89 min", "1 h", "6 h", "47 h", "3 days"]);
});

test("every cell: money that waits has a way on, and the button fits the state", () => {
  for (const c of CELLS) {
    const { phase, action, busy } = c.status;
    const wants = { filling: c.viewer === "member" ? "take-back" : null, ready: "finish", closed: "finish", asking: "finish", answered: "finish", refused: "retry", late: "rescue", rescued: null, settled: null, unpaid: "payout", paid: c.viewer === "member" ? "balance" : null }[phase];
    assert.equal(action, c.viewer === "visitor" && wants ? (busy ? null : "wallet") : wants, name(c));
    assert.equal(busy, !!c.facts.own, name(c));
    if (busy) assert.doesNotMatch(said(c).replace("anyone can press Rescue", ""), /press|Next:/, `at work already: ${name(c)}`);
    if (["closed", "refused"].includes(phase) && !busy) assert.match(said(c), /not settled by 15:02, anyone can press Rescue/, name(c));
    assert.equal(unfinished(c.status), !!wants && !["take-back", "balance"].includes(wants), name(c));
    assert.doesNotMatch(said(c), /undefined|NaN| {2}|\.\.| \./, name(c));
  }
});

test("a figure that is not read yet leaves no hole and no claim", () => {
  const f = { id: 5, state: "closed", members: 3, minMembers: 3, viewer: "other" } as const;
  assert.equal(statusOf(f).detail, "It closed and is not settled. Anyone can try to finish it. Once it is settled, everyone in it can be paid out.");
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
              agree(`${s.headline} ${s.detail} ${s.stuck}`, JSON.stringify(f));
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
    if (f.other) assert.doesNotMatch(says, /You could not/);
  }
});

test("the page of a round: what stands beside its button is in the sentence of a round that can close, its waiting time once that is long, and nothing else has one", () => {
  for (const c of CELLS) {
    const { waited, detail, phase, busy } = c.status;
    if (phase === "ready" && !busy) assert.ok(detail.includes(FINAL), name(c));
    assert.equal(!!waited, phase === "ready" && !busy && (c.facts.ready ?? 0) > 1800, name(c));
    if (waited) assert.equal(detail, [waited, FINAL, c.viewer === "visitor" && "Choose a wallet to press the button."].filter(Boolean).join(" "), name(c));
  }
});

test("whose wallets, which way and which side: none, one and more", () => {
  assert.deepEqual([[0, 3], [1, 3], [2, 3], [3, 3], [1, 1], [0, 0]].map(([a, b]) => whose(a!, b!)), ["", "1 of these 3 is ours", "2 of these 3 are ours", "All of these are ours", "This one is ours", ""]);
  assert.deepEqual([undefined, {}, { joined: true }, { left: true }, { joined: true, left: true }].map(moving), ["", "", "putting in", "taking out", "putting in and taking out"]);
  assert.deepEqual([undefined, {}, { joined: true }, { left: true }, { joined: true, left: true }].map(did), ["", "", "joined", "left", "joined and left"]);
  assert.match(oneSided("exit", false), /^Nobody left in this round, so the net is the join total: public\. Each/);
  assert.match(oneSided("join", true), /^Nobody is joining in this round so far, so the net would be the exit total: public once it closes\. Each/);
});

test("where the two sums come from: read here only what the wallet in use has opened, and never more checked than was", () => {
  const says = (ours: boolean, read: number, members = 3) => notOnChain("300", "80", { ours, read, members });
  const IT_CHECKED = CHECKED.replace("This page", "It");
  assert.equal(says(true, 0), `300 and 80 add up amounts we chose and gave to this page; it did not read them from the chain. ${IT_CHECKED}`);
  const own = (part: { came?: string; went?: string; whole: boolean }) => notOnChain("300", "80", { ours: true, read: 1, members: 4, own: part });
  assert.equal(own({ went: "80", whole: true }), `80 is this wallet's own amount, read here. 300 adds up amounts we chose and gave to this page; it did not read them from the chain. ${IT_CHECKED}`);
  assert.equal(own({ came: "300", whole: true }), `300 is this wallet's own amount, read here. 80 adds up amounts we chose and gave to this page; it did not read them from the chain. ${IT_CHECKED}`);
  assert.equal(own({ came: "300", went: "80", whole: true }), `300 and 80 are this wallet's own amounts, read here. ${CHECKED}`);
  assert.equal(own({ came: "200", whole: false }), `300 and 80 are made of amounts we chose. This wallet's own amount, 200, was read here; we gave the others to this page, and it did not read them from the chain. ${IT_CHECKED}`);
  assert.equal(own({ came: "200", went: "80", whole: false }), `300 and 80 are made of amounts we chose. This wallet's own amounts, 200 in and 80 out, were read here; we gave the others to this page, and it did not read them from the chain. ${IT_CHECKED}`);
  assert.equal(says(false, 0), `300 and 80 add up amounts disclosed by us, not readable on chain. ${CHECKED}`);
  assert.equal(says(false, 1), `300 and 80 add up 3 members' amounts, 1 read by this browser's own wallet and 2 disclosed by us, not readable on chain. ${CHECKED}`);
  assert.equal(says(false, 3), `300 and 80 add up amounts read by this browser's own wallet, not readable on chain. ${CHECKED}`);
  for (const ours of [true, false]) for (const members of [3, 4]) for (let read = 0; read <= members; read++) {
    const s = { ours, read, members };
    assert.equal(/read by this browser/.test(amountsOf(s) + readHere(s)), read > 0, `${ours}, ${read} of ${members}`);
    if (!ours) assert.equal(/disclosed by us/.test(amountsOf(s)), read < members, `${read} of ${members}`);
  }
  assert.ok(CHECKED.includes(`within ${Number(MATCH_TOLERANCE) / 1e6} U`), "the tolerance is that of movedVersusSeen");
  assert.match(notAdding(0), /^The amounts disclosed by us .* do not add up .* does not show them\.$/);
  assert.match(notAdding(1), /^With what this browser's own wallet read, the amounts disclosed by us/);
});

test("what the settlement did with the net: a zero one went nowhere", () => {
  const says = (dollarUnits: bigint, out = false, exact = true) => withVenus({ dollarUnits, out, exact });
  assert.deepEqual([says(0n), says(1_001n), says(5n, true), says(0n, true, false)], ["nothing went to Venus", "into Venus", "out of Venus", "about, out of Venus"]);
});
