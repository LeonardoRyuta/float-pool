// Live proof that a round's totals stay sealed, and who may open one amount, read from Zama's access control list. View names are those of the ACL
// interface in @fhevm/solidity 0.14.9 (lib/Impl.sol): isAllowedForDecryption (public) and persistAllowed (per address).
import { bscTestnet, hardhat } from "@zama-fhe/sdk/chains";
import { parseAbi, type PublicClient } from "viem";
import { abis } from "./abis.js";
import { isZeroHandle } from "./reads.js";
import type { Address, Deployment, Hash } from "./types.js";

const aclAbi = parseAbi([
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
  // Whether `delegate` may open this amount at `contractAddress` for `delegator`, now: both of the latter are on the list for it.
  "function isHandleDelegatedForUserDecryption(address delegator, address delegate, address contractAddress, bytes32 handle) view returns (bool)",
  // Of Multicall3; viem's own copy of its interface does not have these two.
  "function getBlockNumber() view returns (uint256)",
  "function getCurrentBlockTimestamp() view returns (uint256)",
]);

export async function aclAddress(pc: PublicClient): Promise<Address> {
  const chainId = pc.chain?.id ?? (await pc.getChainId());
  const zama = [bscTestnet, hardhat].find((c) => c.id === chainId);
  if (!zama) throw new Error(`no Zama access control list known on chain ${chainId}`);
  return zama.aclContractAddress as Address;
}

export type AccessList = {
  /** The contract that was asked. */
  acl: Address;
  publiclyDecryptable: boolean;
  /** One answer for each address asked about, in the same order. */
  allowed: boolean[];
  /** For each address asked about: which of `sides.parties` lets it read this amount for them. Only when `sides` was given. */
  letIn?: Address[][];
  /** The block all answers are from, and its time in seconds. */
  block: number;
  at: number;
};

/** The node answered from a block before the payment, when nobody could be on the list yet. */
export class NodeBehind extends Error {
  constructor(readonly block: number, readonly since: number) {
    super(`the node answered from block ${block}, before block ${since}`);
    this.name = "NodeBehind";
  }
}

/**
 * Who is on the access list of one encrypted amount. All answers are from one block, and one that is missing fails the whole
 * reading, so that silence is never taken for "no". So does a node that has not reached `since`, the block that made the amount. With Multicall3 on the chain it is a single request.
 * `sides`: the parties of a payment and the contract that holds the amount. Each of them can let other wallets read (reader.ts),
 * and those are not on the list of the amount itself.
 */
export async function readAccessList(pc: PublicClient, handle: Hash, who: Address[], since = 0, sides?: { parties: Address[]; contract: Address }): Promise<AccessList> {
  const acl = await aclAddress(pc);
  const asks = [
    { address: acl, abi: aclAbi, functionName: "isAllowedForDecryption", args: [handle] } as const,
    ...who.map((a) => ({ address: acl, abi: aclAbi, functionName: "persistAllowed", args: [handle, a] }) as const),
    ...(sides ? who.flatMap((a) => sides.parties.map((p) => ({ address: acl, abi: aclAbi, functionName: "isHandleDelegatedForUserDecryption", args: [p, a, sides.contract, handle] }) as const)) : []),
  ];
  const sorted = (answers: boolean[]) => ({
    allowed: answers.slice(0, who.length),
    ...(sides && { letIn: who.map((_, i) => sides.parties.filter((_, j) => answers[who.length + i * sides.parties.length + j])) }),
  });
  const together = pc.chain?.contracts?.multicall3 as { address: Address } | undefined;
  if (together) {
    const clock = { address: together.address, abi: aclAbi } as const;
    const answers = (await pc.multicall({
      contracts: [...["getBlockNumber", "getCurrentBlockTimestamp"].map((functionName) => ({ ...clock, functionName })), ...asks],
      allowFailure: false,
      batchSize: 0, // never split, so that it stays one block
    })) as unknown[];
    const [block, at, publiclyDecryptable, ...rest] = answers as [bigint, bigint, boolean, ...boolean[]];
    if (block < BigInt(since)) throw new NodeBehind(Number(block), since);
    return { acl, publiclyDecryptable, ...sorted(rest), block: Number(block), at: Number(at) };
  }
  const { number: blockNumber, timestamp } = await pc.getBlock();
  if (blockNumber < BigInt(since)) throw new NodeBehind(Number(blockNumber), since);
  const [publiclyDecryptable, ...rest] = await Promise.all(asks.map((a) => pc.readContract({ ...a, blockNumber } as never) as Promise<boolean>));
  return { acl, publiclyDecryptable: publiclyDecryptable!, ...sorted(rest), block: Number(blockNumber), at: Number(timestamp) };
}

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
  const acl = await aclAddress(pc);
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
