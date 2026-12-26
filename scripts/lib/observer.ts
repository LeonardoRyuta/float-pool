// What public data alone says about the amounts a run hides, as of the run's last step. Public facts come from the
// recorded steps up to then (checked against receipts by verify:run), not from today's counters.
import { formatDollars, inferences, type Address, type EvidenceRun, type EvidenceStep, type PublicRound } from "@float/core";

const HIDDEN: Partial<Record<EvidenceStep["kind"], string>> = { join: "joinDollarUnits", leave: "exitDollarUnits", pay: "payDollarUnits" };
const TOLERANCE = 50_000n; // 0.05: amounts are shown to the cent, and an exit's value drifts with the rate
const near = (a: bigint, b: bigint) => a - b <= TOLERANCE && b - a <= TOLERANCE;

export type Hidden = { n: number; actor: string; what: string; amount: bigint; pinned: string | null; intended: boolean; implied: string[] };

type Args = [run: EvidenceRun, history: EvidenceRun[], rounds: PublicRound[], house: Address[]];
/** What public data says about this run's wallets, whatever the run itself hides. */
export const impliedBy = (...args: Args) => work(...args).implied;
export const observe = (...args: Args): Hidden[] => work(...args).hidden;

/** `history`: this run and every earlier one on the same pool, oldest first. `rounds`: the settled rounds of this run. */
function work(...[run, history, rounds, house]: Args) {
  const steps = history.flatMap((r) => r.steps.map((s) => ({ s, address: r.wallets.find((w) => w.label === s.actor)!.address })));
  const total = (who: Address, kind: EvidenceStep["kind"], key: string) =>
    steps.filter((x) => x.s.kind === kind && x.address === who).reduce((sum, x) => sum + BigInt(x.s.public[key] ?? 0), 0n);
  const outs = (who: Address) =>
    [total(who, "cashOutFinalize", "cashOutDollarUnits"), total(who, "publicExitRedeem", "exitDollarUnits")].filter((x) => x > 0n);

  const facts = Object.fromEntries(
    run.wallets.map((w) => [w.address, { madePrivate: total(w.address, "wrap", "wrappedDollarUnits"), madePublic: outs(w.address).reduce((a, b) => a + b, 0n) }]),
  ) as Record<Address, { madePrivate: bigint; madePublic: bigint }>;
  const implied = inferences({ rounds, facts, house });
  const intended = new Set(run.steps.filter((s) => s.public.intendedDisclosure).map((s) => s.actor));

  const hidden = run.steps.flatMap((s): Hidden[] => {
    const key = HIDDEN[s.kind];
    const amount = key && s.disclosedByUs?.[key];
    if (!amount) return [];
    const units = BigInt(amount);
    // A payment is about its receiver as well: what they take out in public may show it.
    const about = run.wallets.filter((w) => w.label === s.actor || (s.kind === "pay" && w.label === s.public.to));
    const texts = [
      ...implied.filter((i) => about.some((w) => w.address === i.subject) || (i.subject === "round" && i.round === s.round)),
    ];
    let pinned: string | null = null;
    for (const i of texts)
      if (i.who === "outsider" && i.lowDollarUnits !== undefined && i.highDollarUnits !== undefined && near(i.lowDollarUnits, i.highDollarUnits) && near(i.lowDollarUnits, units))
        pinned = i.text;
    for (const w of about) {
      for (const out of outs(w.address)) if (near(out, units)) pinned = `${w.label} took out ${formatDollars(out)} U in public, the same amount`;
      if (near(facts[w.address]!.madePrivate, units)) pinned = `${w.label} made exactly that much private`;
    }
    return [{ n: s.n, actor: s.actor, what: s.kind, amount: units, pinned, intended: about.some((w) => intended.has(w.label)), implied: texts.map((t) => t.text) }];
  });
  return { hidden, implied };
}
