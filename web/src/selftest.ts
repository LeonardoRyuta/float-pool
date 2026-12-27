// #/selftest: live Venus vU facts from chain, and the time the Zama web SDK needs to encrypt 42.
import { plainHttp } from "@float/core";
import { encryptWorker, PRIVATE } from "./app/route";
import { createPublicClient, createWalletClient, formatUnits, parseAbi } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";

const RPC = import.meta.env.VITE_FLOAT_RPC_URL || "https://bsc-testnet-dataseed.bnbchain.org";
const VTOKEN = "0x93969F17d4c1C7B22000eA26D5C2766E0f616D90";
const abi = parseAbi([
  "function getCash() view returns (uint256)",
  "function supplyRatePerBlock() view returns (uint256)",
  "function interestRateModel() view returns (address)",
  "function BLOCKS_PER_YEAR() view returns (uint256)",
]);

type Mode = "plain" | "shim";
type Timing = { first: number; second: number; isolated: boolean };
const KEY = "float.selftest.";

export async function runSelftest(root: HTMLElement) {
  const mode: Mode = new URLSearchParams(location.search).get("coi") === "0" ? "plain" : "shim";
  root.innerHTML = `
    <h1>Self-test</h1>
    <h2>Venus vU market (read from chain)</h2>
    <p>Supply rate: <strong data-testid="selftest-rate">reading...</strong><br>
       Cash: <strong data-testid="selftest-cash">reading...</strong></p>
    <h2>Encrypt 42 with the Zama web SDK</h2>
    <p>This load (${mode === "shim" ? "with" : "without"} the coi-serviceworker shim):
       <strong data-testid="selftest-encrypt-ms">working...</strong></p>
    <table data-testid="selftest-compare"></table>
    <p>The first encryption includes downloading the SDK's code and public key.
       <a href="${mode === "shim" ? "?coi=0" : "?"}#/selftest">Measure ${mode === "shim" ? "without" : "with"} the shim</a></p>`;
  const set = (id: string, text: string) => {
    root.querySelector(`[data-testid="${id}"]`)!.textContent = text;
  };
  const table = () => {
    const row = (m: Mode, label: string) => {
      const t: Timing | null = JSON.parse(localStorage.getItem(KEY + m) ?? "null");
      return `<tr><th>${label}</th><td>${t ? `${t.first} ms` : "not measured"}</td><td>${t ? `${t.second} ms` : ""}</td><td>${t ? (t.isolated ? "yes" : "no") : ""}</td></tr>`;
    };
    root.querySelector('[data-testid="selftest-compare"]')!.innerHTML =
      `<tr><th></th><th>first</th><th>second</th><th>cross-origin isolated</th></tr>${row("plain", "without shim")}${row("shim", "with shim")}`;
  };
  table();

  const chain = { ...bscTestnet, rpcUrls: { default: { http: [RPC] } } };
  const publicClient = createPublicClient({ chain, transport: plainHttp(RPC) });

  const market = async () => {
    const read = (functionName: "getCash" | "supplyRatePerBlock") => publicClient.readContract({ address: VTOKEN, abi, functionName });
    const model = await publicClient.readContract({ address: VTOKEN, abi, functionName: "interestRateModel" });
    const [perBlock, cash, blocksPerYear] = await Promise.all([
      read("supplyRatePerBlock"),
      read("getCash"),
      publicClient.readContract({ address: model, abi, functionName: "BLOCKS_PER_YEAR" }),
    ]);
    set("selftest-rate", `${(Number(formatUnits(perBlock * blocksPerYear, 18)) * 100).toFixed(2)}% a year`);
    set("selftest-cash", `${Number(formatUnits(cash, 18)).toFixed(2)} U`);
  };

  const encrypt = async () => {
    // A key made in memory for this measurement only; nothing is signed or sent.
    const account = privateKeyToAccount(generatePrivateKey());
    const sdk = new ZamaSDK(
      createConfig({
        chains: [{ ...zamaBscTestnet, network: RPC }],
        publicClient,
        walletClient: createWalletClient({ account, chain, transport: plainHttp(RPC) }),
        relayers: { [bscTestnet.id]: web(PRIVATE ? { offloadWorker: encryptWorker } : {}) },
      }),
    );
    let proofBytes = 0;
    const once = async () => {
      const t = performance.now();
      const { inputProof } = await sdk.encrypt({ values: [{ type: "euint64", value: 42n }], contractAddress: VTOKEN, userAddress: account.address });
      proofBytes = (inputProof.length - 2) / 2;
      return Math.round(performance.now() - t);
    };
    try {
      const timing: Timing = { first: await once(), second: await once(), isolated: window.crossOriginIsolated };
      localStorage.setItem(KEY + mode, JSON.stringify(timing));
      set("selftest-encrypt-ms", `${timing.first} ms first, ${timing.second} ms second; proof of ${proofBytes} bytes`);
      table();
    } finally {
      sdk.terminate();
    }
  };

  const fail = (id: string) => (e: unknown) => set(id, `failed: ${e instanceof Error ? e.message : String(e)}`);
  await Promise.all([market().catch(fail("selftest-rate")), encrypt().catch(fail("selftest-encrypt-ms"))]);
}
