// Where the replayed runs come from, and the words for them.
//
// Real runs are the files in evidence/runs/, bundled at build time (app/cast.tsx); only scripts that sent the
// transactions on chain 97 write there. Test fixtures arrive only through sessionStorage, set by the e2e harness, and
// every screen that shows one says it is not a real run.
import { formatDollars, RAW_PER_DOLLAR_UNIT, type Address, type EvidenceRun, type StepKind } from "@float/core";
import { bundledRuns, usableRun } from "../../app/cast";

export const FIXTURE_KEY = "float.replayFixtures";
export const FIXTURE_LABEL = "Fixture, not a real run";

export type Replay = { run: EvidenceRun; fixture: boolean };

/** A fixture says `simulated: true`, which the run-file schema refuses everywhere else. */
function fixtureRuns(): EvidenceRun[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(FIXTURE_KEY) ?? "[]") as object[];
    return list.filter((run) => usableRun({ ...run, simulated: false })) as EvidenceRun[];
  } catch {
    return [];
  }
}

export function replays(): Replay[] {
  const real = [...bundledRuns].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return [...real.map((run) => ({ run, fixture: false })), ...fixtureRuns().map((run) => ({ run, fixture: true }))];
}

export const STEP_TITLES: Record<StepKind, string> = {
  faucet: "Got test dollars",
  wrap: "Made dollars private",
  join: "Added to the pool",
  leave: "Left the pool",
  withdrawPending: "Took it back",
  close: "Closed the round",
  revertedClose: "Tried to close the round: refused",
  decrypt: "Zama's key network decrypted the difference",
  settle: "Settled with Venus",
  claim: "Paid out from the round",
  pay: "Paid",
  userDecrypt: "Read their own amount",
  rescue: "Rescued from the round",
  plainSupply: "Supplied to Venus, in public",
  plainRedeem: "Redeemed from Venus, in public",
  plainPay: "Paid, in public",
  cashOutRequest: "Asked to cash out",
  cashOutFinalize: "Cashed out to public dollars",
  publicExitRequest: "Leaving alone, in public: requested",
  publicExitFinalize: "Leaving alone, in public: share made public",
  publicExitRedeem: "Leaving alone, in public: redeemed at Venus",
};

