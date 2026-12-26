// Browser Zama client (chain 97).
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { createPublicClient, http, type PublicClient, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { DEFAULT_RPC_97 } from "./chains.js";
import { LOGS_RPC_97 } from "./find.js";
import { freshHttp } from "./fresh.js";
import type { Address } from "./types.js";
import { zamaClient, type ZamaClient } from "./zama.js";

export async function createWebZama(wc: WalletClient, opts: { rpcUrl?: string } = {}): Promise<ZamaClient> {
  const rpc = opts.rpcUrl || DEFAULT_RPC_97;
  const pc = createPublicClient({ chain: bscTestnet, transport: freshHttp(rpc) }) as PublicClient;
  const logs = createPublicClient({ chain: bscTestnet, transport: http(LOGS_RPC_97) }) as PublicClient;
  const sdk = new ZamaSDK(
    createConfig({ chains: [{ ...zamaBscTestnet, network: rpc }], publicClient: pc, walletClient: wc, relayers: { [bscTestnet.id]: web() } }),
  );
  return zamaClient(sdk, pc, wc, zamaBscTestnet.aclContractAddress as Address, logs);
}
