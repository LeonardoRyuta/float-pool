// pnpm deploy:testnet --purpose main|rescue-demo [--review <file>] [--replace] [--dry-run|--local]
// Builds the contracts, deploys two wrappers and the pool, links them once, checks the links, records the deployment.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { abis, allDeployments, type Address, type Deployment } from "@float/core";
import { keccak256, type Abi, type Hex } from "viem";
import { args, deployContract, env, fail, findDeployment, finish, git, LOCAL, outPath, preflight, ROOT, saveDeployment, say, send, start, writeText } from "./lib/common.js";
import { market } from "./lib/venus.js";

const usage = "usage: pnpm deploy:testnet --purpose main|rescue-demo [--review <file>] [--replace] [--dry-run|--local]";
let purpose = "";
let review = "";
let replace = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--purpose") purpose = args[++i] ?? "";
  else if (args[i] === "--review") review = args[++i] ?? "";
  else if (args[i] === "--replace") replace = true;
  else fail(usage);
}
if (purpose !== "main" && purpose !== "rescue-demo") fail(usage);
if (review && !existsSync(join(ROOT, review))) fail(`--review ${review}: no such file in the repository`);
const params = { minMembers: 3, rescueDelay: purpose === "main" ? 3600 : 120, bufferPpm: 20 };

await start(`deploy ${purpose}`);
const { underlying, vToken } = market();
const existing = findDeployment(purpose);
if (existing && !LOCAL && !replace) fail(`a "${purpose}" deployment exists (${existing.pool}). --replace deploys a new one and archives it.`);
if (!LOCAL && git("status", "--porcelain", "--", "contracts")) fail("contracts/ has uncommitted changes: deploy only committed source");
const build = spawnSync(process.execPath, ["contracts/compile.mjs"], { cwd: ROOT, encoding: "utf8" });
if (build.status !== 0) fail(build.stdout + build.stderr);
say(build.stdout.trim());
const artifact = (name: string) => JSON.parse(readFileSync(join(ROOT, "contracts", "out", `${name}.json`), "utf8")) as { abi: Abi; bytecode: Hex; deployedBytecode: Hex };
const [wrapper, pool] = [artifact("FloatWrapper"), artifact("FloatPool")];

const onVenus = (await env.pc.readContract({ address: vToken, abi: abis.vToken, functionName: "underlying" })) as Address;
if (!env.sameAddress(onVenus, underlying)) fail(`${vToken} is over ${onVenus}, not ${underlying}`);
await preflight({ deployer: ["deployWrapper", "deployWrapper", "deployPool", "setPool", "setPool"] });

const txs: Hex[] = [];
async function deploy(what: string, a: typeof wrapper, ctor: readonly unknown[]) {
  const sent = await deployContract("deployer", a.abi, a.bytecode, ctor);
  txs.push(sent.hash);
  say(`${what.padEnd(8)} ${sent.address}  ${sent.hash}  gas ${sent.gasUsed}`);
  return sent;
}
const dollars = await deploy("dollars", wrapper, [underlying, "Float Private Dollar", "cU"]);
const shares = await deploy("shares", wrapper, [vToken, "Float Pool Share", "cvU"]);
const main = await deploy("pool", pool, [dollars.address, shares.address, params.minMembers, params.rescueDelay, params.bufferPpm]);
for (const token of [dollars, shares]) {
  const sent = await send("deployer", { address: token.address, abi: wrapper.abi, functionName: "setPool", args: [main.address] });
  txs.push(sent.hash);
  say(`setPool  ${token.address}  ${sent.hash}  gas ${sent.gasUsed}`);
}

// The links are fixed for good, so a wrong one must be found now (contracts/LIMITS.md).
const read = (address: Address, abi: Abi, functionName: string) => env.pc.readContract({ address, abi, functionName });
const links: [string, unknown, unknown][] = [
  ["dollars.pool", await read(dollars.address, wrapper.abi, "pool"), main.address],
  ["shares.pool", await read(shares.address, wrapper.abi, "pool"), main.address],
  ["dollars.underlying", await read(dollars.address, wrapper.abi, "underlying"), underlying],
  ["shares.underlying", await read(shares.address, wrapper.abi, "underlying"), vToken],
  ["pool.dollars", await read(main.address, pool.abi, "dollars"), dollars.address],
  ["pool.shares", await read(main.address, pool.abi, "shares"), shares.address],
  ["pool.underlying", await read(main.address, pool.abi, "underlying"), underlying],
  ["pool.vToken", await read(main.address, pool.abi, "vToken"), vToken],
  ["pool.minMembers", await read(main.address, pool.abi, "minMembers"), params.minMembers],
  ["pool.rescueDelay", await read(main.address, pool.abi, "rescueDelay"), params.rescueDelay],
  ["pool.bufferPpm", await read(main.address, pool.abi, "bufferPpm"), params.bufferPpm],
  ["dollars.rate", await read(dollars.address, wrapper.abi, "rate"), 10n ** 12n],
  ["shares.rate", await read(shares.address, wrapper.abi, "rate"), 100n],
];
const wrong = links.filter(([, got, want]) => String(got).toLowerCase() !== String(want).toLowerCase());
if (wrong.length) fail(`links are wrong, deployment NOT recorded: ${wrong.map(([n, got, want]) => `${n} is ${got}, expected ${want}`).join("; ")}`);
say(`${links.length} links and parameters read back as expected`);

const deployment: Deployment = {
  generation: Math.max(0, ...allDeployments(env.CHAIN_ID).map((d) => d.generation)) + 1,
  purpose,
  label: `${LOCAL ? "Local mock: " : ""}${purpose === "main" ? "Float pool" : "Rescue demo pool (two-minute deadline)"}`,
  pool: main.address, dollars: dollars.address, shares: shares.address, underlying, vToken,
  deployBlock: Number(dollars.blockNumber), deployedAt: new Date().toISOString(), deployTxs: txs, ...params, verified: false,
};
saveDeployment(deployment);

if (purpose === "main")
  writeText(outPath("FREEZE.md"), `# Contract freeze${LOCAL ? " (LOCAL MOCK rehearsal, not a freeze)" : ""}

- Commit: ${git("rev-parse", "HEAD")}
- Deployed: ${deployment.deployedAt}, chain ${env.CHAIN_ID}, block ${deployment.deployBlock}
- FloatPool ${main.address}, private dollars ${dollars.address}, pool shares ${shares.address}
- Runtime code hashes: ${await Promise.all([main, dollars, shares].map(async (c) => keccak256((await env.pc.getCode({ address: c.address }))!))).then((h) => h.join(", "))}
- Review: ${review || "NOT GIVEN (pass --review <file>)"}
- Test and simulation output it rests on: \`.team/log.md\` and \`contracts/GAS.md\` at that commit
`);
finish(`deployed. Next: pnpm verify:contracts${LOCAL ? " --local" : ""}`);
