import { bscTestnet, hardhat } from "viem/chains";
import type { ChainId } from "./types.js";

export const DEFAULT_RPC_97 = "https://bsc-testnet-dataseed.bnbchain.org";
/** Asked in this order when the one before fails. The last one is another operator's. All send open CORS headers. */
export const WEB_RPCS_97 = [DEFAULT_RPC_97, "https://data-seed-prebsc-2-s1.bnbchain.org:8545", "https://bsc-testnet.drpc.org"];
export const LOCAL_RPC = "http://127.0.0.1:8545";
export const viemChain = (chainId: ChainId) => (chainId === 31337 ? hardhat : bscTestnet);