/** The files name their figures for the scripts that read them. This is what each one is called on screen. */
const FIGURES: Record<string, string> = {
  joinDollarUnits: "Put in", exitDollarUnits: "Left with", payDollarUnits: "Paid", paidDollarUnits: "Paid", amountDollarUnits: "Amount",
  netSupplyDollarUnits: "Net into Venus", netRedeemShareUnits: "Net out of Venus", suppliedDollarUnits: "Put into Venus",
  redeemedDollarUnits: "Taken out of Venus", faucetDollarUnits: "Test dollars received", wrappedDollarUnits: "Made private",
  cashOutDollarUnits: "Arrived in public", poolBalanceDollarUnits: "In the pool", privateDollarUnits: "Private dollars",
  members: "Members in the round", needed: "Members needed", member: "To", to: "To",
  secondsFromFirstClick: "Time from the first click", intendedDisclosure: "Shown on purpose",
};
const inWords = (key: string) => {
  const words = key.replace(/(Dollar|Share)Units$/, "").replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const poolShares = (units: string) => `${(Number(units) / 1e6).toFixed(6)} pool shares`;

/** "joinDollarUnits": "120000000" reads "Put in: 120.00 U". */
export function entry(key: string, value: string) {
  const number = /^\d+$/.test(value);
  const says = !number ? value : key.endsWith("DollarUnits") ? `${formatDollars(BigInt(value))} U` : key.endsWith("ShareUnits") ? poolShares(value) : key.startsWith("seconds") ? `${value} s` : value;
  return `${FIGURES[key] ?? inWords(key)}: ${says}`;
}

/** A script's own note or check detail, without its code names, raw units and 64-digit hashes. Nothing is left out: the file has them. */
export const plainWords = (text: string) =>
  text
    .replace(/\beverythingYouWerePaid\b/g, "it is everything he was paid")
    .replace(/\bequalsIncomingPayment\b/g, "it equals a payment he received")
    .replace(/\b(\d+) share units\b/g, (_, units: string) => poolShares(units))
    .replace(/0x[0-9a-fA-F]{40,64}\b/g, (hash) => `${hash.slice(0, 8)}…${hash.slice(-4)}`);

/** The runs that carry the product: netting, refusing, rescuing, and a round of people we asked. The rest stay a click away. */
export const MAIN_RUNS = ["netted", "held", "rescue", "independent"];
const kindOf = (run: EvidenceRun) => run.name.replace(/-\d+$/, "");
export const isMain = ({ run, fixture }: Replay) => fixture || MAIN_RUNS.includes(kindOf(run));
export const titleOf = (run: EvidenceRun) => (kindOf(run) === "proof" ? "Our first round" : run.title.replace(/ \(test cast \d+\)$/, "")); // the number is for our scripts
/** What tells two runs of the same kind apart: when, which round, how many people. */
export function detailsOf(run: EvidenceRun): string {
  const ids = roundIds(run);
  const people = new Set(run.steps.filter((s) => s.kind === "join" || s.kind === "leave").map((s) => s.actor)).size;
  const day = new Date(run.startedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return [`${day} UTC`, ids.length && `${ids.length > 1 ? "rounds" : "round"} ${ids.join(", ")}`, people && `${people} ${people === 1 ? "member" : "members"}`, kindOf(run) === "netted" && "joins and a leave netted"]
    .filter(Boolean).join(" · ");
}

/** All that is known about the members of a run with wallets that are not ours. It stands where the story does. */
export const OUTSIDE_STORY = "The members are people we asked. We sent them test BNB. We do not know their amounts.";

/** What happened, in one line. No figure is written here: those come from the run file, below. */
const STORIES: Record<string, string> = {
  proof: "Three wallets of ours add dollars in one round. Then one of them pays another, sealed.",
  staged: "Four people add dollars in one round. Then Ana pays Ben, who never put anything in: sealed.",
  netted: "In one round Ana and others add dollars and Ben leaves with what he was paid. The pool sets one side against the other while every amount stays sealed.",
  held: "Dee leaves when nobody else is in the round. Closing it would publish her amount, so the pool refuses, and she takes it back.",
  rescue: "Nobody submits the decrypted difference for an hour. Then anyone may send every member's money back.",
  redeem: "Everyone leaves in one round, so the money comes out of Venus in one withdrawal.",
  cashout: "Ben turns part of his private dollars into public ones and keeps the rest sealed.",
  publicexit: "Eli leaves without waiting for anybody. Alone, his amount is public.",
  guest: "One visitor, nobody else acting: a guest wallet joins beside our two house wallets, and the hosted keeper finishes the round. The visitor finishes the next one, to leave, and cashes out.",
  plain: "A payment of the same amount without Float: every amount can be read by anyone.",
};
export const storyOf = (run: EvidenceRun): string | undefined => (hasOutsiders(run) ? OUTSIDE_STORY : STORIES[kindOf(run)]);

/** The outcome, from the run's own public figures. The steps below it are checked against the chain. */
export function resultOf(run: EvidenceRun): string | undefined {
  const step = (kind: StepKind) => run.steps.find((s) => s.kind === kind)?.public;
  const usd = (units: string | undefined) => `${formatDollars(BigInt(units ?? "0"))} U`;
  const round = run.rounds[0];
  if (round?.venusAmountRaw) {
    const amount = formatDollars(BigInt(round.venusAmountRaw) / RAW_PER_DOLLAR_UNIT);
    return `Venus saw one ${round.direction === "supply" ? "deposit" : "withdrawal"} of ${amount} U.`;
  }
  const refused = step("revertedClose");
  if (refused && refused.needed) return `Refused: ${refused.members} of ${refused.needed} members. No amount was published.`;
  const rescued = run.steps.filter((s) => s.kind === "rescue").length;
  if (rescued) return `${rescued} of ${step("close")?.members ?? rescued} members got their exact amount back, still sealed.`;
  const [cashed, alone, plain] = [step("cashOutFinalize"), step("publicExitRedeem"), step("plainPay")];
  if (cashed?.cashOutDollarUnits) return `Everyone can see ${usd(cashed.cashOutDollarUnits)} arrive. The rest stays sealed.`;
  if (alone) return `${usd(alone.exitDollarUnits)} arrived in public, ${alone.secondsFromFirstClick} s after the first click.`;
  return plain && `Anyone can read it: ${usd(plain.paidDollarUnits)} to ${plain.to}.`;
}

/** The file of the session with outside testers (scripts/record-independent.ts). Home has its line only while it is there. */
export const OUTSIDE_RUN = "independent-01";
export const hasOutsiders = (run: EvidenceRun) => run.wallets.some((w) => w.ours === false);
/** The round of that file, if it is there and every member of the round is marked as not ours. */
export function outsideRound(all: Replay[]) {
  const replay = all.find((r) => r.run.name === OUTSIDE_RUN);
  const others = new Set(replay?.run.wallets.filter((w) => w.ours === false).map((w) => w.address.toLowerCase()));
  const round = replay?.run.rounds[0];
  return replay && round && round.members.length >= 3 && round.members.every((m) => others.has(m.toLowerCase())) ? { replay, round } : null;
}
export const walletOf = (run: EvidenceRun, label: string) => run.wallets.find((w) => w.label === label);
export const labelsOf = (run: EvidenceRun) => Object.fromEntries(run.wallets.map((w) => [w.address, w.label])) as Record<Address, string>;
export const roundIds = (run: EvidenceRun) =>
  [...new Set([...run.rounds.map((r) => r.id), ...run.steps.flatMap((s) => (s.round ? [s.round] : []))])].sort((a, b) => a - b);
