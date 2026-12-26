// pnpm keeper [--once|--loop] [--house|--no-house] [--guests] [--max-seconds n] [--local]
// Chain 97 by default; VITE_FLOAT_CHAIN=local (or --local) for the mock chain of `pnpm local`.
import * as env from "./env.js";
import { runPass } from "./pass.js";

const args = process.argv.slice(2).filter((a) => a !== "--");
const known = ["--once", "--loop", "--house", "--no-house", "--guests", "--max-seconds", "--local"];
let maxSeconds = Infinity;
for (let i = 0; i < args.length; i++) {
  if (!known.includes(args[i]!)) fail(`unknown argument ${args[i]}`);
  if (args[i] === "--max-seconds") {
    maxSeconds = Number(args[++i]);
    if (!(maxSeconds > 0)) fail("--max-seconds needs a positive number");
  }
}
if (args.includes("--house") && args.includes("--no-house")) fail("--house and --no-house exclude each other");

const options = { house: args.includes("--house"), guests: args.includes("--guests") };
const loop = args.includes("--loop");
const EVERY = 15_000;

await env.assertChain();
env.deployment(); // fail now, not in every pass
console.log(`keeper on chain ${env.CHAIN_ID}: ${loop ? "loop" : "once"}, house ${options.house ? "on" : "off"}, guests ${options.guests ? "on" : "off"}`);

const end = Date.now() + maxSeconds * 1000;
for (;;) {
  const started = Date.now();
  await runPass(options);
  if (!loop || Date.now() >= end) break;
  await env.sleep(Math.max(0, Math.min(EVERY - (Date.now() - started), end - Date.now())));
  if (Date.now() >= end) break;
}
env.closeZama();
process.exit(0);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
