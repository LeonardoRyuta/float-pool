// pnpm proof [--again] [--dry-run|--local]: the first round on the frozen pool. Fay, Gus and Hal each make 1,000 private
// and join with 500, 60 and 40; 600 U reach Venus; Gus pays Hal 10. Writes runs/proof-01.json and timings.md.
import { formatDollars } from "@float/core";
import { args, DRY, env, fail, findDeployment, finish, LOCAL, outPath, preflight, say, start, writeText } from "./lib/common.js";
import type { Plan } from "./lib/gas.js";
import { DOLLAR, near, openRun, publicInOf } from "./lib/run.js";

if (args.some((a) => a !== "--again")) fail("usage: pnpm proof [--again] [--dry-run|--local]");
await start("proof");
const JOINS = { fay: 500n, gus: 60n, hal: 40n } as const;
const NAMES = Object.keys(JOINS) as (keyof typeof JOINS)[];
const joiner = ["faucet", "approve", "wrap", "join"] as const;
const plan: Plan = { deployer: ["close", "settle", "claim", "claim", "claim"], fay: [...joiner], gus: [...joiner, "pay"], hal: [...joiner] };
const d = findDeployment("main");
if (!d && !DRY) fail("no main deployment: run `pnpm deploy:testnet --purpose main` first");
if (!d) {
  say("no main deployment yet; this is the cost only");
  await preflight(plan);
}
const run = openRun("proof", "The first round on the frozen pool", d!, ["deployer", ...NAMES], args.includes("--again"));
await run.requireEmptyRound();
await preflight(plan);

await run.guarded(async () => {
  for (const n of NAMES) await run.makePrivate(n);
  for (const n of NAMES) await run.join(n, JOINS[n]);
  const id = await run.close();
  const net = await run.settleAndClaim(id);
  run.check("settle: Venus received exactly the decrypted net", net.netSupply === 600n * DOLLAR && net.netRedeem === 0n, `${formatDollars(net.netSupply)} U supplied, expected 600.00`);
  const before = await run.balances("hal", false);
  await run.pay("gus", "hal", 10n);
  const expected = { fay: 500n, gus: 50n, hal: 50n };
  for (const n of NAMES) {
    const b = await run.balances(n);
    // On a second proof the wallets already hold something: only the first one checks the whole balance.
    const want = expected[n] * DOLLAR;
    const got = args.includes("--again") ? want : b.poolBalanceDollarUnits;
    run.check(`${n} reads their own balance`, near(got, want, 20_000n), `${formatDollars(b.poolBalanceDollarUnits)} U in the pool, expected ${formatDollars(want)}`);
    if (n === "hal") run.check("the payment arrived", near(b.poolBalanceDollarUnits - before.poolBalanceDollarUnits, 10n * DOLLAR), `${formatDollars(b.poolBalanceDollarUnits - before.poolBalanceDollarUnits)} U more`);
  }
  for (const n of NAMES) {
    const wrapped = (await publicInOf(d!, env.who(n).address)) / 10n ** 12n;
    run.check(`${n} did not wrap the amount joined with`, wrapped % (1000n * DOLLAR) === 0n && wrapped > JOINS[n] * DOLLAR, `${formatDollars(wrapped)} U made private`);
  }
  await run.save();
  const median = (l: number[]) => (l.length ? `${[...l].sort((a, b) => a - b)[l.length >> 1]} ms` : "none");
  const t = run.timings;
  writeText(outPath("timings.md"), `# Measured times${LOCAL ? " (LOCAL MOCK, says nothing about the real network)" : ""}

From \`${run.runId}\`, ${new Date().toISOString()}, in Node on the team's machine.

| What | Median | All (ms) |
|---|---:|---|
| Encrypt an amount | ${median(t.encrypt)} | ${t.encrypt.join(", ")} |
| Net decrypted after close | ${median(t.decryptReady)} | ${t.decryptReady.join(", ")} |
| Settle, sent to mined | ${median(t.settle)} | ${t.settle.join(", ")} |
| Claim, sent to mined | ${median(t.claim)} | ${t.claim.join(", ")} |
| Read an own balance (user decryption) | ${median(t.userDecrypt)} | ${t.userDecrypt.join(", ")} |
`);
});
finish("proof recorded. Next: pnpm verify:run " + `${LOCAL ? "out/local-mock" : "evidence"}/runs/${run.runId}.json`);
