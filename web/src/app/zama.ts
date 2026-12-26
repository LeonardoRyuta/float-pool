// The Zama client and the core actions for the current signer. Loaded on first use: the SDK is large.
import { actions, type ZamaClient } from "@float/core";
import { useCallback } from "react";
import type { WalletClient } from "viem";
import { LOCAL, shownDeployment, pc, RPC_URL } from "./env";
import { useSigner } from "./signer";

const clients = new WeakMap<WalletClient, Promise<ZamaClient>>();

/**
 * Local chain only. A decryption permit starts "now", and the mock verifier compares that with the latest block's time,
 * so on an idle chain every user decryption is "in the future". One empty block fixes it.
 */
const mineBeforeDecrypt = (zama: ZamaClient): ZamaClient => ({
  ...zama,
  async userDecrypt(handle, contract) {
    await pc.request({ method: "evm_mine", params: [] } as never);
    return zama.userDecrypt(handle, contract);
  },
});

export function zamaFor(wc: WalletClient): Promise<ZamaClient> {
  let client = clients.get(wc);
  if (!client) {
    client = LOCAL
      ? import("@float/core/local").then((m) => m.createLocalZama(wc, { rpcUrl: RPC_URL })).then(mineBeforeDecrypt)
      : import("@float/core/web").then((m) => m.createWebZama(wc, { rpcUrl: RPC_URL }));
    client.catch(() => clients.delete(wc));
    clients.set(wc, client);
  }
  return client;
}

/** `await getActions()` gives the core action set, or null without a signer or a pool. */
export function useFloatActions() {
  const { signer } = useSigner();
  return useCallback(async () => {
    const d = shownDeployment();
    if (!signer || !d) return null;
    return actions({ pc, wc: signer.walletClient, zama: await zamaFor(signer.walletClient), d });
  }, [signer]);
}
