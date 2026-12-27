// Stopping and restarting the hosted keeper (C7). A running job cannot see a changed variable, so staging disables the
// workflow and cancels the job. Everything here is inert until the repository variable KEEPER_APPROVED is "true".
import { execFileSync } from "node:child_process";
import { ROOT } from "@float/core/node";

export type Gh = (...args: string[]) => string;
const WORKFLOW = "keeper.yml";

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
