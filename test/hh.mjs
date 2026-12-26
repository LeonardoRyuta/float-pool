// Runs the Hardhat CLI with its user-profile folders (config, compiler list, telemetry state) moved under
// FLOAT_HARDHAT_CACHE when that is set, so nothing lands on the system drive of the team machine.
// `--grep X` is handed to Node as --test-name-pattern: Node 22.17 ignores the pattern that Hardhat's runner passes.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = process.env.FLOAT_HARDHAT_CACHE;
const env = { ...process.env, HARDHAT_DISABLE_TELEMETRY_PROMPT: "true" };
if (root) Object.assign(env, { LOCALAPPDATA: join(root, "home"), APPDATA: join(root, "home"), XDG_CACHE_HOME: join(root, "home") });

const pkg = require.resolve("hardhat/package.json");
const cli = join(dirname(pkg), require(pkg).bin.hardhat);

const args = process.argv.slice(2).filter((a) => a !== "--");
const nodeFlags = [];
const grep = args.indexOf("--grep");
if (grep !== -1) nodeFlags.push(`--test-name-pattern=${args.splice(grep, 2)[1]}`);

// Hardhat's config takes one test folder; the suites live in two.
const here = dirname(fileURLToPath(import.meta.url));
if (args[0] === "test" && !args.some((a) => a.endsWith(".ts")))
  for (const dir of ["unit", "safety"])
    args.push(...readdirSync(join(here, dir)).filter((f) => f.endsWith(".test.ts")).map((f) => `${dir}/${f}`));

const child = spawn(process.execPath, [...nodeFlags, cli, ...args], { cwd: here, env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
