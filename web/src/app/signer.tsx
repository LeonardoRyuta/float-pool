// The four signers (C6): injected wallet, shared guest wallet, throwaway wallet made in this tab, and a test key the
// e2e harness and capture script put in sessionStorage. No screen ever asks anyone to type or paste a key.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createWalletClient, getAddress, type Address, type Hex, type WalletClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { useAccount, useConnect, useDisconnect, useSwitchChain, useWalletClient } from "wagmi";
import { CHAIN_ID, CHAIN_NAME, chain, transport } from "./env";
import { useFuel, type Fuel } from "./fuel";
import { PRIVATE } from "./route";

export type SignerKind = "injected" | "guest" | "throwaway" | "test";
/** `paid`: came through "See it as the person you paid", so the page leads with what arrived. */
export type Signer = { kind: SignerKind; address: Address; walletClient: WalletClient; paid?: boolean };
/** web/public/guest-wallets.json: written by `pnpm guests`; these keys are published on purpose. */
export type GuestWallet = { address: Address; privateKey: Hex; label?: string };

type SignerApi = {
  signer: Signer | null;
  guests: GuestWallet[];
  /** Who has test BNB left. Undefined until it is read, and on the mock chain. */
  fuel: Fuel | undefined;
  connectInjected(): Promise<void>;
  useGuest(): void;
  createThrowaway(): void;
  /** The throwaway wallet made earlier in this tab, while another way in is used. */
  hasThrowaway: boolean;
  /** This page in another tab, signed in as one of the shared guest wallets. */
  guestTab(address: Address): string | undefined;
  disconnect(): void;
  /** A browser wallet that is connected, on another network: it is not the signer, and nothing can be sent with it. `refused`: why the last press on the button to switch did not help. */
  elsewhere?: { address: Address; chainId: number; refused?: string };
  /** Asks that wallet to come to our network. It may refuse, or say yes and stay. */
  switchNetwork(): void;
  error: string | null;
};

const Context = createContext<SignerApi | null>(null);
export const useSigner = () => useContext(Context)!;

const STORE = { test: "float.testKey", throwaway: "float.throwaway", guest: "float.guest" } as const;
/** The key of a throwaway wallet that is not in use right now. It may hold money, so only closing the tab ends it. */
const KEPT = "float.throwaway.kept";
/** Set while this tab shows a guest wallet as the person who was just paid. */
const PAID = "float.paid";

function forgetSigner() {
  const throwaway = sessionStorage.getItem(STORE.throwaway);
  if (throwaway) sessionStorage.setItem(KEPT, throwaway);
  for (const key of [...Object.values(STORE), PAID]) sessionStorage.removeItem(key);
}

