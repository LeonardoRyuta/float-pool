// tsx scripts/signatures.ts --local: how often a member's own wallet asks for a confirmation, per action. Mock chain only.
// The wallet is an injected one (EIP-1193): an address and a `request` function, as MetaMask gives the page. Every
// eth_sendTransaction and every eth_signTypedData_v4 it receives is one confirmation. The same core calls as the site's.
// Needs `pnpm local` with nobody in the open round, and the stand-in keys of tools/local-keys.mjs.
import { actions, publicExit, type ZamaClient } from "@float/core";
import { createLocalZama } from "@float/core/local";
import { setting } from "@float/core/node";
import { createWalletClient, custom, http, parseEther, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { DOLLAR } from "./lib/run.js";
import { env, fail, finish, LOCAL, say, start } from "./lib/common.js";

if (!LOCAL) fail("usage: tsx scripts/signatures.ts --local   (mock chain only)");
await start("signatures");
const d = env.deployment();
const rpcUrl = setting("FLOAT_LOCAL_RPC") || "http://127.0.0.1:8545";
/** The mock refuses a permit that is newer than the last block, so its clock is set a little ahead first. */
async function mine() {
  const ahead = Math.floor(Date.now() / 1000) + 30;
  if (Number((await env.pc.getBlock()).timestamp) < ahead - 15) await env.pc.request({ method: "evm_mine", params: [ahead] } as never);
}

function injected() {
  const account = privateKeyToAccount(generatePrivateKey());
  const signer = createWalletClient({ account, chain: hardhat, transport: http(rpcUrl) });
  const seen = { transactions: 0, signatures: 0 };
  const request = async ({ method, params }: { method: string; params?: any }): Promise<unknown> => {
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [account.address];
    if (method === "eth_sendTransaction") {
      seen.transactions++;
      const { to, data, gas } = params[0];
      return signer.sendTransaction({ to, data, gas: gas ? BigInt(gas) : undefined });
    }
    if (method === "eth_signTypedData_v4") {
      seen.signatures++;
      return account.signTypedData(JSON.parse(params[1]));
    }
    if (/sign/i.test(method)) fail(`the page asked for ${method}, which this script does not count`);
    return env.pc.request({ method, params } as never);
  };
  // No local account: viem and the Zama SDK have to go through `request` for everything that needs the key.
  return { address: account.address, wc: createWalletClient({ account: account.address, chain: hardhat, transport: custom({ request } as never) }), seen };
}

async function member() {
  const w = injected();
  await env.fund(w.address, parseEther("1"));
  const zama = await createLocalZama(w.wc, { rpcUrl });
  const patched: ZamaClient = { ...zama, userDecrypt: async (h, c) => (await mine(), zama.userDecrypt(h, c)) };
  const context = { pc: env.pc, wc: w.wc, zama: patched, d };
  return { ...w, zama: patched, act: actions(context), exit: publicExit(context) };
}
type Member = Awaited<ReturnType<typeof member>>;

const rows: [string, number, number][] = [];
async function count(m: Member, what: string, work: () => Promise<unknown>) {
  const before = { ...m.seen };
  await work();
  rows.push([what, m.seen.transactions - before.transactions, m.seen.signatures - before.signatures]);
}

const others = [env.who("house1"), env.who("house2")];
/** Two others take seats, and somebody else closes, settles and claims. */
async function roundWithOthers() {
  for (const w of others) await joinOther(w);
  await finishByOther();
}
async function joinOther(w: env.Who) {
  await mine();
  await (await w.act()).addToPool(25n * DOLLAR);
}
const finishByOther = async () => (await env.who("keeper").act()).finishRound();
const open = async () => (await env.poolRead<readonly unknown[]>("membersOf", [BigInt(await env.currentRound())])).length;
if (await open()) fail("the open round is not empty: start a fresh `pnpm local`");

const m = await member();
await count(m, "Get test dollars", () => m.act.getTestDollars());
await count(m, "First add to the pool", () => m.act.addToPool(100n * DOLLAR));
await count(m, "Read your own amount in the open round, first time", async () => m.act.pendingAmounts(await env.currentRound()));
await count(m, "Take it back", () => m.act.withdrawPending());
await count(m, "Add again", () => m.act.addToPool(100n * DOLLAR));
await roundWithOthers();
await count(m, "Show my balance, first time", () => m.act.balances());
await count(m, "Show my balance, again", () => m.act.balances());
await count(m, "Pay someone", () => m.act.pay(others[0]!.address, 10n * DOLLAR));
await count(m, "Leave with part", () => m.act.leave(10n * DOLLAR));
await roundWithOthers();
await count(m, "Leave with everything", () => m.act.leave("all"));
for (const w of others) await joinOther(w);
await count(m, "Finish a round of three alone", () => m.act.finishRound());
let request: Hex = "0x";
await count(m, "Cash out, step 1", async () => (request = (await m.act.cashOutRequest(25n * DOLLAR)).requestId));
await count(m, "Cash out, step 2", () => m.act.cashOutFinalize(request));

// Somebody who was only paid, on a new wallet.
const paid = await member();
await mine();
const payer = await env.who("house1").act();
await payer.pay(paid.address, 20n * DOLLAR);
await count(paid, "Payee: see what arrived and the balance, first time", async () => (await paid.act.lastReceived(), await paid.act.balances()));
await count(paid, "Leave alone, in public (three steps)", async () => {
  const { requestId } = await paid.exit.request("all");
  await paid.exit.finalize(requestId);
  await paid.exit.redeem();
});

// The core reads the private-dollar balance before a join. A wallet that comes back with it filled signs once more.
const back = await member();
await back.act.getTestDollars();
await back.act.addToPool(50n * DOLLAR);
const fresh = await createLocalZama(back.wc, { rpcUrl });
const later: Member = { ...back, act: actions({ pc: env.pc, wc: back.wc, zama: { ...fresh, userDecrypt: async (h, c) => (await mine(), fresh.userDecrypt(h, c)) }, d }) };
await count(later, "Add again, when nothing was signed before", () => later.act.addToPool(10n * DOLLAR));

const wide = Math.max(...rows.map(([w]) => w.length));
say(`${"action".padEnd(wide)}  transactions  signatures`);
for (const [what, tx, sig] of rows) say(`${what.padEnd(wide)}  ${String(tx).padStart(12)}  ${String(sig).padStart(10)}`);
finish();
