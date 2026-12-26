// pnpm rate:log [--dry-run]: appends the Venus vU market and our total in it to evidence/rate-log.jsonl. Sends nothing.
// --dry-run prints the line and writes nothing.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { abis, allDeployments, exchangeRate, formatDollars, supplyAprPct, type Address } from "@float/core";
import { DRY, env, finish, LOCAL, outPath, say, shown, start } from "./lib/common.js";
import { VENUS } from "./lib/venus.js";

const LIMIT = 2_000n * env.DOLLAR;
await start("rate:log");
const vToken = LOCAL ? env.deployment().vToken : VENUS.vToken;
const read = (functionName: "getCash" | "totalBorrows") => env.pc.readContract({ address: vToken, abi: abis.vToken, functionName });
const held = (who: Address) => env.pc.readContract({ address: vToken, abi: abis.vToken, functionName: "balanceOf", args: [who] });
// Our pools hold vU in their share wrappers; Plain Co. and a public exit hold it directly.
const holders = [...new Set([...allDeployments(env.CHAIN_ID).map((d) => d.shares), ...env.fixedWallets().map((w) => w.address)])];
const [aprPct, cash, borrows, rate, balances] = await Promise.all([
  supplyAprPct(env.pc, vToken), read("getCash"), read("totalBorrows"), exchangeRate(env.pc, vToken), Promise.all(holders.map(held)),
]);
const ours = (balances.reduce((s, b) => s + b, 0n) * rate) / 10n ** 30n; // raw vU x rate / 1e18 = raw U, / 1e12 = dollar units
const units = (raw: bigint) => formatDollars(raw / 10n ** 12n);
const line = { time: new Date().toISOString(), ...(LOCAL && { simulated: true }), aprPct: Number(aprPct.toFixed(4)), cash: units(cash), borrows: units(borrows), oursInVenus: formatDollars(ours) };
say(`supply rate ${line.aprPct}% a year; cash ${line.cash} U, borrowed ${line.borrows} U; ours in Venus ${line.oursInVenus} U`);
if (ours > LIMIT) say("WARNING: our total in Venus is above 2,000 U. Run `pnpm scenario cleanup`.");
const file = outPath("rate-log.jsonl");
if (DRY) finish(`would append to ${shown(file)}: ${JSON.stringify(line)}\nDry run: nothing written.`);
mkdirSync(dirname(file), { recursive: true });
appendFileSync(file, JSON.stringify(line) + "\n");
finish(`appended to ${shown(file)}`);
