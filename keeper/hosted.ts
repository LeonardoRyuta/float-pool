// Stopping and restarting the hosted keeper (C7). A running job cannot see a changed variable, so staging disables the
// workflow and cancels the job. Everything here is inert until the repository variable KEEPER_APPROVED is "true".
import { execFileSync } from "node:child_process";
import { ROOT } from "@float/core/node";

export type Gh = (...args: string[]) => string;
const WORKFLOW = "keeper.yml";
export const REPO = "LeonardoRyuta/float-pool";

export const gh: Gh = (...args) => execFileSync("gh", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** True only when the human approved hosting. A repository without the variable answers with an error: not approved. */
export function hostedApproved(run: Gh = gh): boolean {
  try {
    return run("variable", "get", "KEEPER_APPROVED").trim() === "true";
  } catch (error) {
    if (/not found|HTTP 404/i.test(String((error as { stderr?: unknown }).stderr ?? error))) return false;
    throw error; // gh missing or signed out: we cannot tell, so staging must not go on
  }
}

/** The same for `pnpm health`, which also runs without gh: undefined when the switch cannot be read. */
export function switchedOn(run: Gh = gh): boolean | undefined {
  try {
    return hostedApproved(run);
  } catch {
    return undefined;
  }
}

const running = (run: Gh) =>
  (JSON.parse(run("run", "list", "--workflow", WORKFLOW, "--limit", "20", "--json", "databaseId,status")) as { databaseId: number; status: string }[])
    .filter((r) => r.status !== "completed");

/** Disable the workflow, cancel its jobs, and wait until they are gone. */
export async function stopHosted(run: Gh = gh, waitMs = 3000, limitMs = 180_000): Promise<void> {
  try {
    run("workflow", "disable", WORKFLOW);
  } catch (error) {
    // Two stagings in a row: the first one already switched it off, and GitHub answers that with an error.
    if (!/not active/i.test(String((error as { stderr?: unknown }).stderr ?? error))) throw error;
  }
  const started = Date.now();
  for (;;) {
    const jobs = running(run);
    if (jobs.length === 0) return;
    for (const job of jobs) {
      try {
        run("run", "cancel", String(job.databaseId));
      } catch {
        // already finishing
      }
    }
    if (Date.now() - started > limitMs) throw new Error("the hosted keeper is still running; staging not started");
    await new Promise((done) => setTimeout(done, waitMs));
  }
}

export function startHosted(run: Gh = gh): void {
  run("workflow", "enable", WORKFLOW);
  run("workflow", "run", WORKFLOW);
}

// ---------------------------------------------------------------- is it running? (read only: `pnpm health`)

type Run = { id: number; status: string; conclusion: string | null; event: string; run_started_at: string; updated_at: string; triggering_actor?: { login: string } };
export type HostedRuns = { workflow: string; runs: Run[] };
type Ask = (path: string) => Promise<unknown>;

/** GitHub's public API, which needs no account; `gh`, when it is signed in, if that refuses (60 requests an hour for one address). */
const askGitHub: Ask = async (path) => {
  try {
    const answer = await fetch(`https://api.github.com/${path}`, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20_000) });
    if (answer.ok) return await answer.json();
  } catch {
    // no connection to that host; gh may have one
  }
  return JSON.parse(gh("api", path));
};

export async function hostedRuns(ask: Ask = askGitHub): Promise<HostedRuns> {
  const at = `repos/${REPO}/actions/workflows/${WORKFLOW}`;
  const [workflow, list] = (await Promise.all([ask(at), ask(`${at}/runs?per_page=10`)])) as [{ state: string }, { workflow_runs: Run[] }];
  return { workflow: workflow.state, runs: list.workflow_runs };
}

const ago = (ms: number) => {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

/**
 * Whether the hosted keeper runs, for how long already, and whether another run waits behind it. A run starts its successor
 * as its last act, so between two runs one of them is always under way; `ok` is false when none is. `approved`: the variable
 * KEEPER_APPROVED. Without it a run that is started does nothing, so the way to start one begins there.
 */
export function judgeHosted({ workflow, runs }: HostedRuns, approved: boolean | undefined, now = Date.now()): { ok: boolean; lines: string[] } {
  const working = runs.find((r) => r.status === "in_progress");
  const waiting = runs.find((r) => r.status !== "in_progress" && r.status !== "completed");
  const last = runs.find((r) => r.status === "completed");
  const by = (r: Run) => `${r.event}${r.triggering_actor ? ` by ${r.triggering_actor.login}` : ""}`;
  const lines = [
    working
      ? `hosted keeper: running for ${ago(now - Date.parse(working.run_started_at))} (run ${working.id}, ${by(working)}). A run works for 5 h 50 min and then starts the next one.`
      : waiting ? `hosted keeper: between two runs, run ${waiting.id} is ${waiting.status}` : "hosted keeper: NOT RUNNING",
    `  successor: ${working && waiting ? `run ${waiting.id} is ${waiting.status}` : working ? "none queued, which is usual until the last minutes of a run" : waiting ? "the one above" : "none queued"}`,
    last ? `  last finished run: ${last.id}, ${last.conclusion}, ${ago(now - Date.parse(last.updated_at))} ago` : "  no finished run among the last ten",
  ];
  const off = workflow !== "active";
  if (off) lines.push(`  the workflow is switched off (${workflow}): nothing can start the next run`);
  if (approved === false) lines.push(`  it is switched off on purpose (KEEPER_APPROVED is not "true"): ${working ? "this run goes on to its end and nothing follows" : "a run started now would do nothing"}`);
  if (approved === undefined) lines.push("  whether it is switched on (KEEPER_APPROVED) could not be read: that needs gh, signed in to the repository");
  if (approved === false || (!working && !waiting)) lines.push(`  ${approved === false ? "switch it on" : "start it"}: ${approved === false ? "gh variable set KEEPER_APPROVED --body true && " : ""}${off ? `gh workflow enable ${WORKFLOW} && ` : ""}gh workflow run ${WORKFLOW}`);
  return { ok: !!(working || waiting) && !off && approved !== false, lines };
}
