// pnpm health [wallet]: does Zama's key network answer right now? Public decryption of a fresh handle of anybody's, and
// user decryption of a balance of ours once a wallet holds one. Also the hosted keeper, as GitHub reports it: since when
// it runs, whether a successor waits, and whether it is switched on at all. And the last status of a keeper that ran on this machine. Sends and starts
// nothing. Exits 1 when a check failed or was slow, or when no hosted keeper runs or waits (on the mock chain: when
// the local one has stopped). On testnet it also says how many guest visits today's balances and limits allow and which
// limit stops the next one, and exits 1 below 20 (keeper/capacity.ts).
import { allDeployments } from "@float/core";
import { setting } from "@float/core/node";
import { formatEther, parseEther } from "viem";
import { visitCapacity, VISITS_WANTED } from "../keeper/capacity.js";
import { TOPUP_DAILY_CAP } from "../keeper/fuel.js";
import { guestWallets } from "../keeper/guestfile.js";
import { gh, hostedRuns, judgeHosted, switchedOn } from "../keeper/hosted.js";
import { judgeStatus, readStatus } from "../keeper/status.js";
import { args, env, fail, finish, LOCAL, reason, say, start, zamaOf } from "./lib/common.js";

await start("health");

/** The cap the hosted keeper is held to. Without the variable its workflow sets one that refills next to nothing. */
function hostedCap(): { wei: bigint; from: string } {
  try {
    return { wei: parseEther(gh("variable", "get", "KEEPER_TOPUP_DAILY_CAP").trim()), from: "the repository variable" };
  } catch {
    const own = setting("KEEPER_TOPUP_DAILY_CAP");
    if (own) return { wei: parseEther(own), from: "this machine's setting; the repository variable could not be read" };
    return { wei: parseEther("0.000001"), from: "the workflow's value without the variable; the variable could not be read (needs gh, signed in)" };
  }
}

/** Its own line and reason: a keeper that is switched off says nothing about how far the test BNB goes. */
async function visits(): Promise<boolean> {
  const balance = (name: string) => env.pc.getBalance({ address: env.fixedWallets().find((w) => w.name === name)!.address });
  const cap = hostedCap();
  const [keeper, house, guests, gasPrice] = await Promise.all([
    balance("keeper"),
    Promise.all(["house1", "house2"].map(balance)),
    Promise.all(guestWallets().map((g) => env.pc.getBalance({ address: g.address }))),
    env.pc.getGasPrice(),
  ]);
  const c = visitCapacity({ keeper, house, guests, dailyCap: cap.wei, gasPrice });
  const bnb = (wei: bigint) => Number(formatEther(wei)).toFixed(4);
  say(`guest visits today's state allows: ${c.visits} (at least ${VISITS_WANTED} wanted). Stopped by ${c.binds.name}.`);
  say(`  read: keeper ${bnb(keeper)}, house ${house.map(bnb).join(" and ")}, guests ${guests.map(bnb).join(", ") || "none"} test BNB; daily cap ${formatEther(cap.wei)}${cap.wei > TOPUP_DAILY_CAP ? `, held to ${formatEther(TOPUP_DAILY_CAP)} by the code` : ""} (${cap.from}); gas ${Number(gasPrice) / 1e9} gwei; as if nothing of today's limits were used`);
  for (const l of c.limits) say(`    ${String(l.visits).padStart(4)}  ${l.name}`);
  // The keeper pays what its node answers, so the count follows it. Some testnet nodes have answered ten times the usual price.
  if (gasPrice > 100_000_000n) say("  the gas price is above the usual 0.1 gwei, which lowers the count: run this again, another node may answer");
  return c.ok;
}
const names = args.length ? args : ["fay", "ana", "deployer"];
let name = names[0]!;
// The first of these wallets that holds a balance in any deployment; otherwise user decryption cannot be checked.
for (const n of names) {
  const holds = await Promise.all(allDeployments(env.CHAIN_ID).map((d) => env.pc.readContract({
    address: d.shares, functionName: "confidentialBalanceOf", args: [env.who(n).address],
    abi: [{ type: "function", name: "confidentialBalanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bytes32" }] }],
  })));
  if (holds.some((h) => !/^0x0{64}$/.test(h))) {
    name = n;
    break;
  }
}
const h = await (await zamaOf(name)).health();
say(`public decryption: ${h.publicMs === undefined ? "NOT CHECKED" : `${h.publicMs} ms`}`);
say(`user decryption (${name}): ${h.userMs === undefined ? "NOT CHECKED" : `${h.userMs} ms`}`);
say(h.detail);
const keeper = judgeStatus(readStatus());
say(keeper.line);
// Every reason is collected, so that one failure never hides another.
const wrong: string[] = [];
if (LOCAL && !keeper.ok) wrong.push("the keeper has stopped");
if (!LOCAL) {
  const on = switchedOn();
  try {
    const hosted = judgeHosted(await hostedRuns(), on);
    hosted.lines.forEach(say);
    if (!hosted.ok) wrong.push(on === false ? "for visitors, the hosted keeper is switched off" : "the hosted keeper has stopped or will not be followed");
  } catch (e) {
    wrong.push(`the state of the hosted keeper could not be read: ${reason(e)}`);
  }
  try {
    if (!(await visits())) wrong.push(`fewer than ${VISITS_WANTED} guest visits are paid for today`);
  } catch (e) {
    wrong.push(`the number of guest visits could not be read: ${reason(e)}`);
  }
}
if (!h.ok || [h.publicMs, h.userMs].some((ms) => ms !== undefined && ms > 60_000)) wrong.push("Zama's key network");
if (wrong.length) fail(wrong.map((w) => `health: NOT OK, ${w}`).join("\n"));
finish("health: ok");
