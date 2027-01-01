// Everything the page says about where a round is. One pure function of what this page can observe: the pool's own state,
// the chain's clock, and what this page itself has asked for or been refused. docs/STATES.md is its table, written and
// compared by scripts/test/status.test.ts, so a sentence cannot change without the table.
//
// Closing a round makes its net decryptable in the same transaction. After that the difference is asked for and answered
// off chain: BNB Smart Chain has no event for it, and a settlement that a node refuses beforehand leaves no trace either.
// So nothing here says that somebody else asks, waits or was refused, nor that nobody does. It says "not settled", which
// is what the chain shows, and speaks of asking, waiting or a refusal only when this page did it.

export type Viewer = "visitor" | "member" | "other" | "payee";
/** What this page is doing with the round right now. */
export type Own = { step: "closing" | "asking" | "answered" | "paying"; seconds: number };
/** Why the contract refused the settlement this page tried. */
export type Refusal = { reason: "VenusError" | "VenusShortfall" | "RateMoved"; at: string };

export type Facts = {
  id: number;
  state: "open" | "closed" | "settled";
  rescueOpen?: boolean;
  rescued?: boolean;
  members: number;
  minMembers: number;
  viewer: Viewer;
  /** Both house wallets are members. Only our keeper seats two. */
  house?: boolean;
  /** Seconds since the newest of the members acted in an open round that can close: it has been ready for at least that long. */
  ready?: number;
  /** One of the members is not a house wallet. Our keeper closes no round without such a member. */
  others?: boolean;
  /** Our keeper takes no part in this pool, or its wallet has no test BNB left, which a notice above everything says already (gas.tsx). */
  noKeeper?: boolean;
  /** Seconds, by the chain's clock, since the last thing that happened to this round there: its close or its settlement. For an open round, since the one before it closed. */
  since?: number;
  /** How many newer rounds have closed after it. */
  passed?: number;
  /** How long after its close a round can still be settled, in words. After that it can only be rescued. */
  rescueWait?: string;
  /** When rescue begins, as a time of day. */
  rescueAt?: string;
  /** Members whose money is still in the round. Undefined while that is not read. */
  unpaid?: number;
  /** This wallet is one of them. */
  owed?: boolean;
  own?: Own;
  refused?: Refusal;
  /** The median of recent rounds from close to settlement, in seconds. */
  usual?: number;
};

export type Phase = "filling" | "ready" | "closed" | "asking" | "answered" | "refused" | "late" | "rescued" | "settled" | "unpaid" | "paid";
export type Action = "finish" | "retry" | "payout" | "rescue" | "take-back" | "balance" | "wallet" | null;
export type Status = {
  phase: Phase;
  headline: string;
  /** What is in view. */
  detail: string;
  /** The first part of `detail` once a round that can close has waited long. The page of the round has it beside the button, after FINAL. */
  waited?: string;
  /** Folded away under STUCK. Empty where there is none. */
  stuck: string;
  /** Said besides, once this page has waited long. */
  slow?: string;
  action: Action;
  /** This page is at work on the round: the button is there and cannot be pressed. */
  busy: boolean;
  /** Its last step on the chain is seconds old, so whoever did it may go on by themselves. */
  recent: boolean;
  net: string;
  /** The outsider's column, one line. */
  outside: string;
  /** The four steps: how many are done, the name of the one that is next, and whether this page works on it. */
  steps: { done: number; now: string; spinner: boolean };
  /** What on the chain, or in this page, makes the sentence true. */
  because: string[];
};

/** Something happened to the round so lately that whoever did it may go on by themselves. */
export const RECENT_S = 60;
export const SLOW_S = 120;
/** From here on a wait is said with its length. A keeper that runs closes a ready round within minutes; after a failed job the next one comes after 20. */
export const KEEPER_LATE_S = 1800;
/** Minutes and more are rounded down, so that "ready for 6 h" is never too much. */
export const span = (s: number) =>
  s < 0.5 ? "a moment" : s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.floor(s / 60)} min` : s < 172_800 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86_400)} days`;
const plural = (n: number, one: string, many: string) => `${n} more ${n === 1 ? one : many}`;
const memberCount = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;
/** "round 4", "rounds 4 and 5", "rounds 4, 5 and 7" */
export const listRounds = (ids: number[]) => (ids.length === 1 ? `round ${ids[0]}` : `rounds ${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}`);

