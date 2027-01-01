// Every state a round can be in, for every kind of viewer, and what the page says then. docs/STATES.md is written from
// here: `npx tsx scripts/test/states.ts` writes it, and status.test.ts fails while the file and the code differ.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CLOSE, did, FINAL, KEEPER_LATE_S, joinNote, moving, notAdding, nothingToFinish, notOnChain, oneSided, openNote, pickRound, RECENT_S, SLOW_S, statusOf, STUCK, THEN, whose, withVenus, type Facts, type OpenFacts, type Seen, type Status, type Viewer } from "../../web/src/features/round/status.js";

export const VIEWERS: Viewer[] = ["visitor", "member", "other", "payee"];
const WHO: Record<Viewer, string> = { visitor: "no wallet", member: "in the round", other: "wallet, not in the round", payee: "came to see a payment" };

/** `asked`: what is happening off chain, which the page cannot see. The sentence has to be true in each of them. */
type State = { key: string; title: string; asked?: string[]; facts: Partial<Facts>; member?: Partial<Facts> };
const closed: Partial<Facts> = { state: "closed", members: 3, rescueAt: "15:02" };
const settled: Partial<Facts> = { state: "settled", members: 3 };
export const STATES: State[] = [
  { key: "empty", title: "Open, nobody in it", facts: { state: "open", members: 0 } },
  { key: "one", title: "Open, one member", facts: { state: "open", members: 1 } },
  { key: "filling", title: "Open, below the minimum", facts: { state: "open", members: 2 } },
  { key: "ready", title: "Open, minimum reached", facts: { state: "open", members: 3 } },
  { key: "ready-house", title: "Open, minimum reached, both house wallets in it", facts: { state: "open", members: 3, house: true } },
  { key: "ready-unread", title: "Open, minimum reached, both house wallets and another in it, and since when is not read yet", facts: { state: "open", members: 3, house: true, others: true } },
  { key: "ready-5min", title: "Open, minimum reached 5 min ago, both house wallets and another in it", facts: { state: "open", members: 3, house: true, others: true, ready: 300 } },
  { key: "ready-40min", title: "Open, minimum reached at least 40 min ago, both house wallets and another in it", facts: { state: "open", members: 3, house: true, others: true, ready: 2_400 } },
  { key: "ready-40min-nohouse", title: "Open, minimum reached at least 40 min ago, no house wallet in it", facts: { state: "open", members: 3, others: true, ready: 2_400 } },
  { key: "ready-40min-only-house", title: "Open, minimum reached at least 40 min ago, only house wallets in it", facts: { state: "open", members: 3, house: true, others: false, ready: 2_400 } },
  { key: "ready-40min-out", title: "Open, minimum reached at least 40 min ago, and the keeper's wallet is out of test BNB, which a notice at the top says", facts: { state: "open", members: 3, house: true, others: true, ready: 2_400, noKeeper: true } },
  { key: "closing", title: "Open, minimum reached, this page is closing it", facts: { state: "open", members: 3, own: { step: "closing", seconds: 2 } } },
  { key: "closed", title: "Closed, not settled", facts: closed, asked: ["nobody has asked for the net", "somebody else has asked and waits", "somebody else has the net and has not settled", "somebody else's settlement was refused"] },
  { key: "closed-older-1", title: "Closed, not settled, and one newer round has closed since", facts: { ...closed, passed: 1 }, asked: ["nobody has asked for the net", "somebody else has asked and waits", "somebody else has the net and has not settled", "somebody else's settlement was refused, while later rounds went through"] },
  { key: "closed-older-2", title: "Closed, not settled, and two newer rounds have closed since", facts: { ...closed, passed: 2 }, asked: ["nobody has asked for the net", "somebody else has asked and waits", "somebody else has the net and has not settled", "somebody else's settlement was refused, while later rounds went through"] },
  { key: "closed-older-house", title: "Closed, not settled, one newer round closed since, both house wallets in it", facts: { ...closed, passed: 1, house: true } },
  { key: "closed-house", title: "Closed, not settled, both house wallets in it", facts: { ...closed, house: true } },
  { key: "closed-40min", title: "Closed 40 min ago, not settled", facts: { ...closed, since: 2_400 }, asked: ["nobody has asked for the net", "our keeper does not run", "our keeper runs, and Venus refuses the settlement", "our keeper runs, and Zama's network does not answer"] },
  { key: "closed-40min-house", title: "Closed 40 min ago, not settled, both house wallets in it", facts: { ...closed, since: 2_400, house: true } },
  { key: "gone-on", title: "Read as open, and this page's run has gone past the close already", facts: { state: "open", members: 3, own: { step: "asking", seconds: 2 } } },
  { key: "gone-far", title: "Read as open, and this page's run is paying out already", facts: { state: "open", members: 3, own: { step: "paying", seconds: 2 } } },
  { key: "gone-on-paying", title: "Read as closed, and this page's run is paying out already", facts: { ...closed, own: { step: "paying", seconds: 2 } } },
  { key: "asking", title: "Closed, this page has asked for the net", facts: { ...closed, own: { step: "asking", seconds: 8 }, usual: 18 } },
  { key: "asking-long", title: `Closed, this page has asked and has had no answer for ${SLOW_S} s`, facts: { ...closed, own: { step: "asking", seconds: 130 }, usual: 18 } },
  { key: "answered", title: "Closed, this page has the net and is settling", facts: { ...closed, own: { step: "answered", seconds: 1 } } },
  { key: "refused-venus", title: "Closed, this page's settlement was refused: VenusError", facts: { ...closed, refused: { reason: "VenusError", at: "14:05" } } },
  { key: "refused-short", title: "Closed, this page's settlement was refused: VenusShortfall", facts: { ...closed, refused: { reason: "VenusShortfall", at: "14:05" } } },
  { key: "refused-rate", title: "Closed, this page's settlement was refused: RateMoved", facts: { ...closed, refused: { reason: "RateMoved", at: "14:05" } } },
  { key: "refused-older", title: "The same, and one newer round has closed since", facts: { ...closed, passed: 1, refused: { reason: "RateMoved", at: "14:05" } } },
  { key: "late", title: "Closed, past the deadline", facts: { ...closed, rescueOpen: true } },
  { key: "late-older", title: "Closed, past the deadline, and one newer round has closed since", facts: { ...closed, rescueOpen: true, passed: 1 } },
  { key: "rescuing", title: "Closed, past the deadline, this page is rescuing it", facts: { ...closed, rescueOpen: true, own: { step: "paying", seconds: 3 } } },
  { key: "rescued", title: "Rescued", facts: { ...closed, rescueOpen: true, rescued: true } },
  { key: "settled", title: "Settled, who has been paid is not read yet", facts: settled },
  { key: "unpaid", title: "Settled, two members not paid", facts: { ...settled, unpaid: 2 }, member: { owed: true } },
  { key: "unpaid-older", title: "Settled, two members not paid, and one newer round has closed since", facts: { ...settled, unpaid: 2, passed: 1 }, member: { owed: true } },
  { key: "unpaid-not-me", title: "Settled, this member paid and another not", facts: { ...settled, unpaid: 1 } },
  { key: "paying", title: "Settled, this page is paying out", facts: { ...settled, unpaid: 2, own: { step: "paying", seconds: 3 } }, member: { owed: true } },
  { key: "paid", title: "Settled, everyone paid", facts: { ...settled, unpaid: 0 } },
];

