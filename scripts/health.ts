// pnpm health [wallet]: does Zama's key network answer right now? Public decryption of a fresh handle of anybody's, and
// user decryption of a balance of ours once a wallet holds one. Sends nothing. Exits 1 when a check failed or was slow.
import { allDeployments } from "@float/core";
import { args, env, fail, finish, say, start, zamaOf } from "./lib/common.js";

await start("health");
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
if (!h.ok || [h.publicMs, h.userMs].some((ms) => ms !== undefined && ms > 60_000)) fail("health: NOT OK");
finish("health: ok");
