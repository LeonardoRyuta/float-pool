// pnpm plain [--again] [--dry-run|--local]: the public "before". Plain Co. supplies 200 U to Venus, redeems 80, pays
// Plain Ben 80. Every amount can be read by anyone. Writes runs/plain-01.json.
import { abis, exchangeRate, type Deployment } from "@float/core";
import { parseEther, parseEventLogs, maxUint256, erc20Abi } from "viem";
import { args, DRY, env, fail, findDeployment, finish, LOCAL, preflight, say, send, start } from "./lib/common.js";
import type { Plan } from "./lib/gas.js";
import { openRun } from "./lib/run.js";
import { market } from "./lib/venus.js";

if (args.some((a) => a !== "--again")) fail("usage: pnpm plain [--again] [--dry-run|--local]");
await start("plain");
const plan: Plan = { plain: ["faucet", "approve", "venusMint", "venusRedeem", "tokenTransfer"] };
const d = findDeployment("main");
if (!d && !DRY) fail("no main deployment: run `pnpm deploy:testnet --purpose main` first (the run file names it)");
const { underlying, vToken } = market();
const run = d ? openRun("plain", "Paying from Venus, in public", d as Deployment, ["plain", "plainben"], args.includes("--again")) : null;
await preflight(plan);
if (!run) fail("no main deployment");

const U = (n: string) => env.pc.readContract({ address: underlying, abi: erc20Abi, functionName: "balanceOf", args: [env.who(n).address] });
const ok = (code: unknown) => {
  if (code !== 0n) throw new Error(`Venus would revert this: it returned code ${code}`);
};
await run.guarded(async () => {
  const [co, ben] = [env.who("plain").address, env.who("plainben").address];
  const benBefore = await U("plainben");
  const faucet = await send("plain", { address: underlying, abi: abis.testDollar, functionName: "faucet", args: [parseEther("200")] });
  const approve = await send("plain", { address: underlying, abi: abis.erc20, functionName: "approve", args: [vToken, maxUint256] });
  const supplied = await send("plain", { address: vToken, abi: abis.vToken, functionName: "mint", args: [parseEther("200")] }, ok);
  run.step("plainSupply", "plain", supplied, { public: { suppliedDollarUnits: "200000000" }, note: `test dollars from ${faucet.hash}, approval in ${approve.hash}` });
  // Whole vU units worth at least 80 U; the rate only rises.
  const tokens = (parseEther("80") * 10n ** 18n) / (await exchangeRate(env.pc, vToken)) + 1n;
  const before = await U("plain");
  const redeemed = await send("plain", { address: vToken, abi: abis.vToken, functionName: "redeem", args: [tokens] }, ok);
  const got = (await U("plain")) - before;
  run.step("plainRedeem", "plain", redeemed, { public: { redeemedDollarUnits: String(got / 10n ** 12n) } });
  const paid = await send("plain", { address: underlying, abi: abis.erc20, functionName: "transfer", args: [ben, parseEther("80")] });
  run.step("plainPay", "plain", paid, { public: { to: "Plain Ben", paidDollarUnits: "80000000" } });

  const logs = (await env.pc.getTransactionReceipt({ hash: paid.hash })).logs;
  const seen = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs }).find((e) => env.sameAddress(e.args.from, co) && env.sameAddress(e.args.to, ben));
  run.check("anyone can read the payment", seen?.args.value === parseEther("80"), `the receipt shows ${seen ? Number(seen.args.value) / 1e18 : "nothing"} U to Plain Ben`);
  run.check("Venus paid at least 80", got >= parseEther("80"), `${Number(got) / 1e18} U`);
  run.check("Plain Ben has it", (await U("plainben")) - benBefore === parseEther("80"), "80 U more than before");
  await run.save("Nothing here is private: this is what Float is compared with.");
});
say(`Plain Co. keeps about 120 U in Venus.${LOCAL ? "" : " `pnpm rate:log` counts it."}`);
finish(`Next: pnpm verify:run ${LOCAL ? "out/local-mock" : "evidence"}/runs/${run.runId}.json`);
