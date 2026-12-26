// pnpm first-proofs              own ciphertexts decrypted both ways, then a whole round on the spike contracts
// pnpm first-proofs --browser    Fay reads her balance in a real browser, with two kinds of signer (sends nothing)
// pnpm first-proofs --delegate   Gus lets Hal read his balance (one transaction): decides the auditor view
// Each also takes --dry-run or --local. Everything goes to evidence/first-proofs/.
import { existsSync, readFileSync } from "node:fs";
import { abis, allDeployments, formatDollars, sharesToDollars, exchangeRate, txUrl, type Deployment, type EvidenceRun, type Hash } from "@float/core";
import { rpcUrls } from "@float/core/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBsc } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { encodeAbiParameters, erc20Abi, parseEventLogs, type Hex } from "viem";
import { args, carefully, deployContract, DRY, env, fail, finish, LOCAL, outPath, preflight, saveDeployment, say, send, start, writeText, findDeployment, zamaOf } from "./lib/common.js";
import { DOLLAR, near, openRun } from "./lib/run.js";
import { market } from "./lib/venus.js";
import { decryptInBrowser, type BrowserResult } from "./spike/browser.js";
import { compileSpike } from "./spike/compile.js";

const mode = args[0] ?? "round";
if (args.length > 1 || !["round", "--browser", "--delegate"].includes(mode)) fail("usage: pnpm first-proofs [--browser|--delegate] [--dry-run|--local]");
await start(`first-proofs ${mode === "round" ? "" : mode}`.trim());

type Results = {
  flow?: { tally: string; userMs: number; publicMs: number };
  round?: { settleTx: Hash; encodingMatches: boolean; proofBytes: number; decryptMs: number; encryptMs: number[]; userDecryptMs: number[]; balances: Record<string, string> };
  browser?: BrowserResult[];
  delegated?: { ok: boolean; detail: string };
};
const RESULTS = outPath("first-proofs", "results.json");
const RUN = outPath("first-proofs", "first-proofs.json");
const JOINS = { fay: 100n, gus: 60n, hal: 40n } as const;
const NAMES = Object.keys(JOINS) as (keyof typeof JOINS)[];

