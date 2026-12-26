// Unit tests of contracts/ on Zama's cleartext mock stack (the official Hardhat 3 plugin). The Float contracts are
// not compiled here: the tests deploy the bytecode that `pnpm compile` wrote to contracts/out, which is the bytecode
// that gets deployed. Hardhat compiles only the two mocks, with the pinned solc from npm (no compiler download).
import { createRequire } from "node:module";
import { join } from "node:path";
import fhevmPlugin from "@fhevm/hardhat-plugin-v3";
import hardhatNodeTestRunner from "@nomicfoundation/hardhat-node-test-runner";
import hardhatViem from "@nomicfoundation/hardhat-viem";
import { defineConfig } from "hardhat/config";

const require = createRequire(import.meta.url);
const cache = process.env.FLOAT_HARDHAT_CACHE;

export default defineConfig({
  plugins: [hardhatViem, hardhatNodeTestRunner, fhevmPlugin],
  paths: {
    sources: "./mocks",
    tests: { nodejs: "./unit" },
    cache: cache ? join(cache, "cache") : "./cache",
    artifacts: cache ? join(cache, "artifacts") : "./artifacts",
  },
  solidity: {
    version: "0.8.28",
    path: require.resolve("solc/soljson.js"),
    settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 200 } },
  },
});