export function phaseOf(f: Facts): Phase {
  if (f.state === "open") return f.members >= f.minMembers ? "ready" : "filling";
  if (f.state === "settled") return f.unpaid === undefined ? "settled" : f.unpaid > 0 ? "unpaid" : "paid";
  if (f.rescued) return "rescued";
  if (f.rescueOpen) return "late";
  if (f.own?.step === "asking" || f.own?.step === "answered") return f.own.step;
  return f.refused ? "refused" : "closed";
}

/** The fold with `stuck` in it. */
export const STUCK = "What if it gets stuck?";

/** In view before a round closes, because it cannot be undone. */
export const FINAL = "Once it closes, nobody can take their part back.";
/** Beside the button on the page of the round: what the same press goes on to do (finish.ts). */
export const THEN = "This page then asks for the settlement and the payouts too.";
export const PRESS = "Choose a wallet to press the button.";
/** The button that closes, on the page of the round. */
export const CLOSE = "Close the round";

/** Which way somebody's money goes, while the round still holds it. Empty while it is not read. */
export const moving = (part: { joined?: boolean; left?: boolean } | undefined) =>
  [part?.joined && "putting in", part?.left && "taking out"].filter(Boolean).join(" and ");

/** The same once the round is settled. */
export const did = (part: { joined?: boolean; left?: boolean } | undefined) => [part?.joined && "joined", part?.left && "left"].filter(Boolean).join(" and ");

/** Whose wallets sit in a round. `ours`: how many have a name on this site; guest wallets are ours as well. */
export const whose = (ours: number, members: number) =>
  ours === 0 ? "" : ours < members ? `${ours} of these ${members} ${ours === 1 ? "is" : "are"} ours` : members === 1 ? "This one is ours" : "All of these are ours";

/** A round that only one side uses: `empty` is the other. Then the net is that side's total, and calling the total sealed would be false. */
export const oneSided = (empty: "join" | "exit", open: boolean) =>
  `${empty === "exit" ? (open ? "Nobody is leaving in this round so far" : "Nobody left in this round") : open ? "Nobody is joining in this round so far" : "Nobody joined in this round"}, so the net ${open ? "would be" : "is"} the ${empty === "exit" ? "join" : "exit"} total: public${open ? " once it closes" : ""}. Each person's own amount stays sealed.`;

/** Where the amounts behind a round's two sums come from. `ours`: every member is a wallet of ours, and none of them one that visitors use. `read`: how many members' amounts the wallet in use has opened in this browser; the others we published. `own`: that wallet's own part of the two sums; `whole` where nobody else is on its side, so that the figure is its own amount. */
export type Source = { ours: boolean; read: number; members: number; own?: { came?: string; went?: string; whole: boolean } };
const OWN = "read by this browser's own wallet";
const mixed = (s: Source) => !s.ours && s.read > 0 && s.read < s.members;
export const amountsOf = (s: Source) =>
  s.ours ? "amounts we chose" : s.read === 0 ? "amounts disclosed by us" : mixed(s) ? `${s.members} members' amounts, ${s.read} ${OWN} and ${s.members - s.read} disclosed by us` : `amounts ${OWN}`;
/** On the details page, after "amounts we chose". */
export const readHere = (s: Source) => (s.ours && s.read ? `; ${s.read} of ${s.members} ${OWN}` : "");
/** All that the page can check of the sums (movedVersusSeen, MATCH_TOLERANCE). Both could be wrong by as much. */
const ADD_UP = "has checked only that they add up to the net the chain shows, to within 0.05 U.";
export const CHECKED = `This page ${ADD_UP}`;
/** Under 300 in and 80 out. Of amounts that we chose it says which were given to the page and which it read: "chose" alone could be taken as "chosen by us, and read back here". */
export const notOnChain = (came: string, went: string, s: Source) => s.ours ? given(came, went, s.own) : `${came} and ${went} add up ${amountsOf(s)}, not readable on chain. ${CHECKED}`;
function given(came: string, went: string, own: Source["own"]) {
  if (!own) return `${came} and ${went} add up amounts we chose and gave to this page; it did not read them from the chain. It ${ADD_UP}`;
  if (own.whole && own.came && own.went) return `${came} and ${went} are this wallet's own amounts, read here. ${CHECKED}`;
  if (own.whole) {
    const [mine, other] = own.came ? [came, went] : [went, came];
    return `${mine} is this wallet's own amount, read here. ${other} adds up amounts we chose and gave to this page; it did not read them from the chain. It ${ADD_UP}`;
  }
  const amounts = own.came && own.went ? `amounts, ${own.came} in and ${own.went} out, were` : `amount, ${own.came ?? own.went}, was`;
  return `${came} and ${went} are made of amounts we chose. This wallet's own ${amounts} read here; we gave the others to this page, and it did not read them from the chain. It ${ADD_UP}`;
}
/** Instead of them, when they do not fit. The chain has no word on which of them is off; an amount that the wallet opened is the chain's own. */
export const notAdding = (read: number) =>
  `${read ? "With what this browser's own wallet read, the" : "The"} amounts disclosed by us for this round do not add up to the net the chain shows, so this page does not show them.`;

