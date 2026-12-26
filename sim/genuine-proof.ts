// pnpm --filter ./sim refresh-proof: writes fixtures/genuine-proof.json.
// Finds the two latest encrypted uint64 values that anyone on chain 97 made publicly decryptable, and asks Zama's key
// network for one decryption of both. Public data; sends no transaction. The suite uses the answer to show that the
// real verifier accepts a true proof of two uint64 values encoded as `settle` encodes them, and rejects everything else.
// Needed again only if Zama changes its signers.
import { writeFileSync } from "node:fs";
import { createPublicClient, encodeAbiParameters, http, parseAbi, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { decryptWithProof } from "../packages/core/src/zama.js";
import { ACL, pc, sdk, stop } from "./harness.js";

// The default RPC refuses eth_getLogs; this official host serves it.
const logs = createPublicClient({ chain: bscTestnet, transport: http("https://bsc-prebsc-dataseed.bnbchain.org", { timeout: 60_000 }) });
const abi = parseAbi(["event AllowedForDecryption(address indexed caller, bytes32[] handlesList)"]);
const isUint64 = (h: Hex) => h.slice(62, 64) === "05";

const head = await pc.getBlockNumber();
const handles: Hex[] = [];
for (let to = head - 2000n; handles.length < 2 && to > head - 100_000n; to -= 2000n)
  for (const l of await logs.getContractEvents({ address: ACL, abi, eventName: "AllowedForDecryption", fromBlock: to - 1999n, toBlock: to }))
    for (const h of l.args.handlesList ?? []) if (isUint64(h) && !handles.includes(h)) handles.push(h);
const pair = handles.slice(0, 2) as [Hex, Hex];
const r = await decryptWithProof(sdk, pair);
const values = pair.map((h) => BigInt((r.clearValues as Record<Hex, bigint>)[h]!)) as [bigint, bigint];
const ours = encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }], values);
console.log("handles", pair, "values", values);
console.log("the SDK's encoding equals abi.encode(uint64, uint64):", r.abiEncodedClearValues === ours);
writeFileSync(
  new URL("./fixtures/genuine-proof.json", import.meta.url),
  JSON.stringify({ handles: pair, values: values.map(String), abiEncodedClearValues: r.abiEncodedClearValues, decryptionProof: r.decryptionProof }, null, 2) + "\n",
);
stop();
process.exit(0);