function record(patch: Results): void {
  const r: Results = { ...(existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, "utf8")) : {}), ...patch };
  writeText(RESULTS, JSON.stringify(r, null, 2) + "\n");
  const link = (h: Hash) => (LOCAL ? `\`${h}\`` : `[${h}](${txUrl(h)})`);
  writeText(outPath("first-proofs", "REPORT.md"), `# First proofs${LOCAL ? " (LOCAL MOCK: proves the script, nothing about Zama's network)" : " on BSC testnet"}

Written by \`pnpm first-proofs\`. Hashes of every step: \`first-proofs.json\` beside this file.

- Own ciphertext: ${r.flow ? `user decryption ${r.flow.userMs} ms, public decryption ${r.flow.publicMs} ms after making it public (${r.flow.tally})` : "not run"}
- Spike round: ${r.round ? `settled in ${link(r.round.settleTx)}: 200.00 U from the pool to Venus` : "not run"}
- Encoding \`checkSignatures\` accepted: ${r.round ? `abi.encode(uint64 netSupply, uint64 netRedeem), ${r.round.encodingMatches ? "identical to" : "DIFFERENT from"} the SDK's own; proof ${r.round.proofBytes} bytes. ${r.round.encodingMatches ? "C1 confirmed." : "C1 needs a look."}` : "not run"}
- Balances read by their owners in Node: ${r.round ? Object.entries(r.round.balances).map(([n, b]) => `${n} ${b}`).join(", ") : "not run"}
- Times in Node: ${r.round ? `net decrypted ${r.round.decryptMs} ms after the close; encrypt ${r.round.encryptMs.join(", ")} ms; user decryption ${r.round.userDecryptMs.join(", ")} ms` : "not run"}
- In a browser: ${r.browser ? r.browser.map((b) => `${b.signer}: ${b.balance} U in ${b.ms} ms`).join("; ") : "not run (`pnpm first-proofs --browser`)"}
- Delegated decryption (Gus lets Hal read): ${r.delegated ? `${r.delegated.ok ? "GREEN" : "RED"}: ${r.delegated.detail}` : "not run (`pnpm first-proofs --delegate`)"}
`);
}

if (mode === "round") await round();
else if (mode === "--browser") await browser();
else await delegate();
finish();

async function round(): Promise<void> {
  const joiner = ["faucet", "approve", "wrap", "join"] as const;
  const { underlying, vToken } = market();
  const old = findDeployment("spike");
  if (old && !LOCAL && !DRY) fail(`the spike is deployed already (${old.pool}); its results are in evidence/first-proofs/`);
  await preflight({
    deployer: ["deployTally", "tallyAdd", "tallyReveal", "deploySpikeWrapper", "deploySpikeWrapper", "deploySpikePool", "setPool", "setPool", "close", "settle", "claim", "claim", "claim"],
    fay: [...joiner], gus: [...joiner], hal: [...joiner],
  });
  const built = compileSpike();
  const log: string[] = [];
  const note = (text: string) => (log.push(`${new Date().toISOString()} ${text}`), say(text));

  // 1. Our own fresh ciphertext, decrypted for its owner and then in public. Never done before on this network by us.
  const me = env.who("deployer");
  const zama = await zamaOf("deployer");
  const tally = await deployContract("deployer", built.Tally.abi, built.Tally.bytecode, []);
  note(`Tally ${tally.address} ${tally.hash} gas ${tally.gasUsed}`);
  const sealed = await zama.encrypt64(42n, tally.address, me.address);
  const added = await send("deployer", { address: tally.address, abi: built.Tally.abi, functionName: "add", args: [sealed.handle, sealed.proof] });
  note(`encrypted 42 in ${sealed.ms} ms; add ${added.hash} gas ${added.gasUsed}`);
  const total = (await env.pc.readContract({ address: tally.address, abi: built.Tally.abi, functionName: "total" })) as Hex;
  let at = Date.now();
  const own = await carefully("deployer", "user decryption", () => zama.userDecrypt(total, tally.address));
  const userMs = Date.now() - at;
  note(`user decryption: ${own} after ${userMs} ms (expected 42)`);
  const reveal = await send("deployer", { address: tally.address, abi: built.Tally.abi, functionName: "reveal" });
  note(`reveal ${reveal.hash} gas ${reveal.gasUsed}`);
  at = Date.now();
  const open = (await carefully("deployer", "public decryption", () => zama.publicDecrypt([total]))).values[0];
  const publicMs = Date.now() - at;
  note(`public decryption: ${open} after ${publicMs} ms (expected 42)`);
  writeText(outPath("first-proofs", "flow.log"), log.join("\n") + "\n");
  if (own !== 42n || open !== 42n) fail("a decryption returned the wrong value");
  record({ flow: { tally: tally.address, userMs, publicMs } });

  // 2. The spike contracts and one real round.
  const dollars = await deployContract("deployer", built.W.abi, built.W.bytecode, [underlying]);
  const shares = await deployContract("deployer", built.W.abi, built.W.bytecode, [vToken]);
  const pool = await deployContract("deployer", built.FloatNet.abi, built.FloatNet.bytecode, [dollars.address, shares.address, 3n]);
  const links = [];
  for (const w of [dollars, shares]) links.push(await send("deployer", { address: w.address, abi: built.W.abi, functionName: "setPool", args: [pool.address] }));
  const d: Deployment = {
    generation: Math.max(0, ...allDeployments(env.CHAIN_ID).map((x) => x.generation)) + 1,
    purpose: "spike", label: `${LOCAL ? "Local mock: " : ""}Spike contracts (first proofs)`,
    pool: pool.address, dollars: dollars.address, shares: shares.address, underlying, vToken,
    deployBlock: Number(dollars.blockNumber), deployedAt: new Date().toISOString(),
    deployTxs: [dollars, shares, pool, ...links].map((x) => x.hash), minMembers: 3, rescueDelay: 3600, bufferPpm: 5, verified: false,
  };
  saveDeployment(d);
  const run = openRun("first-proofs", "First proofs on the spike contracts", d, ["deployer", ...NAMES], false, RUN);
  await run.guarded(async () => {
    const net = { address: d.pool, abi: built.FloatNet.abi };
    for (const n of NAMES) await run.makePrivate(n);
    for (const n of NAMES) await run.join(n, JOINS[n]);
    run.step("close", "deployer", await send("deployer", { ...net, functionName: "close" }), { round: 0 });
    const ep = (await env.pc.readContract({ ...net, functionName: "ep", args: [0n] })) as readonly [Hex, Hex, bigint, bigint, Hex, Hex, bigint, number, bigint];
    at = Date.now();
    const opened = await carefully("deployer", "decrypt the net", () => zama.publicDecrypt([ep[4], ep[5]]));
    const decryptMs = Date.now() - at;
    const [supply, redeem] = opened.values as [bigint, bigint];
    run.step("decrypt", "deployer", null, { round: 0, ms: decryptMs, public: { netSupplyDollarUnits: String(supply) }, hidden: ["join total", "exit total"] });
    const encodingMatches = opened.encoded.toLowerCase() === encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }], [supply, redeem]).toLowerCase();
    run.check("the SDK encodes the net as abi.encode(uint64, uint64)", encodingMatches, `${(opened.encoded.length - 2) / 2} bytes`);
    const settled = await send("deployer", { ...net, functionName: "settle", args: [0n, supply, redeem, opened.proof] });
    run.step("settle", "deployer", settled, { round: 0, public: { netSupplyDollarUnits: String(supply) } });
    const { logs } = await env.pc.getTransactionReceipt({ hash: settled.hash });
    const toVenus = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs })
      .filter((e) => env.sameAddress(e.address, underlying) && env.sameAddress(e.args.from, d.pool) && env.sameAddress(e.args.to, vToken))
      .reduce((s, e) => s + e.args.value, 0n);
    run.check("Venus received exactly 200 U from the pool", toVenus === 200n * 10n ** 18n && supply === 200n * DOLLAR, `${Number(toVenus) / 1e18} U`);
    run.rounds({ id: 0, members: NAMES.map((n) => env.who(n).address), direction: "supply", net: String(supply), unit: "dollar", settleTx: settled.hash, venusAmountRaw: String(toVenus), movedTotalDisclosed: String(200n * DOLLAR) });
    for (const n of NAMES)
      run.step("claim", "deployer", await send("deployer", { ...net, functionName: "claim", args: [0n, env.who(n).address] }), { round: 0, public: { member: n }, hidden: ["amount paid out"] });
    const balances: Record<string, string> = {};
    for (const n of NAMES) {
      const b = await run.balances(n);
      balances[n] = formatDollars(b.poolBalanceDollarUnits);
      run.check(`${n} reads their own balance`, near(b.poolBalanceDollarUnits, JOINS[n] * DOLLAR), `${balances[n]} U, expected ${JOINS[n]}.00 within 0.01`);
    }
    await run.save("Contracts of the feasibility spike, before the freeze. They have no breadcrumbs and no RoundSettled event, so verify:run does not apply to this file.");
    record({ round: { settleTx: settled.hash, encodingMatches, proofBytes: (opened.proof.length - 2) / 2, decryptMs, encryptMs: run.timings.encrypt, userDecryptMs: run.timings.userDecrypt, balances } });
  });
  say(`Next: pnpm first-proofs --browser${LOCAL ? " --local" : ""}`);
}

function spike(): Deployment {
  return findDeployment("spike") ?? fail("no spike deployment: run `pnpm first-proofs` first");
}

async function browser(): Promise<void> {
  if (DRY) finish("would open the one-button page twice as Fay and read her balance. Sends nothing.");
  const results = await decryptInBrowser(spike(), "fay");
  for (const r of results) {
    say(`${r.signer}: ${r.address} reads ${r.balance} U, decrypted in ${r.ms} ms`);
    if (!env.sameAddress(r.address, env.who("fay").address)) fail("that is not Fay");
  }
  record({ browser: results });
}

async function delegate(): Promise<void> {
  await preflight({ gus: ["delegate"] });
  const d = spike();
  if (LOCAL) return record({ delegated: { ok: false, detail: "not tried: the local mock is not Zama's network, so its answer would decide nothing" } });
  const sdkOf = (name: string) =>
    new ZamaSDK(createConfig({ chains: [{ ...zamaBsc, network: rpcUrls(97)[0]! }], publicClient: env.pc, walletClient: env.who(name).wc, relayers: { [zamaBsc.id]: node() } } as never));
  const [gus, hal] = [env.who("gus"), env.who("hal")];
  try {
    const granted = await sdkOf("gus").delegations.delegateDecryption({ contractAddress: d.shares, delegateAddress: hal.address, expirationDate: new Date(Date.now() + 7 * 86_400_000) });
    say(`Gus lets Hal read for a week: ${granted.txHash}`);
    const handle = (await env.pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [gus.address] })) as Hex;
    const at = Date.now();
    // The relayer refuses a permit stamped ahead of its own clock, and needs a while to see a new delegation.
    const reader = sdkOf("hal");
    const ask = async () => {
      for (let tries = 1; ; tries++) {
        try {
          return await reader.decryption.delegatedDecryptValues([{ encryptedValue: handle, contractAddress: d.shares }], gus.address);
        } catch (error) {
          if (tries >= 12) throw error;
          say(`  delegated read: ${env.short(error)} Trying again.`);
          await env.sleep(15_000);
        }
      }
    };
    const values = await ask();
    const read = sharesToDollars(BigInt(Object.values(values)[0] as bigint), await exchangeRate(env.pc, d.vToken));
    const ok = near(read, JOINS.gus * DOLLAR, 50_000n);
    record({ delegated: { ok, detail: `Hal read ${formatDollars(read)} U of Gus's in ${Date.now() - at} ms; permission given in ${granted.txHash}` } });
  } catch (error) {
    record({ delegated: { ok: false, detail: env.short(error) } });
  }
}
