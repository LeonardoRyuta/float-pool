// pnpm keeper [--once|--loop] [--house|--no-house] [--pay-visitors] [--guests] [--max-seconds n] [--local]
// --pay-visitors (with --house): a small sealed demo payment to each visitor whose round has settled.
// Exit codes: 0 done, 1 wrong usage or a failed `--once`, 2 the keeper cannot go on (it has no gas itself, or nothing works).
// Chain 97 by default; VITE_FLOAT_CHAIN=local (or --local) for the mock chain of `pnpm local`.
import * as env from "./env.js";
import { runPass } from "./pass.js";
import { writeStatus } from "./status.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const known = ["--once", "--loop", "--house", "--no-house", "--guests", "--pay-visitors", "--max-seconds", "--local"];
let maxSeconds = Infinity;
for (let i = 0; i < args.length; i++) {
  if (!known.includes(args[i]!)) fail(`unknown argument ${args[i]}`);
  if (args[i] === "--max-seconds") {
    maxSeconds = Number(args[++i]);
    if (!(maxSeconds > 0)) fail("--max-seconds needs a positive number");
  }
}
if (args.includes("--house") && args.includes("--no-house")) fail("--house and --no-house exclude each other");
if (args.includes("--pay-visitors") && !args.includes("--house")) fail("--pay-visitors needs --house");

const options = { house: args.includes("--house"), guests: args.includes("--guests"), payVisitors: args.includes("--pay-visitors") };
const loop = args.includes("--loop");
const EVERY = 15_000;
/** Passes in a row in which a step that rounds depend on failed. At least ten minutes; one slow decryption is not enough. */
const FAILED_LIMIT = 40;

await env.assertChain();
env.deployment(); // fail now, not in every pass
console.log(`keeper on chain ${env.CHAIN_ID}: ${loop ? "loop" : "once"}, house ${options.house ? "on" : "off"}, guests ${options.guests ? "on" : "off"}`);

let failures = 0;
const end = Date.now() + maxSeconds * 1000;
for (;;) {
  const started = Date.now();
  const result = await runPass(options);
  failures = result.failed ? failures + 1 : 0;
  if (result.stopped) giveUp(result.stopped);
  if (failures >= FAILED_LIMIT) giveUp(`${failures} passes in a row failed. The log says why.`, true);
  if (!loop && result.errors) fail(`${result.errors} steps of this pass failed; see the lines above`);
  if (!loop || Date.now() >= end) break;
  await env.sleep(Math.max(0, Math.min(EVERY - (Date.now() - started), end - Date.now())));
  if (Date.now() >= end) break;
}
env.closeZama();
process.exit(0);

/** Loud, and with an exit code a workflow run reports as failed. */
function giveUp(line: string, write = false): never {
  if (write) writeStatus({ state: "stopped", line, house: options.house, payVisitors: options.payVisitors });
  console.error(`\nKEEPER STOPPED on chain ${env.CHAIN_ID}: ${line}\n`);
  process.exit(2);
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