export type Cell = { state: State; viewer: Viewer; recent: boolean; facts: Facts; status: Status };
export const CELLS: Cell[] = STATES.flatMap((state) =>
  VIEWERS.flatMap((viewer) =>
    // A page can be at work without a wallet too: somebody pressed "Disconnect" meanwhile.
    [true, false].map((recent) => {
      const facts = { id: 46, minMembers: 3, members: 3, state: "open", viewer, rescueWait: "one hour", since: recent ? 12 : state.facts.state === "open" ? 18_000 : 1_200, ...state.facts, ...(viewer === "member" && state.member) } as Facts;
      return { state, viewer, recent, facts, status: statusOf(facts) };
    }),
  ),
).filter((c) => !(c.viewer === "member" && c.state.key === "empty"));

/** The note above everything: the open round 47 with 0 to 2 others in it, and whether an earlier round waits to be finished. */
export const NOTES: { facts: OpenFacts; says: string }[] = [0, 1, 2].flatMap((members) =>
  (["enough", "unsure", "none"] as const).flatMap((company) =>
    [false, true].flatMap((unfinished) =>
      [false, true].flatMap((mine) =>
        [false, true].flatMap((other) =>
          // The one other member can be a house wallet or anybody.
          (members === 1 && !mine ? [0, 1] : [0]).map((seated) => {
            const facts: OpenFacts = { id: 47, members, minMembers: 3, mine, seated, company, before: 46, unfinished, other };
            const note = openNote(facts);
            return { facts, says: note ? `${note.title ? `**${note.title}.** ` : ""}${note.text}` : "" };
          }),
        ),
      ),
    ),
  ),
  // Whoever is in the round makes it one; with the visitor's own seat two others are enough.
).filter(({ facts: f }) => !(f.mine && f.members === 0) && (f.company === "enough") === (f.members + (f.mine ? 0 : 1) >= f.minMembers));