/** What the settlement did with the net, beside "Venus saw". */
export const withVenus = (net: { dollarUnits: bigint; out: boolean; exact: boolean }) =>
  net.dollarUnits === 0n && !net.out ? "nothing went in or out" : `${net.exact ? "" : "about, "}${net.out ? "came out" : "went in"}`;

/** Can somebody press a button that moves this round on? */
export const unfinished = (s: Status) => ["ready", "closed", "asking", "answered", "refused", "late", "unpaid"].includes(s.phase);
/**
 * Does it come before any talk of a new round? One that only has payouts left does so for whoever is still owed, and for the
 * minute in which they are likely to happen; not for everybody for as long as one stays unpaid.
 */
export const comesFirst = (s: Status, owed: boolean) => unfinished(s) && (s.phase !== "unpaid" || owed || s.recent || s.busy);

const REFUSED: Record<Refusal["reason"], string> = {
  VenusError: "Venus refused the transfer",
  VenusShortfall: "Venus would have paid too little, so the pool refused the settlement",
  RateMoved: "Venus's rate had moved further than the pool allows since the round closed",
};

export function statusOf(f: Facts): Status {
  const phase = phaseOf(f);
  const { id, members: n, viewer } = f;
  const mine = viewer === "member";
  const recent = f.since !== undefined && f.since < RECENT_S;
  const missing = f.minMembers - n;
  const rescueLater = f.rescueAt ? `If it is not settled by ${f.rescueAt}, anyone can press Rescue and every member gets their exact amount back.` : "";
  const press = viewer === "visitor" ? PRESS : "";
  const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
  const chain = (fact: string) => `chain: ${fact}`;
  const page = (fact: string) => `this page: ${fact}`;
  const base = { stuck: "", busy: false, recent: recent && f.state !== "open", steps: { done: 0, now: "Open", spinner: false } };
  const act = (action: Action): Action => (viewer === "visitor" && action ? (f.own ? null : "wallet") : action); // at work already after "Disconnect"
  // The steps of a run are ahead of the round as it was last read, for some seconds: then only what both bear out.
  const GOES_ON = "The round is closed now, and this page goes on.";
  const WENT_ON = "its run has read that the round is no longer open, and goes on";
  const closing = f.own?.step === "closing";
  const working = closing || f.own?.step === "paying";
  // The page cannot read whether the keeper runs, nor why a round waits: Venus may refuse, or Zama's network be silent. So it
  // says how long, and not to wait. Never that the keeper is on or off, and no reason or date. While the time is not read
  // yet it says nothing about the keeper, so that no sentence about it is replaced by another a moment later.
  const readyLong = (f.ready ?? 0) > KEEPER_LATE_S;
  const readyKeeper = f.ready !== undefined && !!f.others && !f.noKeeper;
  const can = readyLong ? `It has ${memberCount(n)}, and nobody has closed it for ${span(f.ready!)}. Anyone can.` : `It has ${memberCount(n)}, so it can close, and anyone can do it.`;
  const closedLong = !f.noKeeper && (f.since ?? 0) > KEEPER_LATE_S;

  switch (phase) {
    case "filling":
      return {
        ...base, phase,
        headline: mine ? `You are in round ${id}.` : `Round ${id} has ${n} of ${memberCount(f.minMembers)}.`,
        detail: mine
          ? `It needs ${plural(missing, "member", "members")} to close, and nothing happens until then. You can take your part back until it closes.`
          : missing <= 1
            ? `One more member and it can close. ${FINAL}` // their own join may be that one
            : `It cannot close with fewer, so what you add waits until ${plural(missing - 1, "member joins", "members join")} besides you.`,
        action: mine ? "take-back" : null,
        net: "Nothing is decrypted until the round closes.",
        outside: "open, nothing decrypted",
        because: [chain("rounds(id).state is 0 and it has fewer members than minMembers; close() reverts with RoundHeld"), ...(mine ? [chain("membersOf(id) lists this wallet; withdrawPending() is open to it")] : [])],
      };
    case "ready":
      return {
        ...base, phase, busy: !!f.own,
        headline: f.own ? `This page is finishing round ${id}.` : mine ? `You are in round ${id}. Next: finish it.` : `Round ${id} can close.`,
        detail: f.own
          ? (closing ? "It is closing it now." : GOES_ON)
          : join(
              can,
              FINAL, // in view, because a close cannot be undone
              press,
            ),
        ...(!f.own && readyLong && { waited: can }),
        stuck: f.own
          ? ""
          : join(
              readyKeeper && "While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it.",
              // Zama's network and Venus are needed only after the close, and the page cannot see now whether they will answer.
              `If the round is not settled within ${f.rescueWait ?? "one hour"} after it closes, anyone can press Rescue and every member gets their exact amount back.`,
            ),
        action: act("finish"),
        net: "Nothing is decrypted until the round closes.",
        outside: "open, nothing decrypted",
        because: [chain("rounds(id).state is 0 and it has at least minMembers; close() has no owner"), ...(f.own ? [] : [chain("withdrawPending() reaches only the open round; settle() reverts from closedAt plus rescueDelay on, and rescue() is open to anyone then")]), ...(readyLong && !f.own ? [chain(`the newest lastActionBlock in memberInfo(id, member) is more than ${KEEPER_LATE_S / 60} min older than the latest block`)] : []), ...(readyKeeper && !f.own ? [chain("a member is not a house wallet, and our keeper closes no round without one"), "not observable: whether the keeper runs, or why nobody has closed the round; so neither is said"] : []), ...(f.own ? [page(closing ? "it has started close()" : WENT_ON)] : [])],
      };
    case "closed": {
      if (f.own)
        return {
          ...base, phase, busy: true,
          headline: `This page is finishing round ${id}.`,
          detail: GOES_ON,
          action: act("finish"),
          net: "Net: not on the chain when this page last read the round.",
          outside: "closed, not settled yet",
          steps: { done: 2, now: "Finishing it", spinner: true },
          because: [chain("rounds(id).state was 1 when it was last read"), page(WENT_ON)],
        };
      // Whether it can be finished now is not on the chain: Venus may refuse the settlement and Zama's network not answer. So
      // it is only ever something to try.
      return {
        ...base, phase,
        headline: mine ? `Round ${id} is closed. Next: try to finish it.` : `Round ${id} is closed and not finished yet.`,
        detail: join(
          `It closed ${f.since === undefined ? "" : `${span(f.since)} ago `}and is not settled${f.passed ? `, though ${f.passed === 1 ? "a newer round has" : "newer rounds have"} closed since` : ""}.`.replace("  ", " "),
          recent ? "Whoever closed it may go on and try to settle it; anyone else can try as well." : `${closedLong ? "Do not wait for our keeper: anyone" : "Anyone"} can try to finish it. Once it is settled, everyone in it can be paid out.`,
          f.house && f.since !== undefined && !closedLong && "Our keeper usually tries too, but only while it runs.",
          rescueLater, press,
        ),
        action: act("finish"),
        net: "Net: not on the chain yet. Whoever finishes the round asks Zama's key network for it.",
        outside: "closed, not settled yet",
        steps: { done: 2, now: "Next: work out the difference", spinner: false },
        because: [chain("rounds(id).state is 1, closedAt against the latest block, deadline ahead"), ...(f.passed ? [chain(`currentRound is ${f.passed + 1} ahead of it`)] : []), chain("the net's two handles are marked decryptable by close(), and settle() is open to anyone"), "not observable: whether somebody has asked for the net, has it, or was refused; so none of that is said"],
      };
    }
    case "asking": {
      const slow = f.own!.seconds >= SLOW_S;
      return {
        ...base, phase, busy: true,
        headline: `This page is finishing round ${id}.`,
        detail: `It has been asking for the difference for ${span(f.own!.seconds)}; Zama's key network has to answer.`,
        ...(slow && { slow: join(`There is no answer yet${f.usual ? `, and the median from closing to settling has been ${span(f.usual)} lately` : ""}.`, "The members' money stays in the pool.", rescueLater) }),
        action: act("finish"),
        net: "Net: this page has asked for it and has no answer yet.",
        outside: "closed, not settled yet",
        steps: { done: 2, now: "Working out the difference", spinner: true },
        because: [chain("rounds(id).state is 1"), page("its own request for the two handles is open, for the time shown"), ...(slow ? [page(`its request has had no answer for ${SLOW_S} s or more`), chain("closedBlock and settledBlock of the last rounds, and deadline")] : [])],
      };
    }
    case "answered":
      return {
        ...base, phase, busy: true,
        headline: `This page is finishing round ${id}.`,
        detail: "It has the difference, with the signatures of Zama's key network. Next it tries the settlement, which moves the difference between the pool and Venus.",
        action: act("finish"),
        net: "Net: this page has it from Zama's key network. It is not on the chain yet.",
        outside: "closed, not settled yet",
        steps: { done: 3, now: "Settling with Venus", spinner: true },
        because: [chain("rounds(id).state is 1"), page("its request was answered with a value and a proof")],
      };
    case "refused":
      return {
        ...base, phase,
        headline: `Round ${id} is closed, and its settlement was refused.`,
        detail: join(
          `When this page tried at ${f.refused!.at}, ${REFUSED[f.refused!.reason]}. Nothing moved, and the round waits.`,
          rescueLater, "Until then the settlement can be tried again.",
          press,
        ),
        action: act("retry"),
        net: "Net: opened by Zama's key network, but not settled with Venus.",
        outside: "closed, not settled yet",
        steps: { done: 3, now: "Settlement refused so far", spinner: false },
        because: [chain("rounds(id).state is still 1, deadline ahead"), page(`settle() reverted with ${f.refused!.reason} at the time shown; a revert undoes every transfer in it`)],
      };
    case "late":
      return {
        ...base, phase, busy: working,
        headline: `Round ${id} was not settled in time.`,
        detail: working ? "This page is returning the money now." : join("Rescue returns every member's exact amount. Anyone can press it.", press),
        action: act("rescue"),
        net: "Net: not settled in time, so nothing goes to Venus.",
        outside: "closed, not settled in time",
        steps: { done: 2, now: "Not settled in time", spinner: false },
        because: [chain("rounds(id).state is 1 and the latest block is past its deadline: settle() reverts, rescue() is open"), ...(working ? [page("it has started rescue()")] : [])],
      };
    case "rescued":
      return {
        ...base, phase,
        headline: `Round ${id} was rescued.`,
        detail: "Every member got their exact amount back.",
        action: null,
        net: "Net: nothing went to Venus, and every member got their exact amount back. The net itself stays publicly readable.",
        outside: "rescued, nothing went to Venus",
        steps: { done: 4, now: "", spinner: false },
        because: [chain("rounds(id).state is 1, past its deadline, and pendingOf(id, member) is empty for every member")],
      };
    case "settled":
    case "unpaid":
    case "paid": {
      const settled = { ...base, phase, net: "", outside: "", steps: { done: 4, now: "", spinner: false } };
      const seen = chain("rounds(id).state is 2");
      if (phase === "settled") return { ...settled, headline: `Round ${id} is settled.`, detail: "", action: null, because: [seen, "not read yet: who has been paid, so nothing is said about it"] };
      if (phase === "paid")
        return {
          ...settled, headline: `Round ${id} is settled and paid out.`, detail: mine ? "See what you hold now." : "", action: mine ? "balance" : null,
          because: [seen, chain("pendingOf(id, member) is empty for every member")],
        };
      return {
        ...settled, busy: working,
        headline: `Round ${id} is settled.`,
        detail: join(
          `${n - f.unpaid!} of ${memberCount(n)} paid out${mine ? (f.owed ? "; yours is still to come" : ", you among them") : ""}.`,
          working
            ? "This page is paying out the rest now."
            : `${recent ? "Whoever settled it may go on and pay out the rest; anyone else can do it as well" : "The rest waits until someone pays it out, and anyone can"}: one press pays everyone.`,
          !working && press,
        ),
        action: act("payout"),
        because: [seen, chain("pendingOf(id, member) is not empty for the members counted; claim() is open to anyone"), ...(recent ? [chain("time of settledBlock against the latest block")] : []), ...(working ? [page("it has started claim()")] : [])],
      };
    }
  }
}

