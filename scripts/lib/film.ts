// Turns the clips of one beat into one silent 1920x1080 cut: waits removed with a stamp, the phone pane laid over.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

export type Wait = { from: number; to: number; what: string };
export type Pane = { file: string; from: number; to: number };
export type Beat = { id: string; title: string; clip: string; seconds: number; waits: Wait[]; pane?: Pane; notes: string[] };
export type Segment = { from: number; to: number; stamp?: number };

export const LIMIT = 170;
export const FPS = 25;
/** The phone in the cut: 390 x 844, a quarter larger, in the middle of the left column. */
export const PANE = { x: 200, width: 488, height: 1056 };
/** What stays of a cut wait: its first and last moments, so the pending state is seen. */
const HEAD = 1.2;
const TAIL = 0.4;
/** Waits shorter than this are left whole. */
const SHORT = HEAD + TAIL + 1;
export const STAMP_SECONDS = 1.6;

/** The parts of a beat that stay, in order. A part right after a cut carries the seconds removed. */
export function segments(seconds: number, waits: Wait[]): Segment[] {
  const merged: { from: number; to: number }[] = [];
  for (const w of [...waits].sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    const [from, to] = [Math.max(0, w.from), Math.min(seconds, w.to)];
    if (last && from <= last.to + 0.5) last.to = Math.max(last.to, to);
    else if (to > from) merged.push({ from, to });
  }
  const out: Segment[] = [];
  let at = 0;
  let stamp: number | undefined;
  for (const w of merged.filter((x) => x.to - x.from >= SHORT)) {
    const [cutFrom, cutTo] = [w.from + HEAD, w.to - TAIL];
    out.push({ from: at, to: cutFrom, ...(stamp !== undefined && { stamp }) });
    at = cutTo;
    stamp = Math.round(cutTo - cutFrom);
  }
  if (seconds > at) out.push({ from: at, to: seconds, ...(stamp !== undefined && { stamp }) });
  return out;
}

export const lengthOf = (parts: Segment[]) => parts.reduce((sum, p) => sum + p.to - p.from, 0);

export function ffmpeg(args: string[]): void {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { encoding: "utf8" });
  if (r.error) throw new Error("ffmpeg is not on the PATH");
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr ?? "").trim().slice(-1200)}`);
}

export function seconds(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  const n = Number(r.stdout);
  if (!(n > 0)) throw new Error(`${file} has no readable duration`);
  return n;
}

const n = (x: number) => x.toFixed(3);
const X264 = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS)];

/** `stamps` maps a number of seconds to its picture. */
export function cutBeat(dir: string, beat: Beat, stamps: Map<number, string>, out: string): number {
  const parts = segments(beat.seconds, beat.waits);
  const inputs = ["-i", join(dir, beat.clip)];
  const chain: string[] = [];
  let next = 1;
  chain.push(`[0:v]fps=${FPS},scale=1920:1080,tpad=stop_mode=clone:stop_duration=5,setpts=PTS-STARTPTS[base]`);
  let base = "base";
  if (beat.pane) {
    inputs.push("-i", join(dir, beat.pane.file));
    chain.push(`[${next}:v]fps=${FPS},tpad=stop_mode=clone:stop_duration=5,setpts=PTS-STARTPTS+${n(beat.pane.from)}/TB,scale=${PANE.width}:${PANE.height}:flags=lanczos,pad=iw+12:ih+12:6:6:color=0x102a33[pane]`);
    chain.push(`[base][pane]overlay=x=${PANE.x}:y=(H-h)/2:eof_action=pass:enable='between(t,${n(beat.pane.from)},${n(beat.pane.to)})'[both]`);
    base = "both";
    next += 1;
  }
  chain.push(`[${base}]split=${parts.length}${parts.map((_, i) => `[s${i}]`).join("")}`);
  parts.forEach((p, i) => {
    const cut = `[s${i}]trim=${n(p.from)}:${n(p.to)},setpts=PTS-STARTPTS`;
    if (p.stamp === undefined) return chain.push(`${cut}[c${i}]`);
    inputs.push("-i", stamps.get(p.stamp)!);
    chain.push(`${cut}[u${i}]`, `[u${i}][${next}:v]overlay=x=(W-w)/2:y=H-h-40:enable='lt(t,${STAMP_SECONDS})'[c${i}]`);
    next += 1;
  });
  chain.push(`${parts.map((_, i) => `[c${i}]`).join("")}concat=n=${parts.length}:v=1:a=0[out]`);
  ffmpeg([...inputs, "-filter_complex", chain.join(";"), "-map", "[out]", "-an", ...X264, out]);
  return seconds(out);
}

export function joinCuts(files: string[], out: string): number {
  ffmpeg([
    ...files.flatMap((f) => ["-i", f]),
    "-filter_complex", `${files.map((_, i) => `[${i}:v]setsar=1[v${i}]`).join(";")};${files.map((_, i) => `[v${i}]`).join("")}concat=n=${files.length}:v=1:a=0[out]`,
    "-map", "[out]", "-an", ...X264, "-movflags", "+faststart", out,
  ]);
  return seconds(out);
}