/** Several rounds at once: which one the box at the top is about. Round 47 is open; 46 closed last; 44 and 45 are older. */
const at = (id: number, viewer: Viewer, facts: Partial<Facts>, more: Partial<Seen> = {}): Seen => ({
  id, mine: viewer === "member", owed: viewer === "member" && facts.unpaid !== 0, current: id === 47,
  status: statusOf({ id, minMembers: 3, members: 3, state: "closed", viewer, since: 1_200, passed: Math.max(0, 46 - id), rescueAt: "15:02", ...facts }), ...more,
});
const open2: Partial<Facts> = { state: "open", members: 2 };
const done: Partial<Facts> = { state: "settled", unpaid: 0 };
const refused: Partial<Facts> = { refused: { reason: "VenusError", at: "14:05" } };
export const PICKS: { who: Viewer; when: string; rounds: Seen[]; own?: boolean; box: number | null; also: number[] }[] = [
  { who: "member", when: "in 45, which waits; 46 is settled", rounds: [at(45, "member", {}), at(46, "other", done), at(47, "other", open2)], box: 45, also: [] },
  { who: "visitor", when: "45 waits; 46 is settled", rounds: [at(45, "visitor", {}), at(46, "visitor", done), at(47, "visitor", open2)], box: 45, also: [] },
  { who: "other", when: "45 waits; 46 is settled", rounds: [at(45, "other", {}), at(46, "other", done), at(47, "other", open2)], box: 45, also: [] },
  { who: "other", when: "45 is past its deadline; 46 is settled", rounds: [at(45, "other", { rescueOpen: true }), at(46, "other", done), at(47, "other", open2)], box: 45, also: [] },
  { who: "member", when: "in 45, which waits, and in the open round", rounds: [at(45, "member", {}), at(46, "other", done), at(47, "member", open2)], box: 45, also: [] },
  { who: "member", when: "in 45, which waits, and in the open round, which can close", rounds: [at(45, "member", {}), at(46, "other", done), at(47, "member", { state: "open" })], box: 45, also: [47] },
  { who: "member", when: "in 45, which Venus refused this page, and in the open round, which can close", rounds: [at(45, "member", refused), at(46, "other", done), at(47, "member", { state: "open" })], box: 47, also: [45] },
  { who: "member", when: "in the open round only; 45 waits", rounds: [at(45, "other", {}), at(46, "other", done), at(47, "member", open2)], box: 47, also: [45] },
  { who: "member", when: "in 46, settled and paid, balance not opened yet; 45 waits", rounds: [at(45, "other", {}), at(46, "member", done, { result: true }), at(47, "other", open2)], box: 46, also: [45] },
  { who: "member", when: "in 46; 44, 45 and 46 wait", rounds: [at(44, "other", {}), at(45, "other", {}), at(46, "member", {}), at(47, "other", open2)], box: 46, also: [44, 45] },
  { who: "member", when: "in 45 and 46, both wait", rounds: [at(45, "member", {}), at(46, "member", {}), at(47, "other", open2)], box: 45, also: [46] },
  { who: "member", when: "in 45 and 46, both wait, and this page is finishing 46", rounds: [at(45, "member", {}), at(46, "member", { own: { step: "asking", seconds: 3 } }), at(47, "other", open2)], box: 46, also: [45] },
  { who: "member", when: "in 44, settled and paid to this wallet but not to another, and in 45, which waits", rounds: [at(44, "member", { state: "settled", unpaid: 1 }, { owed: false }), at(45, "member", {}), at(46, "other", done), at(47, "other", open2)], box: 45, also: [44] },
  { who: "member", when: "in 44 as above, and in 45, which Venus refused this page", rounds: [at(44, "member", { state: "settled", unpaid: 1 }, { owed: false }), at(45, "member", refused), at(46, "other", done), at(47, "other", open2)], box: 45, also: [44] },
  { who: "visitor", when: "44, 45 and 46 wait", rounds: [at(44, "visitor", {}), at(45, "visitor", {}), at(46, "visitor", {}), at(47, "visitor", open2)], box: 44, also: [45, 46] },
  { who: "other", when: "45 waits; 46 closed seconds ago", rounds: [at(45, "other", {}), at(46, "other", { since: 12 }), at(47, "other", open2)], box: 45, also: [] },
  { who: "other", when: "46 closed seconds ago", rounds: [at(46, "other", { since: 12 }), at(47, "other", open2)], box: null, also: [] },
  { who: "other", when: "the open round can close", rounds: [at(46, "other", done), at(47, "other", { state: "open" })], box: null, also: [] },
  { who: "payee", when: "45 waits", rounds: [at(45, "payee", {}), at(46, "payee", done), at(47, "payee", open2)], own: true, box: null, also: [] },
  { who: "visitor", when: "nothing waits", rounds: [at(46, "visitor", done), at(47, "visitor", open2)], box: null, also: [] },
];

