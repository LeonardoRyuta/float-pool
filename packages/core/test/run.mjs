// `--grep X` becomes Node's --test-name-pattern; every *.test.ts here runs.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const args = process.argv.slice(2);
const grep = args.indexOf("--grep");
const flags = grep === -1 ? [] : [`--test-name-pattern=${args[grep + 1]}`];
const files = readdirSync(here).filter((f) => f.endsWith(".test.ts")).map((f) => here + f);
spawn(process.execPath, ["--import", "tsx", ...flags, "--test", ...files], { stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 1));
