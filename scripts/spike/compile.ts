// Builds the spike contracts in memory with the compiler and libraries the frozen contracts pin. Kept as they were
// when they were first simulated: they exist to prove encryption, decryption and settlement on chain, then are disposable.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ROOT } from "@float/core/node";
import type { Abi, Hex } from "viem";

export type Built = { abi: Abi; bytecode: Hex };

export function compileSpike(): Record<"W" | "FloatNet" | "Tally", Built> {
  const require = createRequire(join(ROOT, "contracts", "package.json"));
  const solc = require("solc");
  const sources = Object.fromEntries(["FloatNet", "Tally"].map((n) => [`${n}.sol`, { content: readFileSync(join(ROOT, "scripts", "spike", `${n}.sol`), "utf8") }]));
  const input = {
    language: "Solidity", sources,
    settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 200 }, outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input), {
    import(path: string) {
      try {
        return { contents: readFileSync(require.resolve(path), "utf8") };
      } catch {
        return { error: `cannot resolve ${path}` };
      }
    },
  }));
  const errors = (out.errors ?? []).filter((e: { severity: string }) => e.severity === "error");
  if (errors.length) throw new Error(errors.map((e: { formattedMessage: string }) => e.formattedMessage).join("\n"));
  const pick = (file: string, name: string): Built => ({ abi: out.contracts[file][name].abi, bytecode: `0x${out.contracts[file][name].evm.bytecode.object}` });
  return { W: pick("FloatNet.sol", "W"), FloatNet: pick("FloatNet.sol", "FloatNet"), Tally: pick("Tally.sol", "Tally") };
}