const ACTION: Record<string, string> = {
  finish: "Finish this round", close: CLOSE, retry: "Try to settle it again", payout: "Pay out this round", rescue: "Rescue round 46", "take-back": `${CLOSE}, which says how many are missing and closes nothing while they are; Take it back`, balance: "Open my balance", wallet: "Choose a wallet", null: "none",
};

/** Rows that say the same are one row, with everybody they are for. */
function rows(state: State): string[] {
  const groups = new Map<string, { who: Map<Viewer, boolean[]>; cell: Cell }>();
  for (const cell of CELLS.filter((c) => c.state === state)) {
    const { headline, detail, stuck, slow, action, busy } = cell.status;
    const key = JSON.stringify([headline, detail, stuck, slow, action, busy]);
    const g = groups.get(key) ?? { who: new Map(), cell };
    g.who.set(cell.viewer, [...(g.who.get(cell.viewer) ?? []), cell.recent]);
    groups.set(key, g);
  }
  return [...groups.values()].map(({ who, cell: { status: s } }) => {
    const spread = [...new Set([...who.values()].map((r) => (r.length === 2 ? "either" : r[0] ? "yes" : "no")))].join(", ");
    const button = `${ACTION[s.phase === "ready" && s.action === "finish" ? "close" : String(s.action)]}${s.busy ? " (greyed: at work)" : ""}`;
    return `| ${[...who.keys()].map((v) => WHO[v]).join("; ")} | ${spread} | **${s.headline}** ${[s.detail, s.slow, s.stuck && `<br>Folded under "${STUCK}": ${s.stuck}`].filter(Boolean).join(" ")} | ${button} | ${s.because.join("; ")} |`;
  });
}

