// Which chain the app reads, and its one public client.
import { allDeployments, registerDeployments, type ChainId, type Deployment } from "@float/core";
import { createPublicClient, http, type PublicClient } from "viem";
import { bscTestnet, hardhat } from "viem/chains";

export const CHAIN_ID: ChainId = import.meta.env.VITE_FLOAT_CHAIN === "local" ? 31337 : 97;
export const LOCAL = CHAIN_ID === 31337;
export const RPC_URL: string =
  import.meta.env.VITE_FLOAT_RPC_URL || (LOCAL ? "http://127.0.0.1:8545" : "https://bsc-testnet-dataseed.bnbchain.org");

// deployments/31337.json exists only after `pnpm local`, so it is picked up if it is there at build time.
if (LOCAL) {
  const files = import.meta.glob("../../../packages/core/deployments/31337.json", { eager: true, import: "default" });
  for (const file of Object.values(files)) registerDeployments(file as Parameters<typeof registerDeployments>[0]);
}

export const chain = { ...(LOCAL ? hardhat : bscTestnet), rpcUrls: { default: { http: [RPC_URL] } } };
export const pc = createPublicClient({ chain, transport: http(RPC_URL), pollingInterval: LOCAL ? 200 : 1500 }) as PublicClient;

/** Venus's vU market and the U dollar on BSC testnet, for reads before a Float pool exists. */
export const VENUS_VU = "0x93969F17d4c1C7B22000eA26D5C2766E0f616D90";
export const TEST_U = "0x180Bc1a9843A65D4116e44886FD3558515a56A49";

export function mainDeployment(): Deployment | null {
  return allDeployments(CHAIN_ID).filter((d) => d.purpose === "main").sort((a, b) => b.generation - a.generation)[0] ?? null;
}

export const REPO = "https://github.com/LeonardoRyuta/float-pool";

/** `?capture=1` before or after the hash. */
export const captureMode = () =>
  new URLSearchParams(location.search).get("capture") === "1" ||
  new URLSearchParams(location.hash.split("?")[1] ?? "").get("capture") === "1";
