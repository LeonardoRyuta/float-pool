// Live proof that a round's totals stay sealed, read from Zama's access control list. View names are those of the ACL
// interface in @fhevm/solidity 0.14.9 (lib/Impl.sol): isAllowedForDecryption (public) and persistAllowed (per address).
import { bscTestnet, hardhat } from "@zama-fhe/sdk/chains";
import { parseAbi, type PublicClient } from "viem";
import { abis } from "./abis.js";
import { isZeroHandle } from "./reads.js";
import type { Address, Deployment, Hash } from "./types.js";

const aclAbi = parseAbi([
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
]);

export type TotalSeal = {
  publiclyDecryptable: boolean;
  allowedToPool: boolean;
  allowedToOthers: Address[];
  /** Nobody joined (or nobody left), so there is no ciphertext to protect. */
  empty?: true;
};

/** `others`: every address worth asking about, for example the round's members, the deployer and the keeper. */
export async function readSealProof(
  pc: PublicClient,
  d: Deployment,
  id: number,
  others: Address[],
): Promise<{ joinTotal: TotalSeal; exitTotal: TotalSeal; net: { publiclyDecryptable: boolean } }> {
  const chainId = pc.chain?.id ?? (await pc.getChainId());
  const zama = [bscTestnet, hardhat].find((c) => c.id === chainId);
  if (!zama) throw new Error(`no Zama access control list known on chain ${chainId}`);
  const acl = zama.aclContractAddress as Address;
  const isPublic = (h: Hash) => pc.readContract({ address: acl, abi: aclAbi, functionName: "isAllowedForDecryption", args: [h] });
  const allowed = (h: Hash, who: Address) => pc.readContract({ address: acl, abi: aclAbi, functionName: "persistAllowed", args: [h, who] });

  const [[joins, exits], round] = await Promise.all([
    pc.readContract({ address: d.pool, abi: abis.pool, functionName: "totalsOf", args: [BigInt(id)] }),
    pc.readContract({ address: d.pool, abi: abis.pool, functionName: "rounds", args: [BigInt(id)] }),
  ]);
  const ask = others.filter((a) => a.toLowerCase() !== d.pool.toLowerCase());
  const seal = async (h: Hash): Promise<TotalSeal> => {
    if (isZeroHandle(h)) return { publiclyDecryptable: false, allowedToPool: false, allowedToOthers: [], empty: true };
    const [publiclyDecryptable, allowedToPool, each] = await Promise.all([
      isPublic(h), allowed(h, d.pool), Promise.all(ask.map((a) => allowed(h, a))),
    ]);
    return { publiclyDecryptable, allowedToPool, allowedToOthers: ask.filter((_, i) => each[i]) };
  };
  const net = [round.netSupplyHandle, round.netRedeemHandle];
  const [joinTotal, exitTotal, netPublic] = await Promise.all([
    seal(joins), seal(exits), net.some(isZeroHandle) ? [false] : Promise.all(net.map(isPublic)),
  ]);
  return { joinTotal, exitTotal, net: { publiclyDecryptable: netPublic.every(Boolean) } };
}