export function markdown(): string {
  const lines = [
    "# What the page says about a round, in every state",
    "",
    "Written from the code by `npx tsx scripts/test/states.ts`; do not edit by hand. The words are in [`status.ts`](../web/src/features/round/status.ts), and [`status.test.ts`](../scripts/test/status.test.ts) fails when this file and the code differ, and checks every cell.",
    "",
    "**What can be observed.** The pool stores each round's state, the times of its close and settlement, its members and what is not paid out yet. `close()` marks the net as decryptable in its own transaction. Asking Zama's key network for the net, waiting for it and having it all happen off chain: BNB Smart Chain has no event for them. A settlement that a node refuses before it is sent leaves no trace, and one that fails on chain writes no event; the page does not search blocks for one. So of the states \"requested and pending\", \"decrypted, not settled\" and \"refused\", the page knows only what it did itself. When somebody else is at that point, the page says \"closed and not settled\", which is true, and offers the button.",
    "",
    `**"Lately"** means that the round's last step on the chain (its close or its settlement; for an open round the close of the one before) is less than ${RECENT_S} s old by the chain's clock. It is the only sign of somebody else at work, and the page says no more than that they may go on.`,
    "",
    `**Our keeper** cannot be seen on the chain, so the page never says that it is on or off, and gives no reason or date. An open round that has had enough members for more than ${KEEPER_LATE_S / 60} min says for how long nobody has closed it; the time is counted from the newest \`lastActionBlock\` of its members, so the round may have been ready for longer. If one of the members is not a house wallet, the fold "${STUCK}" says what the keeper usually does while it runs, that the page cannot see whether it runs, and not to wait for it. Until the time is read, nothing is said about the keeper, so no sentence about it is replaced by another. A closed round that has waited for more than ${KEEPER_LATE_S / 60} min gets only "do not wait for our keeper": Venus may be refusing the settlement, or Zama's network not answering, and the page cannot see either. Both sentences about the keeper are left out on the rescue demo pool, where our keeper takes no part, and while the notice about its test BNB is there.`,
    "",
    "**Finishing can fail.** After the close a round needs Zama's key network for the net, and Venus for the settlement. Whether either will do its part is not on the chain. So no sentence promises that a closed round can be finished or will be paid out: it can be tried, and what follows if it is not settled by the deadline is said beside it. Closing ends the taking back, and a round that can close says so in view; what can be done if it is then not settled is in the fold below.",
    "",
    "Examples: round 46, three members needed, 12 s since the last step or much longer, rescue from 15:02. A page without a wallet can be at work when \"Disconnect\" was pressed meanwhile; it has no button then.",
    "",
    "**Where it stands.** A round has a page of its own, `#/round/46`. `#/round` opens the one that comes first for whoever looks: the second table from the end, and where that names none, the round before the open one while it waits, otherwise the open one. It is picked once and stays until the page is left; the others are links at its foot. The headline is the first line of the page and the rest of the sentence stands under it. Of a round that can close the rest stands beside the button instead: what cannot be undone, then what the press goes on to do, and how long it has waited once that is half an hour. That it has enough members is in the line above the names. The fold is open on the details page, `#/round/46/details`, which has no buttons. Every other page has the headline and a link while a round of the wallet in use waits for a press.",
    "",
    "While we record a film (`?capture=1`) only this wallet's own rounds count, and there is no pay-out button.",
    "",
    "Two things come on top of any row. A browser wallet on another network is asked to switch when a button is pressed; the sentence stays as it is. When the chain cannot be reached, a panel at the top says so, and that the figures may be old.",
    "",
    "The page looks at the last 62 rounds. One that has waited for longer than that is not offered or counted.",
    "",
  ];
  STATES.forEach((state) => {
    const first = CELLS.find((c) => c.state === state)!.status;
    lines.push(`## ${state.title}`, "");
    if (state.asked) lines.push(`Off chain, unseen by the page, any of these can be so: ${state.asked.join("; ")}. The rows hold in each.`, "");
    lines.push(`Net line: ${first.net ? `"${first.net}"` : "the net and where it went"}. Outsider's column: ${first.outside ? `"${first.outside}"` : "the net"}. Steps done: ${first.steps.done} of 4${first.steps.now ? `, then "${first.steps.now}"` : ""}${first.steps.spinner ? ", with a spinner" : ", no spinner"}.`, "");
    lines.push("| Who looks | Lately | Sentence | Button | Why it is true |", "|---|---|---|---|---|", ...rows(state), "");
  });
  lines.push(
    "## Also on the page of a round", "",
    "| When | Sentence | Why it is true |", "|---|---|---|",
    `| It can close; beside the button, for whoever has a wallet | **${FINAL}** ${THEN} | \`withdrawPending()\` reaches only the open round. The press runs \`finishRound()\` (finish.ts): close, ask for the net, settle, pay out, each unless somebody else has done it |`,
    `| Beside each name, while the round is not over | ${[{ joined: true }, { left: true }, { joined: true, left: true }].map((p) => `"${moving(p)}"`).join(", ")} | \`memberInfo(id, member)\`, and until it is read the sealed amounts of \`pendingOf(id, member)\` |`,
    `| The first line for a member who goes one way | "You are ${moving({ joined: true })}" or "You are ${moving({ left: true })}", with the amount, or "sealed" until this wallet has opened it | the same, and the wallet's own decryption |`,
    `| Above the names | ${[[3, 3], [2, 3], [1, 3], [1, 1]].map(([a, b]) => `"${whose(a!, b!)}"`).join(", ")} | names in \`evidence/\`, the published guest wallets and the staged cast. The page cannot tell whether a wallet without a name is ours; it only does not count it |`,
    `| Settled, and only one side was used | "${oneSided("exit", false)}" or "${oneSided("join", false)}" | \`memberInfo\` of every member |`,
    `| Settled, for a member, and on the details page for everybody: every amount is known here, they add up to the net, and Zama's access list shows neither total as opened; every wallet is ours, and the wallet in use has opened nothing | "${notOnChain("300", "80", { ours: true, read: 0, members: 4 })}" | every amount shown was given to the page by us. The net is \`rounds(id)\`. The details page says "amounts we chose (not readable on chain)" |`,
    `| The same, and the wallet in use has opened its own amount. The first where it is the whole of one side; the second where others are on its side | "${notOnChain("300", "80", { ours: true, read: 1, members: 4, own: { went: "80", whole: true } })}" or "${notOnChain("300", "80", { ours: true, read: 1, members: 4, own: { came: "200", whole: false } })}" | its own decryption in this browser, and what we gave to the page of the others |`,
    `| Every amount is known here and they add up, but a wallet is not ours, or is one that visitors use; the wallet in use has opened nothing | "${notOnChain("300", "80", { ours: false, read: 0, members: 3 })}" | every amount shown is one that we published |`,
    `| The same, and the wallet in use has opened its own amount | "${notOnChain("300", "80", { ours: false, read: 1, members: 3 })}" | its own decryption in this browser, and what we published of the others. What another wallet has opened in the same browser is not used, and without a wallet only what we published is |`,
    `| Settled, for a member who has opened their own amount in this browser, where no sentence above names it | one row: their name, ${[{ joined: true }, { left: true }, { joined: true, left: true }].map((p) => `"${did(p)}"`).join(" or ")}, and their own amount. In and out stay sealed as long as one amount is unknown | its own decryption, kept in this browser. No other wallet's kept amount is used |`,
    `| The same on the details page, always | a row for every member: "Your 80.00 out" for this one, "sealed" for the others | the same |`,
    `| Settled, for whoever is not in the round or has no wallet | in and out "sealed", and the net. No word on what we published: that is on the details page, one link away | the chain publishes the net and no more |`,
    `| Settled, every amount is known here, and they do not add up to the net | in and out stay "sealed", and "${notAdding(0)}" or "${notAdding(1)}" | the sums against \`rounds(id)\`. Two sums that are both wrong by as much cannot be told from right ones |`,
    `| Beside "Venus saw" | "${withVenus({ dollarUnits: 1n, out: false, exact: true })}", "${withVenus({ dollarUnits: 1n, out: true, exact: true })}"; if both nets are zero "${withVenus({ dollarUnits: 0n, out: false, exact: true })}" | \`netSupply\` and \`netRedeem\` of \`rounds(id)\`. An amount below half a cent is shown in full |`,
    "",
    "## Several rounds at once: which one comes first?", "",
    "Round 47 is open, 46 closed last, 44 and 45 before that. \"Waits\" means closed and not settled, past its deadline, or settled and not paid out. Own rounds that wait come first: those with this wallet's money still in them before one that owes only others, one that can go on before one whose settlement was refused this page, the oldest before the newer. Then the open round this wallet is in, then its result, then anybody's round, unless its last step was lately. Every other round that waits has its own page, and is named and linked.", "",
    "| Who looks | Rounds | First | Said besides |", "|---|---|---|---|",
    ...PICKS.map((p) => {
      const pick = pickRound(p.rounds, !!p.own);
      return `| ${WHO[p.who]} | ${p.when} | ${pick ? `round ${pick.id}: **${p.rounds.find((r) => r.id === pick.id)!.status.headline}**` : "none"} | ${pick?.also || "nothing"} |`;
    }),
    "",
    "## The note above everything: could a new round be finished?", "",
    "Round 47 is open and round 46 is the one before. The note never shows while an earlier round waits to be finished, whoever is in it: that one comes first. A round that is settled and only not paid out to everybody counts so for whoever is still owed, and for everybody in the first minute after its settlement; later it is offered in its box or panel, and the note can stand above it.", "",
    "| In round 47 | This visitor in it | House could come back | Earlier round comes first | Was in the last round, came to see a payment, or has a guest wallet with a pool balance | Note |", "|---|---|---|---|---|---|",
    ...NOTES.map(({ facts: f, says }) => `| ${f.members}${f.members !== 1 || f.mine ? "" : f.seated ? " (a house wallet)" : " (not a house wallet)"} | ${f.mine ? "yes" : "no"} | ${f.company === "unsure" ? "if the keeper runs" : f.company === "none" ? "no sign" : "not needed"} | ${f.unfinished ? "yes" : "no"} | ${f.other ? "yes" : "no"} | ${says || "none"} |`),
    "",
    "Why it is true: the members are `membersOf(47)`; a round with fewer than `minMembers` cannot close (`RoundHeld`); \"has just closed\" is `closedAt` of round 46 less than 180 s before the latest block, with both house wallets in `membersOf(46)`. Whether the keeper runs is not on the chain, so it is a condition in the sentence.", "",
    "## In the form for joining, for a guest wallet", "",
    "From which this browser has sent nothing, and which nobody has left in the open round. With a pool balance the page opens on paying and this is one tab away; without one it opens here. When too few are in the round to finish it with this visitor, the form says that a join would only wait.", "",
    "| Open round | Has a pool balance | Sentence |", "|---|---|---|",
    ...["filling", "ready", "ready-40min"].flatMap((key) => [true, false].map((canPay) => {
      const cell = CELLS.find((c) => c.state.key === key && c.viewer === "other")!;
      const note = joinNote(cell.status, !canPay);
      return `| ${cell.state.title} | ${canPay ? "yes" : "no"} | **${note.lead}** ${note.text} |`;
    })), "",
    "Why it is true: the words about the round are those of its row above. `join()` takes anyone into the open round, and `close()` has no owner; the button is on the card of every round that can close, for whoever has a wallet.", "",
    "## The line under the three steps, after a rescue", "",
    `**${nothingToFinish(46)}** For a wallet that was in round 46, is not in round 47 and has nothing in the pool. The marked step is then "Join a round" again, not "Finish the round". It goes away once this wallet joins round 47. A guest wallet has no three steps; it gets the line only if this browser took it into a round.`, "",
    "Why it is true: `rounds(46).state` is 1, past its deadline, and `pendingOf(46, member)` is empty for every member, so neither `settle()` nor `rescue()` has anything left to do.", "",
  );
  return lines.join("\n");
}

export const FILE = new URL("../../docs/STATES.md", import.meta.url);
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(FILE, markdown());
