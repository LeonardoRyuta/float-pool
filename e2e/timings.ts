// What the browser tests measured. One JSON line per measurement and, from all of them, one section of timings.md: under
// evidence/ on chain 97, under out/local-mock/ on the mock chain, whose times say nothing about the real network.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LOCAL } from "./fixtures";

const DIR = fileURLToPath(new URL(LOCAL ? "../out/local-mock/" : "../evidence/", import.meta.url));
const LINES = `${DIR}e2e-timings.jsonl`;
const PAGE = `${DIR}timings.md`;
const [FROM, TO] = ["<!-- e2e: written by the browser tests -->", "<!-- /e2e -->"];

/** `seconds` is null when the run failed before there was anything to measure. */
export type Measured = { at: string; what: string; seconds: number | null; ok: boolean };

export const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1]! + s[s.length >> 1]!) / 2 : NaN;
};

export function section(all: Measured[]): string {
  const rows = [...new Set(all.map((m) => m.what))].map((what) => {
    const of = all.filter((m) => m.what === what);
    const good = of.flatMap((m) => (m.ok && m.seconds !== null ? [m.seconds] : []));
    const days = new Set(of.map((m) => m.at.slice(0, 10))).size;
    const figure = (n: number) => (good.length ? `${n.toFixed(1)} s` : "none");
    return `| ${what} | ${of.length} | ${of.filter((m) => !m.ok).length} | ${days} | ${figure(median(good))} | ${figure(Math.max(...good))} | ${of.at(-1)!.at} |`;
  });
  return [
    FROM,
    `## Browser runs${LOCAL ? " (LOCAL MOCK, says nothing about the real network)" : ""}`,
    "",
    "Every measurement the browser tests wrote to `e2e-timings.jsonl` is counted, failures too; median and worst are over the runs that finished.",
    "",
    "| What | Runs | Failed | Days | Median | Worst | Last run (UTC) |",
    "|---|---:|---:|---:|---:|---:|---|",
    ...rows,
    TO,
  ].join("\n");
}

export function record(what: string, seconds: number | null, ok = true): void {
  mkdirSync(DIR, { recursive: true });
  appendFileSync(LINES, `${JSON.stringify({ at: new Date().toISOString(), what, seconds: seconds && Number(seconds.toFixed(1)), ok } satisfies Measured)}\n`);
  const all = readFileSync(LINES, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Measured);
  const page = existsSync(PAGE) ? readFileSync(PAGE, "utf8") : "# Measured times\n";
  const [start, end] = [page.indexOf(FROM), page.indexOf(TO)];
  const rest = start < 0 ? page : page.slice(0, start) + page.slice(end + TO.length);
  writeFileSync(PAGE, `${rest.trimEnd()}\n\n${section(all)}\n`);
}
