// Browser Zama client (chain 97).
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { createConfig } from "@zama-fhe/sdk/viem";
import { web } from "@zama-fhe/sdk/web";
import { createPublicClient, type PublicClient, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { WEB_RPCS_97 } from "./chains.js";
import { LOGS_RPC_97 } from "./find.js";
import { freshHttp, plainHttp } from "./fresh.js";
import type { Address } from "./types.js";
import { overOurHosts, zamaClient, type ZamaClient } from "./zama.js";

/** `encryptWorker`: what starts Zama's encrypt worker, when its requests must not leave by themselves. */
export async function createWebZama(wc: WalletClient, opts: { rpcUrls?: readonly string[]; encryptWorker?: () => Worker } = {}): Promise<ZamaClient> {
  const rpcs = opts.rpcUrls ?? WEB_RPCS_97;
  const pc = createPublicClient({ chain: bscTestnet, transport: freshHttp(rpcs) }) as PublicClient;
  const logs = createPublicClient({ chain: bscTestnet, transport: plainHttp(LOGS_RPC_97) }) as PublicClient;
  const sdk = new ZamaSDK(
    createConfig({ chains: [{ ...zamaBscTestnet, network: overOurHosts(pc) }], publicClient: pc, walletClient: wc, relayers: { [bscTestnet.id]: web(opts.encryptWorker && { offloadWorker: opts.encryptWorker }) } }),
  );
  return zamaClient(sdk, pc, wc, zamaBscTestnet.aclContractAddress as Address, logs);
}
