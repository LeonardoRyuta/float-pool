// One line of JSON per thing the keeper does. Locally it goes to evidence/keeper-log.jsonl; on GitHub Actions the same
// line is only printed, so the workflow log is the record.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "@float/core/node";

export const LOG_FILE = join(ROOT, "evidence", "keeper-log.jsonl");
const HOSTED = process.env.GITHUB_ACTIONS === "true";

export type LogLine = { at: string; chain: number; pid: number; event: string; house?: boolean; [key: string]: unknown };

export function logger(chain: number) {
  return (event: string, extra: Record<string, unknown> = {}) => {
    const line = JSON.stringify({ at: new Date().toISOString(), chain, pid: process.pid, event, ...extra }, (_, v) =>
      typeof v === "bigint" ? String(v) : v,
    );
    console.log(line);
    if (!HOSTED) appendFileSync(LOG_FILE, line + "\n");
  };
}

/** The processes that logged a house pass on this chain in the last `seconds`. */
export function recentHouseKeepers(chain: number, seconds = 60, text?: string, now = Date.now()): number[] {
  const source = text ?? (existsSync(LOG_FILE) ? readFileSync(LOG_FILE, "utf8") : "");
  const pids = new Set<number>();
  for (const raw of source.split("\n").slice(-2000)) {
    if (!raw.trim()) continue;
    let line: LogLine;
    try {
      line = JSON.parse(raw) as LogLine;
    } catch {
      continue;
    }
    if (line.event === "pass" && line.house && line.chain === chain && now - Date.parse(line.at) < seconds * 1000) pids.add(line.pid);
  }
  return [...pids];
}
