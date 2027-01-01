// `pnpm e2e`: Playwright with the arguments given. In CI, where the whole suite runs against the mock chain, it runs as two
// halves side by side (which files: HALF_ONE in playwright.config.ts), each with a mock chain and a site of its own, because
// the tests of one chain have to run one after the other. FLOAT_E2E_HALVES=1 does the same elsewhere, 0 never.
// The chain on VITE_FLOAT_RPC_URL (default port 8545) has to run already; the second one is started and stopped here.
import { spawn, spawnSync } from "node:child_process";
import { rmSync, renameSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "../web");
const TEST = join(HERE, "../test");
const PLAYWRIGHT = join(dirname(createRequire(import.meta.url).resolve("@playwright/test/package.json")), "cli.js");
const args = process.argv.slice(2);
const env = process.env;

const wanted = env.FLOAT_E2E_HALVES ? env.FLOAT_E2E_HALVES !== "0" : !!env.CI;
const halves = wanted && !args.length && env.VITE_FLOAT_CHAIN === "local" && !env.FLOAT_SITE_URL && !env.FLOAT_WALKTHROUGH_DIR;
if (!halves) process.exit(spawnSync(process.execPath, [PLAYWRIGHT, "test", ...args], { cwd: HERE, stdio: "inherit" }).status ?? 1);

const first = { rpc: env.VITE_FLOAT_RPC_URL || "http://127.0.0.1:8545", preview: Number(env.FLOAT_PREVIEW_PORT || 4173) };
const port = Number(env.FLOAT_E2E_SECOND_PORT || Number(new URL(first.rpc).port) + 1);
const second = { rpc: `http://127.0.0.1:${port}`, preview: first.preview + 1 };
const settings = (half, more = {}) => ({ ...env, VITE_FLOAT_RPC_URL: half.rpc, FLOAT_LOCAL_RPC: half.rpc, FLOAT_PREVIEW_PORT: String(half.preview), ...more });

/** Runs a program, its lines marked with `mark`; `onLine` sees each. Resolves with its exit code. */
function start(mark, file, args, cwd, env, onLine = () => {}) {
  const child = spawn(process.execPath, [file, ...args], { cwd, env, windowsHide: true });
  for (const out of [child.stdout, child.stderr]) createInterface({ input: out }).on("line", (line) => (onLine(line), mark && console.log(`[${mark}] ${line}`)));
  return { child, code: new Promise((done) => child.on("close", (code) => done(code ?? 1))) };
}

// The second chain deploys the same contracts to the same addresses, so the deployments file that it writes again fits both.
let chain;
let failed = 1;
try {
  let said = "";
  await new Promise((ready, fail) => {
    chain = start("", join(TEST, "hh.mjs"), ["run", "local.ts"], TEST, { ...env, FLOAT_LOCAL_PORT: String(port) }, (line) => {
      said += `${line}\n`;
      if (line.includes("Written packages/core/deployments/31337.json")) ready();
    });
    chain.code.then((code) => fail(new Error(`the second mock chain ended with ${code}:\n${said.slice(-2000)}`)));
  });

  // The address of the node is part of a build, so the second half has its own.
  const vite = join(dirname(createRequire(join(WEB, "package.json")).resolve("vite/package.json")), "bin/vite.js");
  if ((await start("build 2", vite, ["build", "--logLevel", "warn"], WEB, settings(second)).code) !== 0) throw new Error("the site of the second half was not built");
  rmSync(join(WEB, "out"), { recursive: true, force: true });
  renameSync(join(WEB, "dist"), join(WEB, "out"));

  const run = (n, half, more) => start(n, PLAYWRIGHT, ["test"], HERE, settings(half, { FLOAT_E2E_HALF: String(n), ...more })).code;
  const codes = await Promise.all([run(1, first), run(2, second, { FLOAT_E2E_SITE_DIR: "out" })]);
  console.log(`the two halves ended with ${codes.join(" and ")}`);
  failed = Math.max(...codes);
} catch (error) {
  console.error(error);
} finally {
  if (process.platform === "win32" && chain) spawnSync("taskkill", ["/T", "/F", "/PID", String(chain.child.pid)]);
  else chain?.child.kill();
}
process.exit(failed);
