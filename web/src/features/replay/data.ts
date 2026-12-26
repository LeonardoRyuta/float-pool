// Where the replayed runs come from, and the words for them.
//
// Real runs are the files in evidence/runs/, bundled at build time (app/cast.tsx); only scripts that sent the
// transactions on chain 97 write there. Test fixtures arrive only through sessionStorage, set by the e2e harness, and
// every screen that shows one says it is not a real run.
import { formatDollars, validateRun, type Address, type EvidenceRun, type StepKind } from "@float/core";
import { bundledRuns } from "../../app/cast";

export const FIXTURE_KEY = "float.replayFixtures";
export const FIXTURE_LABEL = "Fixture, not a real run";

export type Replay = { run: EvidenceRun; fixture: boolean };

/** A fixture says `simulated: true`, which the run-file schema refuses everywhere else. */
function fixtureRuns(): EvidenceRun[] {
  try {
    const list = JSON.parse(sessionStorage.getItem(FIXTURE_KEY) ?? "[]") as object[];
    return list.filter((run) => validateRun({ ...run, simulated: false }).length === 0) as EvidenceRun[];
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

/** "joinDollarUnits": "120000000" reads "join: 120.00 U"; any other entry is shown as written. */
export function entry(key: string, value: string) {
  return key.endsWith("DollarUnits") && /^\d+$/.test(value)
    ? `${key.slice(0, -"DollarUnits".length)}: ${formatDollars(BigInt(value))} U`
    : `${key}: ${value}`;
}

export const walletOf = (run: EvidenceRun, label: string) => run.wallets.find((w) => w.label === label);
export const labelsOf = (run: EvidenceRun) => Object.fromEntries(run.wallets.map((w) => [w.address, w.label])) as Record<Address, string>;
export const roundIds = (run: EvidenceRun) =>
  [...new Set([...run.rounds.map((r) => r.id), ...run.steps.flatMap((s) => (s.round ? [s.round] : []))])].sort((a, b) => a - b);
