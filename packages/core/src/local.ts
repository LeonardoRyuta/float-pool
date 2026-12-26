// Zama's cleartext mock on a local chain (31337). Nothing here is confidential.
import { ZamaSDK } from "@zama-fhe/sdk";
import { hardhat as zamaHardhat } from "@zama-fhe/sdk/chains";
import { cleartext } from "@zama-fhe/sdk/cleartext";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, http, type PublicClient, type WalletClient } from "viem";
import { hardhat } from "viem/chains";
import { LOCAL_RPC } from "./chains.js";
import type { Address } from "./types.js";
import { zamaClient, type ZamaClient } from "./zama.js";

// The mock stack of `pnpm local` (@fhevm/host-contracts-cleartext 0.14.1) signs under another gateway domain than the
// SDK's `hardhat` preset.
const LOCAL_GATEWAY = {
  gatewayChainId: 100733346448153,
  verifyingContractAddressDecryption: "0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721",
  verifyingContractAddressInputVerification: "0x6189F6c0c3E40B4a3c72ec86262295D78d845297",
} as const;

export async function createLocalZama(wc: WalletClient, opts: { rpcUrl?: string } = {}): Promise<ZamaClient> {
  const rpc = opts.rpcUrl || LOCAL_RPC;
  const pc = createPublicClient({ chain: hardhat, transport: http(rpc) }) as PublicClient;
  const sdk = new ZamaSDK(
    createConfig({ chains: [{ ...zamaHardhat, ...LOCAL_GATEWAY, network: rpc }], publicClient: pc, walletClient: wc, relayers: { [hardhat.id]: cleartext() } }),
  );
  return zamaClient(sdk, pc, wc, zamaHardhat.aclContractAddress as Address);
}