/** Beside the filled-in join of a guest: where the open round is, and what comes of it. `status`: as somebody not in the round reads it. */
export function joinNote(status: Status, first: boolean): { lead: string; text: string } {
  if (status.phase === "ready") return { lead: status.headline, text: `${status.detail} You can join it first.` };
  return { lead: `${first ? "Start here: join" : "Join"} the open round with 100.`, text: `Any other amount will do as well. ${status.detail}` };
}

/** Under the three steps, for a member of a round that was rescued: the third step, finishing it, is not theirs to do any more. */
export const nothingToFinish = (id: number) => `Round ${id} was rescued: nothing is left to finish in it.`;

// ---------------------------------------------------------------- which round comes first?

export type Seen = {
  id: number;
  status: Status;
  /** This wallet is a member. */
  mine: boolean;
  /** This wallet's money is still in it. */
  owed: boolean;
  /** The round that is open now. */
  current?: boolean;
  /** It is over, and its member has not looked at the result yet. */
  result?: boolean;
};
export type Pick = { id: number; /** Said besides: other rounds that wait. */ also: string };

/**
 * The round for the box at the top. Your own that waits comes first: those with your money in them before one that owes only
 * others, one that can go on before one whose settlement was refused this page, the oldest before the newer. Then the open round you are in, then your result, then anybody's round
 * that has waited a while. `own`: only this wallet's rounds count, for somebody who came to see a payment, and on film.
 */
