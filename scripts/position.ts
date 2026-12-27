// pnpm position <wallet> [--purpose spike|main]: what one of our wallets put in (from the run file that recorded it),
// what it is worth now (that wallet's own decryption), and since when. Sends nothing.
import { existsSync, readFileSync } from "node:fs";
import { exchangeRate, formatDollars, positionFromRun, sharesToDollars, supplyAprPct, txUrl, type EvidenceRun } from "@float/core";
import { args, env, fail, findDeployment, finish, LOCAL, outPath, recordedRuns, say, start, zamaOf } from "./lib/common.js";
import { market } from "./lib/venus.js";

const [name, flag, value = "main"] = args;
const wallet = env.fixedWallets().find((w) => w.name === name);
if (!wallet || (flag && flag !== "--purpose") || (value !== "main" && value !== "spike")) fail("usage: pnpm position <wallet> [--purpose spike|main] [--local]");
await start(`position ${name}`);
const rate = await exchangeRate(env.pc, market().vToken);
say(`Venus's rate now: 1 share = ${(Number(rate / 10n ** 16n) / 1e12).toFixed(8)} U, ${LOCAL ? "not modelled by the mock" : `${(await supplyAprPct(env.pc, market().vToken)).toFixed(2)}% a year`}`);
const d = findDeployment(value);
if (!d) fail(`no "${value}" deployment on chain ${env.CHAIN_ID} yet, so ${wallet.label} has no position`);

const spikeFile = outPath("first-proofs", "first-proofs.json");
const runs = value === "spike" ? (existsSync(spikeFile) ? [JSON.parse(readFileSync(spikeFile, "utf8")) as EvidenceRun] : []) : recordedRuns();
// By address: every staged cast has an Ana of its own, and only the runs of this wallet are its history.
const here = runs.filter((r) => env.sameAddress(r.deployment.pool, d.pool) && r.wallets.some((w) => w.label === wallet.label && env.sameAddress(w.address, wallet.address)));
// One history over all runs on this pool: a position opened in one and closed in another is closed.
const position = here.length ? positionFromRun({ ...here[0]!, steps: here.flatMap((r) => r.steps) }, wallet.label) : null;
if (!position) fail(`no recorded run shows ${wallet.label} holding a position in this pool`);

const handle = (await env.pc.readContract({
  address: d.shares, functionName: "confidentialBalanceOf", args: [wallet.address],
  abi: [{ type: "function", name: "confidentialBalanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bytes32" }] }],
}));
const shares = await (await zamaOf(wallet.name)).userDecrypt(handle, d.shares);
const now = sharesToDollars(shares, rate);
const days = (Date.now() - Date.parse(position.joinedAt)) / 86_400_000;
say(`${wallet.label} put in ${formatDollars(position.principalDollarUnits)} U on ${position.joinedAt} (${days.toFixed(2)} days ago)`);
say(`  join: ${LOCAL ? position.joinTx : txUrl(position.joinTx)}`);
say(`  now:  ${formatDollars(now)} U = ${Number(shares) / 1e6} shares x the rate; difference ${(Number(now - position.principalDollarUnits) / 1e6).toFixed(6)} U`);
finish();
