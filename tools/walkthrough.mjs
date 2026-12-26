// pnpm walkthrough <folder>: plays the demo on the local mock chain (`pnpm local` first) and saves numbered screenshots
// with an index.md, for a reader who will not run the app. The folder is emptied of earlier shots first.
import { spawnSync } from "node:child_process";
import { readdirSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";

const folder = process.argv[2];
if (!folder) {
  console.error("usage: pnpm walkthrough <folder>");
  process.exit(1);
}
const env = { ...process.env, VITE_FLOAT_CHAIN: "local", FLOAT_WALKTHROUGH_DIR: resolve(folder) };
const { status } = spawnSync("pnpm e2e walkthrough.spec.ts", { shell: true, stdio: "inherit", env });
if (status === 0) {
  // 256 colours are plenty for these pages and make the files a third of the size. Without ffmpeg they stay as they are.
  for (const name of readdirSync(folder).filter((f) => f.endsWith(".png"))) {
    const [from, to] = [join(folder, name), join(folder, `small-${name}`)];
    const done = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", from, "-vf", "split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none", to]);
    if (done.status !== 0) break;
    renameSync(to, from);
  }
}
process.exit(status ?? 1);