export function pickRound(rounds: Seen[], own: boolean): Pick | null {
  const rank = (r: Seen) => (r.status.busy ? 0 : r.mine && !r.owed ? 3 : r.status.phase === "refused" ? 2 : 1);
  const waiting = rounds
    .filter((r) => unfinished(r.status) && (r.mine || r.status.busy || (!own && !r.current && !r.status.recent)))
    .sort((a, b) => rank(a) - rank(b) || a.id - b.id);
  const first = waiting.find((r) => r.mine) ?? rounds.find((r) => r.mine && r.current) ?? rounds.find((r) => r.mine && r.result) ?? waiting[0];
  if (!first) return null;
  const ids = waiting.filter((r) => r !== first).map((r) => r.id).sort((a, b) => a - b);
  return { id: first.id, also: ids.length === 0 ? "" : `R${listRounds(ids).slice(1)} ${ids.length === 1 ? "waits" : "wait"} to be finished as well, further down.` };
}

// ---------------------------------------------------------------- could a new round be finished here?

export type OpenFacts = {
  id: number;
  members: number;
  minMembers: number;
  mine: boolean;
  /** House wallets in it. */
  seated: number;
  /** From seats.ts: "unsure" when the round before closed a moment ago with both house wallets in it. */
  company: "enough" | "unsure" | "none";
  before?: number;
  /** Another round is there to be finished, by anybody or by this visitor. */
  unfinished: boolean;
  /** Not looking for a round: was in the one that has just closed, came to see a payment, or has a guest wallet with a pool balance, whose first step is to pay. */
  other: boolean;
};
export type OpenNote = { form: "panel" | "line"; title?: string; text: string };

