// The signer's own decrypted figures. Nothing is decrypted until they ask once; after that the figures follow the
// encrypted balances, because a new balance has a new handle.
import { abis, type Address, type CastInfo, type Deployment, type Hash, type PublicRound, type RoundView } from "@float/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { EVERY, shownDeployment, pc } from "../../app/env";
import { memberQuery } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { useSigner } from "../../app/signer";
import { openSession } from "./session";

export { EVERY };
export const isZero = (h: Hash | undefined) => !h || /^0x0*$/.test(h);

const asked = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
addEventListener("float:forgot", () => {
  asked.clear(); // Disconnect; the figures themselves go in app/signer.tsx
  listeners.forEach((f) => f());
});
export function askForFigures(who: Address) {
  asked.add(who);
  listeners.forEach((f) => f());
}

/** The encrypted balances' handles and how many payments arrived. All public. */
export function useHandles(d: Deployment | null, who: Address | undefined) {
  return useQuery({
    queryKey: ["handles", d?.pool, who],
    enabled: !!d && !!who,
    refetchInterval: EVERY,
    queryFn: async () => {
      const handle = (address: Address) => pc.readContract({ address, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [who!] });
      const [share, dollar, received] = await Promise.all([
        handle(d!.shares),
        handle(d!.dollars),
        pc.readContract({ address: d!.shares, abi: abis.wrapper, functionName: "receivedCount", args: [who!] }),
      ]);
      return { share, dollar, received: Number(received) };
    },
  }).data;
}

/** An answer for this wallet may stand in while a newer one is decrypted; another wallet's never. */
const sameWallet = (who?: Address) => (previous: any, query: any) => (query?.queryKey[2] === who ? previous : undefined);
/** The session itself keeps asking while the key network is not ready, so a failure here is one that asking again will not cure. */
const patient = { staleTime: Infinity, retry: false };

export function useFigures() {
  const { signer } = useSigner();
  const d = shownDeployment();
  const me = signer?.address;
  const wanted = useSyncExternalStore(subscribe, () => !!me && asked.has(me));
  const handles = useHandles(d, me);
  const figures = useQuery<{ shareUnits: bigint; privateDollarUnits: bigint }>({
    queryKey: ["figures", d?.pool, me, handles?.share, handles?.dollar],
    enabled: wanted && !!handles && !!d,
    ...patient,
    placeholderData: sameWallet(me),
    queryFn: async () => {
      const { zama } = await openSession(signer!, d!);
      const share = zama.userDecrypt(handles!.share, d!.shares);
      // One after the other: each may ask an injected wallet for a signature. Private network mode has none, and waits longer.
      if (!PRIVATE) await share;
      const [shareUnits, privateDollarUnits] = await Promise.all([share, zama.userDecrypt(handles!.dollar, d!.dollars)]);
      return { shareUnits, privateDollarUnits };
    },
  });
  const received = useQuery({
    queryKey: ["received", d?.pool, me, handles?.received],
    // A connected wallet signs once, for the figures; the others sign by themselves, so what arrived need not wait for them.
    enabled: wanted && !!handles?.received && (!!figures.data || signer?.kind !== "injected"),
    ...patient,
    placeholderData: sameWallet(me),
    queryFn: async () => (await openSession(signer!, d!)).a.lastReceived(),
  });
  return {
    wanted,
    handles,
    figures: wanted ? figures.data : undefined,
    /** True while the shown figure is older than the encrypted balance. */
    updating: figures.isPlaceholderData || figures.isFetching,
    /** Every figure the reveal check compares with is decrypted and current. */
    complete: !!figures.data && !figures.isPlaceholderData && !figures.isFetching && (!handles?.received || received.isError || (received.isSuccess && !received.isPlaceholderData)),
    failed: figures.isError,
    error: figures.error,
    retry: () => void figures.refetch(),
    received: wanted ? received.data : undefined,
    /** Payments have arrived and the newest is being opened. */
    readingReceived: wanted && !!handles?.received && !received.data && received.isPending && !figures.isError,
  };
}

/** Rounds with who joined or left, for `inferences`. A round is included once every member's part is known. */
export function useRoundKinds(d: Deployment | null, rounds: RoundView[]): PublicRound[] {
  const pairs = rounds.flatMap((r) => r.members.map((member) => ({ round: r.id, member })));
  const parts = useQueries({
    queries: pairs.map(({ round, member }) => memberQuery(d, round, member)),
  });
  return rounds.flatMap((r) => {
    const kinds: PublicRound["kinds"] = {};
    pairs.forEach((p, i) => {
      const part = parts[i]?.data;
      if (p.round === r.id && part) kinds[p.member] = { joined: part.joined, left: part.left };
    });
    return Object.keys(kinds).length === r.members.length ? [{ ...r, kinds }] : [];
  });
}

/** Seen from the public list of who joined and who left: the side nobody is on. Then the net is the other side's total. */
export function emptySide(round: PublicRound | undefined): "join" | "exit" | null {
  const kinds = Object.values(round?.kinds ?? {});
  if (!kinds.length) return null;
  return !kinds.some((k) => k.left) ? "exit" : !kinds.some((k) => k.joined) ? "join" : null;
}

export const houseOf = (cast: CastInfo) =>
  (Object.entries(cast.labels) as [Address, { label: string }][]).filter(([, i]) => i.label.toLowerCase().startsWith("house")).map(([a]) => a);
