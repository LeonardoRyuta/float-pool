// pnpm verify:contracts [--purpose main|rescue-demo]: publish the source on Sourcify, and on BscScan when
// ETHERSCAN_API_KEY is set. Sends no transaction. --dry-run and --local submit nothing: they compare the code on chain
// with a fresh build (chain 31337 is unknown to both services).
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addressUrl, type Address } from "@float/core";
import { setting } from "@float/core/node";
import { encodeAbiParameters, type Hex } from "viem";
import { args, DRY, env, fail, findDeployment, finish, LOCAL, ROOT, saveDeployment, say, start } from "./lib/common.js";

const purpose = args[0] === "--purpose" ? args[1] : args.length ? "" : "main";
if (purpose !== "main" && purpose !== "rescue-demo") fail("usage: pnpm verify:contracts [--purpose main|rescue-demo] [--dry-run|--local]");
await start(`verify ${purpose}`);
const SOURCIFY = "https://sourcify.dev/server";

const build = spawnSync(process.execPath, ["contracts/compile.mjs"], { cwd: ROOT, encoding: "utf8" });
if (build.status !== 0) fail(build.stdout + build.stderr);
const out = (name: string) => JSON.parse(readFileSync(join(ROOT, "contracts", "out", `${name}.json`), "utf8"));
const input = out("standard-input");
const version = (JSON.parse(out("FloatPool").metadata).compiler.version as string);
say(`solc ${version}, ${Object.keys(input.sources).length} source files, ${(JSON.stringify(input).length / 1024).toFixed(0)} KB of standard input`);

const d = findDeployment(purpose);
if (!d) {
  if (LOCAL) fail(`no "${purpose}" deployment on the local chain`);
  const chains = (await (await fetch(`${SOURCIFY}/chains`)).json()) as { chainId: number; supported: boolean }[];
  say(`Sourcify lists chain 97 as ${chains.find((c) => c.chainId === 97)?.supported ? "supported" : "NOT supported"}`);
  fail(`no "${purpose}" deployment on chain 97 yet: run \`pnpm deploy:testnet --purpose ${purpose}\` first`);
}
const wrapperArgs = (token: Address, name: string, symbol: string) =>
  encodeAbiParameters([{ type: "address" }, { type: "string" }, { type: "string" }], [token, name, symbol]);
const contracts: { what: string; name: string; address: Address; tx?: Hex; ctor: Hex }[] = [
  { what: "private dollars", name: "FloatWrapper", address: d.dollars, tx: d.deployTxs?.[0], ctor: wrapperArgs(d.underlying, "Float Private Dollar", "cU") },
  { what: "pool shares", name: "FloatWrapper", address: d.shares, tx: d.deployTxs?.[1], ctor: wrapperArgs(d.vToken, "Float Pool Share", "cvU") },
  {
    what: "pool", name: "FloatPool", address: d.pool, tx: d.deployTxs?.[2],
    ctor: encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint32" }, { type: "uint64" }, { type: "uint32" }],
      [d.dollars, d.shares, d.minMembers, BigInt(d.rescueDelay), d.bufferPpm]),
  },
];

/** The deployed code against the build. Immutables are zeros in the build, so those bytes may differ. */
async function sameCode(c: (typeof contracts)[number]): Promise<boolean> {
  const built = out(c.name).deployedBytecode as string;
  const chain = (await env.pc.getCode({ address: c.address })) ?? "0x";
  if (chain.length !== built.length) return false;
  for (let i = 2; i < built.length; i += 2) if (built.slice(i, i + 2) !== chain.slice(i, i + 2) && built.slice(i, i + 2) !== "00") return false;
  return true;
}
for (const c of contracts) {
  if (!(await sameCode(c))) fail(`${c.what} ${c.address}: the code on chain is not this build`);
  say(`${c.what} ${c.address}: code on chain matches this build`);
}
if (LOCAL || DRY) finish("nothing submitted. Publishing the source on Sourcify is not proven by this.");

const identifier = (name: string) => `src/${name}.sol:${name}`;
const json = async (res: Response) => ({ status: res.status, body: (await res.json()) as any });
let verified = 0;
for (const c of contracts) {
  const post = await json(await fetch(`${SOURCIFY}/v2/verify/97/${c.address}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ stdJsonInput: input, compilerVersion: version, contractIdentifier: identifier(c.name), ...(c.tx && { creationTransactionHash: c.tx }) }),
  }));
  if (post.status !== 202 && post.status !== 409) {
    say(`Sourcify refused ${c.what}: ${post.status} ${post.body.message}`);
    continue;
  }
  for (let i = 0; post.status === 202 && i < 60; i++) {
    const job = (await json(await fetch(`${SOURCIFY}/v2/verify/${post.body.verificationId}`))).body;
    if (job.isJobCompleted) {
      if (job.error) say(`Sourcify: ${job.error.message}`);
      break;
    }
    await env.sleep(3000);
  }
  // Ask for the stored result, whatever the job said.
  const { match } = (await json(await fetch(`${SOURCIFY}/v2/contract/97/${c.address}`))).body;
  say(`Sourcify ${match ? "verified" : "NOT VERIFIED"} (${match}): ${c.what} https://repo.sourcify.dev/97/${c.address}`);
  if (match) verified++;
}

const key = setting("ETHERSCAN_API_KEY");
if (!key) say("BscScan: no ETHERSCAN_API_KEY, not tried. The web form at https://testnet.bscscan.com/verifyContract takes contracts/out/standard-input.json.");
else {
  const api = (query: Record<string, string>, form?: Record<string, string>) =>
    fetch(`https://api.etherscan.io/v2/api?${new URLSearchParams({ chainid: "97", module: "contract", apikey: key, ...query })}`,
      form && { method: "POST", body: new URLSearchParams(form) }).then((r) => r.json() as Promise<{ status: string; message: string; result: string }>);
  for (const c of contracts) {
    const sent = await api({ action: "verifysourcecode" }, {
      contractaddress: c.address, sourceCode: JSON.stringify(input), codeformat: "solidity-standard-json-input",
      contractname: identifier(c.name), compilerversion: `v${version}`, constructorArguments: c.ctor.slice(2), licenseType: "3",
    });
    if (sent.status !== "1") {
      say(`BscScan answered for ${c.what}: ${sent.result}. If it says chain 97 needs a paid plan, use the web form.`);
      if (/already verified/i.test(sent.result)) continue;
      break;
    }
    let result = "Pending in queue";
    for (let i = 0; i < 20 && /pending/i.test(result); i++) {
      await env.sleep(5000);
      result = (await api({ action: "checkverifystatus", guid: sent.result })).result;
    }
    say(`BscScan ${c.what}: ${result}  ${addressUrl(c.address)}#code`);
  }
}
if (verified < contracts.length) fail(`${verified} of ${contracts.length} contracts verified on Sourcify`);
saveDeployment({ ...d, verified: true });
finish("all three contracts verified on Sourcify");