function fromKey(kind: SignerKind, key: string | null): Signer | null {
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return null;
  const account = privateKeyToAccount(key as Hex);
  const paid = kind === "guest" && !!sessionStorage.getItem(PAID);
  return { kind, address: account.address, walletClient: createWalletClient({ account, chain, transport }), paid };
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

/** The button that asks for our network. */
export const SWITCH = `Switch to ${CHAIN_NAME}`;
/** What to do about a wallet on another network. */
export const onAnotherNetwork = (chainId: number) =>
  `Your wallet is on another network (chain ${chainId}). Approve the switch to ${CHAIN_NAME} (chain ${CHAIN_ID}) in your wallet, change it there yourself, or press ${SWITCH} to be asked again.`;

/** Why connecting did not work, in words a visitor can act on. */
function sayWhy(e: unknown, button = "Connect my wallet"): string {
  const { name, code, message } = e as { name?: string; code?: number; message?: string };
  if (name === "ProviderNotFoundError") return "No wallet found in this browser. Install one, such as MetaMask, or choose one of the other two ways in.";
  if (name === "UserRejectedRequestError" || code === 4001) return `You declined in your wallet. Press ${button} to be asked again.`;
  if (code === -32002) return "Your wallet already has a request open. Answer it there.";
  return (message ?? String(e)).split("\n")[0]!;
}

export function SignerProvider({ children }: { children: ReactNode }) {
  const [own, setOwn] = useState<Signer | null>(stored);
  const [error, setError] = useState<string | null>(null);
  const queries = useQueryClient();
  const guests = useGuestWallets();
  const fuel = useFuel(guests);
  const account = useAccount();
  const { data: injectedClient } = useWalletClient();
  const { connectAsync, connectors } = useConnect();
  const { disconnect: wagmiDisconnect } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();

  const elsewhere = account.isConnected && account.chainId !== CHAIN_ID;
  const [refused, setRefused] = useState<string>();
  const press = useRef(0); // which press on the button an answer belongs to: one that comes after a disconnect says nothing about the next connection
  // Refused, or accepted without effect: the frame goes on saying where the wallet is until it is really here.
  const askToSwitch = useCallback(async () => {
    const mine = ++press.current;
    setRefused(undefined);
    await switchChainAsync({ chainId: CHAIN_ID }).catch((e) => void (press.current === mine && setRefused(sayWhy(e, SWITCH))));
  }, [switchChainAsync]);
  useEffect(() => {
    // Asked without a press: the sentence says what to do, and a refusal is no news.
    if (elsewhere && !own) void switchChainAsync({ chainId: CHAIN_ID }).catch(() => {});
  }, [elsewhere, own, account.chainId, switchChainAsync]);

  // `?guest=0x...` before the hash: the other side of a payment between two guests. Only a published guest key is taken.
  useEffect(() => {
    const wanted = new URLSearchParams(location.search).get("guest")?.toLowerCase();
    const guest = wanted && guests?.find((g) => g.address.toLowerCase() === wanted);
    if (!guest) return;
    forgetSigner();
    sessionStorage.setItem(STORE.guest, guest.privateKey);
    if (new URLSearchParams(location.search).has("paid")) sessionStorage.setItem(PAID, "1");
    // Used once: a reload after choosing another wallet must not come back to this one.
    const url = new URL(location.href);
    url.searchParams.delete("guest");
    url.searchParams.delete("paid");
    history.replaceState(history.state, "", url);
    setOwn(fromKey("guest", guest.privateKey));
  }, [guests]);

  const signer = useMemo<Signer | null>(() => {
    if (own) return own;
    if (!injectedClient || account.chainId !== CHAIN_ID) return null;
    return { kind: "injected", address: getAddress(injectedClient.account.address), walletClient: injectedClient as WalletClient };
  }, [own, injectedClient, account.chainId]);

  const clear = useCallback(() => {
    forgetSigner();
    // What waited for a block belongs to the wallet that sent it (pay.tsx, add.tsx).
    for (const key of Object.keys(sessionStorage)) if (/^float\.(paying|adding)\./.test(key)) sessionStorage.removeItem(key);
    dispatchEvent(new Event("float:forgot")); // and what the pages hold of it in memory
    queries.removeQueries({ predicate: (q) => ["figures", "received"].includes(q.queryKey[0] as string) }); // the amounts it has opened
    setOwn(null);
    setError(null);
    press.current++;
    setRefused(undefined);
  }, [queries]);

  const api: SignerApi = {
    signer,
    guests: guests ?? [],
    fuel,
    error,
    elsewhere: elsewhere && !own && account.address && account.chainId !== undefined ? { address: getAddress(account.address), chainId: account.chainId, refused } : undefined,
    switchNetwork: () => void askToSwitch(),
    async connectInjected() {
      clear();
      if (account.isConnected) return elsewhere ? askToSwitch() : undefined;
      try {
        await connectAsync({ connector: connectors[0]! }); // the effect above asks for our chain
      } catch (e) {
        setError(sayWhy(e));
      }
    },
    useGuest() {
      if (!guests?.length) return;
      clear();
      const filled = guests.filter((g) => fuel?.guests[g.address] !== false);
      const from = filled.length ? filled : guests;
      const pick = from[Math.floor(Math.random() * from.length)]!;
      sessionStorage.setItem(STORE.guest, pick.privateKey);
      setOwn(fromKey("guest", pick.privateKey));
    },
    createThrowaway() {
      const key = sessionStorage.getItem(STORE.throwaway) ?? sessionStorage.getItem(KEPT) ?? generatePrivateKey();
      clear();
      sessionStorage.setItem(STORE.throwaway, key);
      setOwn(fromKey("throwaway", key));
    },
    hasThrowaway: !!sessionStorage.getItem(KEPT),
    guestTab: (address) =>
      guests?.some((g) => g.address.toLowerCase() === address.toLowerCase()) ? `?guest=${address}&paid=1${PRIVATE ? "&route=nym" : ""}#/app` : undefined,
    disconnect() {
      clear();
      wagmiDisconnect();
    },
  };
  return <Context.Provider value={api}>{children}</Context.Provider>;
}
