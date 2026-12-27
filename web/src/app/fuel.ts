// Is there test BNB left for a visit? Read from the chain: what the keeper, the house wallets and the guests hold.
import { useQuery } from "@tanstack/react-query";
import type { Address } from "viem";
import fixedWallets from "../../../evidence/wallets.json";
import { LOCAL, pc } from "./env";
import type { GuestWallet } from "./signer";

/** Gas units one round costs, as keeper/fuel.ts counts it, plus a quarter: below this the keeper stops. */
const ROUND = { keeper: 5_030_000n, house1: 2_860_000n, house2: 2_860_000n } as const;
/** What a guest needs to join a round and still pay someone. */
const VISIT = 2_350_000n;

export type Fuel = { keeperOut: boolean; houseOut: boolean; guests: Record<Address, boolean> };

export function useFuel(guests: GuestWallet[] | undefined): Fuel | undefined {
  return useQuery({
    queryKey: ["fuel", guests?.map((g) => g.address)],
    enabled: !LOCAL && !!guests, // the mock chain's coins are free
    refetchInterval: 30_000,
    queryFn: async (): Promise<Fuel> => {
      const price = await pc.getGasPrice();
      const has = async (address: string, units: bigint) => (await pc.getBalance({ address: address as Address })) >= units * price;
      const ours = (name: keyof typeof ROUND) => has(fixedWallets.find((w) => w.name === name)!.address, ROUND[name]);
      const [keeper, house1, house2, ...filled] = await Promise.all([ours("keeper"), ours("house1"), ours("house2"), ...guests!.map((g) => has(g.address, VISIT))]);
      return { keeperOut: !keeper, houseOut: !house1 || !house2, guests: Object.fromEntries(guests!.map((g, i) => [g.address, filled[i]!])) };
    },
  }).data;
}
