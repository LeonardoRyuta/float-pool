// The Zama client and the core actions for the current signer. Loaded on first use: the SDK is large.
import { actions, type ZamaClient } from "@float/core";
import { useCallback } from "react";
import type { WalletClient } from "viem";
import { LOCAL, shownDeployment, pc, RPC_URL, RPC_URLS } from "./env";
import { encryptWorker, PRIVATE } from "./route";
import { useSigner } from "./signer";

const clients = new WeakMap<WalletClient, Promise<ZamaClient>>();

/**
 * Local chain only, for the browser tests: the mock key network misbehaves the way the real one can. "slow:8" refuses every
 * value for eight seconds after it is first asked for; "clock" refuses as the relayer does when this computer's clock is fast.
 */
const seen = new Map<string, number>();
function misbehave(handle: string) {
  const [how, seconds] = (sessionStorage.getItem("float.mockKeys") ?? "").split(":");
  if (how === "clock") throw new Error("requestValidity: Timestamp must not be in the future");
  if (how !== "slow") return;
  if (!seen.has(handle)) seen.set(handle, Date.now());
  if (Date.now() - seen.get(handle)! < Number(seconds) * 1000) throw new Error("mock key network: this value is not ready yet");
}

/**
 * Local chain only. A decryption permit starts "now", and the mock verifier compares that with the latest block's time,
 * so on an idle chain every user decryption is "in the future". One empty block fixes it.
 */
const mineBeforeDecrypt = (zama: ZamaClient): ZamaClient => ({
  ...zama,
  async userDecrypt(handle, contract) {
    await pc.request({ method: "evm_mine", params: [] } as never);
    if (!/^0x0*$/.test(handle)) misbehave(handle);
    return zama.userDecrypt(handle, contract);
  },
  async decryptFor(owner, handle, contract) {
    await pc.request({ method: "evm_mine", params: [] } as never);
    if (!/^0x0*$/.test(handle)) misbehave(handle);
    return zama.decryptFor(owner, handle, contract);
  },
});

export function zamaFor(wc: WalletClient): Promise<ZamaClient> {
  let client = clients.get(wc);
  if (!client) {
    client = LOCAL
      ? import("@float/core/local").then((m) => m.createLocalZama(wc, { rpcUrl: RPC_URL })).then(mineBeforeDecrypt)
      : import("@float/core/web").then((m) => m.createWebZama(wc, { rpcUrls: RPC_URLS, encryptWorker: PRIVATE ? encryptWorker : undefined }));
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