/** Said above everything else when a round could not be finished here. Never while there is one to finish: then that comes first. */
export function openNote(f: OpenFacts): OpenNote | null {
  if (f.company === "enough" || f.unfinished) return null;
  if (f.other)
    return {
      form: "line",
      text: `Round ${f.id} cannot be finished right now: it has ${f.members} of ${memberCount(f.minMembers)}. ${f.company === "unsure" ? "If our keeper is running, our two house wallets take seats about a minute after a close. " : ""}Paying someone needs no round.`,
    };
  const missing = f.minMembers - f.members - (f.mine ? 0 : 1);
  const there = f.members === 0 ? "nobody is" : f.members === 1 ? (f.mine ? "only you are" : "one is") : `${f.members} are`;
  return {
    form: "panel",
    title: "You could not finish a round here right now",
    text: `A round closes with ${memberCount(f.minMembers)}, and ${there} in the open one. ${
      f.company === "unsure"
        ? `Round ${f.before} has just closed with two house wallets of ours in it. If our keeper is running, they take seats in round ${f.id} about a minute later and this note goes away. If it is not, they do not come.`
        : `Two house wallets of ours take seats only while our keeper runs, and they are not ${f.seated ? "both " : ""}there now.`
    } What you add waits in the round until ${plural(missing, "member joins", "members join")} besides you. You can take it back until the round closes. What you already hold is not affected, and paying someone needs no round.`,
  };
}
