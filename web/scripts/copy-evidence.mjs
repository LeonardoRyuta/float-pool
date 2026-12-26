// Prebuild (owned by WP-22). The site bundles evidence/runs/*.json straight from the repository (the import.meta.glob
// in src/app/cast.tsx), so nothing is copied. This is the gate instead: the build fails on a file there that is not a
// real run file, so neither a broken run (silently left out of /replay) nor a test fixture can ship.
import { existsSync, readdirSync, readFileSync } from "node:fs";

const dir = new URL("../../evidence/runs/", import.meta.url);
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
const bad = [];
for (const file of files) {
  try {
    const run = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    if (run.schema !== "float.evidence/1" || run.chainId !== 97) bad.push(`${file}: not a float.evidence/1 run on chain 97`);
    else if (run.simulated !== false || run.fixture) bad.push(`${file}: simulated or fixture data does not belong in evidence/runs`);
  } catch (error) {
    bad.push(`${file}: ${error.message}`);
  }
}
if (bad.length) {
  console.error(`evidence/runs:\n  ${bad.join("\n  ")}`);
  process.exit(1);
}
console.log(`evidence/runs: ${files.length} recorded ${files.length === 1 ? "run" : "runs"} bundled with the site`);
