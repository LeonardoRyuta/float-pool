// Which chain the app reads, and its one public client.
import { allDeployments, freshHttp, registerDeployments, WEB_RPCS_97, type ChainId, type Deployment, type Purpose } from "@float/core";
import { focusManager } from "@tanstack/react-query";
import { createPublicClient, http, type PublicClient, type Transport } from "viem";
import { bscTestnet, hardhat } from "viem/chains";
import { calm } from "./calm";
import { PRIVATE } from "./route";

export const CHAIN_ID: ChainId = import.meta.env.VITE_FLOAT_CHAIN === "local" ? 31337 : 97;
export const LOCAL = CHAIN_ID === 31337;
/** The chain in a sentence. */
export const CHAIN_NAME = LOCAL ? "the local mock chain" : "BSC testnet";
export const RPC_URL: string =
  import.meta.env.VITE_FLOAT_RPC_URL || (LOCAL ? "http://127.0.0.1:8545" : WEB_RPCS_97[0]);
/** The next one is asked when one fails, so the site does not hang on one host. */
export const RPC_URLS = LOCAL ? [RPC_URL] : [RPC_URL, ...WEB_RPCS_97].filter((url) => !PRIVATE || !url.includes("drpc.org")); // its free plan refuses many reads in one request

// deployments/31337.json exists only after `pnpm local`, so it is picked up if it is there at build time.
if (LOCAL) {
  const files = import.meta.glob("../../../packages/core/deployments/31337.json", { eager: true, import: "default" });
  for (const file of Object.values(files)) registerDeployments(file as Parameters<typeof registerDeployments>[0]);
}

export const chain = { ...(LOCAL ? hardhat : bscTestnet), rpcUrls: { default: { http: RPC_URLS } } };
/** How often the page reads the chain again. Through the mixnet a read takes a second or more and they queue. */
export const EVERY = LOCAL ? 1500 : PRIVATE ? 30_000 : 6000;
/** One transport for every client of the page, so a read never answers from before a transaction the page has seen. */
const direct: Transport = LOCAL ? http(RPC_URL) : freshHttp(RPC_URLS);
/** While an action runs the regular reads rest (`holdRegularReads`), so what is asked then is the action's own. */
export const transport: Transport = !PRIVATE ? direct : (options) => {
  const inner = direct(options);
  return { ...inner, request: calm(inner.request as never, () => !focusManager.isFocused()) as typeof inner.request };
};
export const pc = createPublicClient({ chain, transport, pollingInterval: LOCAL ? 200 : PRIVATE ? 3000 : 1500 }) as PublicClient;

/** Venus's vU market and the U dollar on BSC testnet, for reads before a Float pool exists. */
export const VENUS_VU = "0x93969F17d4c1C7B22000eA26D5C2766E0f616D90";
export const TEST_U = "0x180Bc1a9843A65D4116e44886FD3558515a56A49";

const newest = (purpose: Purpose): Deployment | null =>
  allDeployments(CHAIN_ID).filter((d) => d.purpose === purpose).sort((a, b) => b.generation - a.generation)[0] ?? null;

/** `?pool=rescue-demo`, before the hash, opens the short-delay pool. Anything else is the main pool. */
export const onRescueDemo = () => new URLSearchParams(location.search).get("pool") === "rescue-demo";
/** The pool this page is about. Null when it is not deployed: the demo pool never silently turns into the main one. */
export const shownDeployment = (): Deployment | null => newest(onRescueDemo() ? "rescue-demo" : "main");
export const rescueDemo = (): Deployment | null => newest("rescue-demo");

/** Links that change the pool reload the page, so nothing of one pool is left on screen under the other. */
export const MAIN_POOL_URL = "./#/app";
export const RESCUE_DEMO_URL = "?pool=rescue-demo#/app";
/** "one hour" on the main pool, "two minutes" on the rescue demo pool: read from the deployment, not assumed. */
export function rescueWait(d: Deployment | null): string {
  const seconds = d?.rescueDelay ?? 3600;
  return seconds === 3600 ? "one hour" : seconds === 120 ? "two minutes" : `${Math.round(seconds / 60)} minutes`;
}

export const REPO = "https://github.com/LeonardoRyuta/float-pool";

/** `?capture=1` before or after the hash. */
export const captureMode = () =>
  new URLSearchParams(location.search).get("capture") === "1" ||
  new URLSearchParams(location.hash.split("?")[1] ?? "").get("capture") === "1";
