// The Zama client and the core actions for the current signer. Loaded on first use: the SDK is large.
import { actions, type ZamaClient } from "@float/core";
import { useCallback } from "react";
import type { WalletClient } from "viem";
import { LOCAL, mainDeployment, pc, RPC_URL } from "./env";
import { useSigner } from "./signer";

const clients = new WeakMap<WalletClient, Promise<ZamaClient>>();

export function zamaFor(wc: WalletClient): Promise<ZamaClient> {
  let client = clients.get(wc);
  if (!client) {
    client = LOCAL
      ? import("@float/core/local").then((m) => m.createLocalZama(wc, { rpcUrl: RPC_URL }))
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
    const d = mainDeployment();
    if (!signer || !d) return null;
    return actions({ pc, wc: signer.walletClient, zama: await zamaFor(signer.walletClient), d });
  }, [signer]);
}
