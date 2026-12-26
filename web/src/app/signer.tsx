// The four signers (C6): injected wallet, shared guest wallet, throwaway wallet made in this tab, and a test key the
// e2e harness and capture script put in sessionStorage. No screen ever asks anyone to type or paste a key.
import { useQuery } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createWalletClient, getAddress, http, type Address, type Hex, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { useAccount, useConnect, useDisconnect, useSwitchChain, useWalletClient } from "wagmi";
import { injected } from "wagmi/connectors";
import { CHAIN_ID, chain, RPC_URL } from "./env";

export type SignerKind = "injected" | "guest" | "throwaway" | "test";
export type Signer = { kind: SignerKind; address: Address; walletClient: WalletClient };
/** web/public/guest-wallets.json: written by `pnpm guests`; these keys are published on purpose. */
export type GuestWallet = { address: Address; privateKey: Hex; label?: string };

type SignerApi = {
  signer: Signer | null;
  guests: GuestWallet[];
  connectInjected(): Promise<void>;
  useGuest(): void;
  createThrowaway(): void;
  disconnect(): void;
  error: string | null;
};

const Context = createContext<SignerApi | null>(null);
export const useSigner = () => useContext(Context)!;

const STORE = { test: "float.testKey", throwaway: "float.throwaway", guest: "float.guest" } as const;

function fromKey(kind: SignerKind, key: string | null): Signer | null {
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return null;
  const account = privateKeyToAccount(key as Hex);
  return { kind, address: account.address, walletClient: createWalletClient({ account, chain, transport: http(RPC_URL) }) };
}
const stored = () =>
  fromKey("test", sessionStorage.getItem(STORE.test)) ??
  fromKey("throwaway", sessionStorage.getItem(STORE.throwaway)) ??
  fromKey("guest", sessionStorage.getItem(STORE.guest));

export function useGuestWallets() {
  return useQuery({
    queryKey: ["guest-wallets"],
    staleTime: Infinity,
    queryFn: async (): Promise<GuestWallet[]> => {
      const res = await fetch(`${import.meta.env.BASE_URL}guest-wallets.json`);
      if (!res.ok || !res.headers.get("content-type")?.includes("json")) return [];
      return (await res.json()) as GuestWallet[];
    },
  }).data;
}

export function SignerProvider({ children }: { children: ReactNode }) {
  const [own, setOwn] = useState<Signer | null>(stored);
  const [error, setError] = useState<string | null>(null);
  const guests = useGuestWallets();
  const account = useAccount();
  const { data: injectedClient } = useWalletClient();
  const { connectAsync } = useConnect();
  const { disconnect: wagmiDisconnect } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();

  useEffect(() => {
    if (account.isConnected && account.chainId !== CHAIN_ID)
      switchChainAsync({ chainId: CHAIN_ID }).catch(() => setError(`Switch your wallet to chain ${CHAIN_ID}.`));
  }, [account.isConnected, account.chainId, switchChainAsync]);

  const signer = useMemo<Signer | null>(() => {
    if (own) return own;
    if (!injectedClient || account.chainId !== CHAIN_ID) return null;
    return { kind: "injected", address: getAddress(injectedClient.account.address), walletClient: injectedClient as WalletClient };
  }, [own, injectedClient, account.chainId]);

  const clear = useCallback(() => {
    for (const key of Object.values(STORE)) sessionStorage.removeItem(key);
    setOwn(null);
    setError(null);
  }, []);

  const api: SignerApi = {
    signer,
    guests: guests ?? [],
    error,
    async connectInjected() {
      clear();
      try {
        await connectAsync({ connector: injected(), chainId: CHAIN_ID });
      } catch (e) {
        setError(e instanceof Error ? e.message.split("\n")[0]! : String(e));
      }
    },
    useGuest() {
      if (!guests?.length) return;
      clear();
      const pick = guests[Math.floor(Math.random() * guests.length)]!;
      sessionStorage.setItem(STORE.guest, pick.privateKey);
      setOwn(fromKey("guest", pick.privateKey));
    },
    createThrowaway() {
      const key = sessionStorage.getItem(STORE.throwaway) ?? generatePrivateKey();
      clear();
      sessionStorage.setItem(STORE.throwaway, key);
      setOwn(fromKey("throwaway", key));
    },
    disconnect() {
      clear();
      wagmiDisconnect();
    },
  };
  return <Context.Provider value={api}>{children}</Context.Provider>;
}
