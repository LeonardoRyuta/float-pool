// A second reader, such as an accountant: Zama's access list lets a wallet name another one that may open its amounts at one
// contract until a date (ACL.delegateForUserDecryption). Here the contract is always the one that holds pool balances. The
// permission covers every amount there that the wallet itself may open, old and new: its balances, its payments, its exits from the
// moment they are sent, and what rounds pay it in shares (test/chain.test.ts, "what a permission covers"). No contract of ours takes part in it.
import { parseAbi, type PublicClient, type WalletClient } from "viem";
import { aclAddress } from "./acl.js";
import { abis } from "./abis.js";
import { sharesToDollars } from "./format.js";
import { exchangeRate, isZeroHandle } from "./reads.js";
import type { Sent } from "./actions.js";
import type { Address, Deployment } from "./types.js";
import type { ZamaClient } from "./zama.js";

const aclAbi = parseAbi([
  "function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) view returns (uint64)",
  "function delegateForUserDecryption(address delegate, address contractAddress, uint64 expirationDate)",
  "function revokeDelegationForUserDecryption(address delegate, address contractAddress)",
  "error AlreadyDelegatedOrRevokedInSameBlock(address delegator, address delegate, address contractAddress, uint256 blockNumber)",
  "error NotDelegatedYet(address delegator, address delegate, address contractAddress)",
  "error SenderCannotBeDelegate(address delegate)",
]);
/** Stands for every contract at once in a permission (WILDCARD_DELEGATION_ADDRESS in Zama's ACL.sol). We never give one. */
const EVERY_CONTRACT = "0xffffffffffffffffffffffffffffffffffffffff";

export type Permission = {
  /** When it ends, in chain seconds; 0 without one. An ended one keeps its date. */
  ends: number;
  active: boolean;
  /** A permission for every contract, made somewhere else, is active. `stopReading` does not end it. */
  everywhere: boolean;
};

/** Whether `reader` may open the pool balance and payments of `owner`. Anyone can ask this about any two wallets. */
export async function readPermission(pc: PublicClient, d: Deployment, owner: Address, reader: Address): Promise<Permission> {
  const address = await aclAddress(pc);
  const until = (contract: Address) =>
    pc.readContract({ address, abi: aclAbi, functionName: "getUserDecryptionDelegationExpirationDate", args: [owner, reader, contract] });
  const [here, all, { timestamp }] = await Promise.all([until(d.shares), until(EVERY_CONTRACT), pc.getBlock()]);
  return { ends: Number(here), active: here > timestamp, everywhere: all > timestamp };
}

type Sender = { pc: PublicClient; wc: WalletClient; d: Deployment; onSent?(): void };

/** Simulates first, so a refusal comes back before anything is sent. */
async function toAcl({ pc, wc, onSent }: Sender, functionName: "delegateForUserDecryption" | "revokeDelegationForUserDecryption", args: readonly unknown[]): Promise<Sent> {
  const started = Date.now();
  const call = { address: await aclAddress(pc), abi: aclAbi, functionName, args, account: wc.account! };
  for (let tries = 1; ; tries++)
    try {
      await pc.simulateContract(call as never);
      break;
    } catch (error) {
      // One change for each pair of wallets in a block: pressed again at once, it waits for the next one.
      if (tries > 5 || !String(error).includes("AlreadyDelegatedOrRevokedInSameBlock")) throw error;
      await new Promise((done) => setTimeout(done, 1_000));
    }
  const gas = ((await pc.estimateContractGas(call as never)) * 5n) / 4n;
  onSent?.();
  const hash = await wc.writeContract({ ...call, chain: wc.chain, gas } as never);
  const receipt = await pc.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`transaction ${hash} ${receipt.status}`);
  return { hash, blockNumber: receipt.blockNumber, gasUsed: receipt.gasUsed, ms: Date.now() - started };
}

/** One public transaction. Counted from the chain's clock, not this computer's. Asked again, it only changes the end. */
export async function letRead(s: Sender, reader: Address, days: number): Promise<Sent> {
  const { timestamp } = await s.pc.getBlock();
  return toAcl(s, "delegateForUserDecryption", [reader, s.d.shares, timestamp + BigInt(days * 86_400)]);
}

/** Ends the permission for this contract. What was read before stays read. */
export const stopReading = (s: Sender, reader: Address): Promise<Sent> => toAcl(s, "revokeDelegationForUserDecryption", [reader, s.d.shares]);

/** The pool balance of `owner`, opened by the reader's own wallet. Null when that wallet never had one. */
export async function readBalanceOf(pc: PublicClient, zama: ZamaClient, d: Deployment, owner: Address): Promise<{ shareUnits: bigint; dollarUnits: bigint } | null> {
  const handle = await pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [owner] });
  if (isZeroHandle(handle)) return null;
  const shareUnits = await zama.decryptFor(owner, handle, d.shares);
  return { shareUnits, dollarUnits: sharesToDollars(shareUnits, await exchangeRate(pc, d.vToken)) };
}
