import { bscTestnet, hardhat } from "viem/chains";
import type { ChainId } from "./types.js";

export const DEFAULT_RPC_97 = "https://bsc-testnet-dataseed.bnbchain.org";
export const LOCAL_RPC = "http://127.0.0.1:8545";
export const viemChain = (chainId: ChainId) => (chainId === 31337 ? hardhat : bscTestnet);
