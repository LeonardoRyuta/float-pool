// Leave alone, in public: no round and no other member. The pool share is unwrapped to Venus's own deposit token, and
// that is redeemed at Venus. Three transactions; the amount is public. Unwrapping still needs Zama's network to decrypt.
import { erc20Abi, parseEventLogs, zeroAddress, type Abi } from "viem";
import { abis } from "./abis.js";
import type { ActionContext, Sent } from "./actions.js";
import { RAW_PER_DOLLAR_UNIT } from "./format.js";
import { isZeroHandle } from "./reads.js";
import type { Address, Hash } from "./types.js";

export function publicExit({ pc, wc, zama, d }: ActionContext): {
  request(shareUnits: bigint | "all"): Promise<{ sent: Sent; requestId: Hash }>;
  /** `shareUnits`: what was made public, as Zama's network decrypted it. */
  finalize(requestId: Hash): Promise<Sent & { shareUnits: bigint }>;
  /** `dollarUnits`: what Venus paid out to this wallet, from the receipt. */
  redeem(): Promise<Sent & { dollarUnits: bigint }>;
} {
  const account = wc.account;
  if (!account) throw new Error("the wallet client has no account");
  const me = account.address;
  const share = <T>(functionName: string, args: readonly unknown[]) =>
    pc.readContract({ address: d.shares, abi: abis.wrapper as Abi, functionName, args }) as Promise<T>;
  const vTokens = () => pc.readContract({ address: d.vToken, abi: abis.vToken, functionName: "balanceOf", args: [me] }) as Promise<bigint>;

  async function send(address: Address, abi: Abi, functionName: string, args: readonly unknown[], check?: (result: unknown) => void): Promise<Sent> {
    const started = Date.now();
    const call = { address, abi, functionName, args, account };
    check?.((await pc.simulateContract(call as never)).result);
    const gas = ((await pc.estimateContractGas(call as never)) * 5n) / 4n; // spare for Venus's interest accrual
    const hash = await wc.writeContract({ ...call, chain: wc.chain, gas } as never);
    const receipt = await pc.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`transaction ${hash} reverted`);
    return { hash, blockNumber: receipt.blockNumber, gasUsed: receipt.gasUsed, ms: Date.now() - started };
  }
  const toShares = (functionName: string, args: readonly unknown[]) => send(d.shares, abis.wrapper as Abi, functionName, args);

  return {
    async request(shareUnits) {
      const balance = await share<Hash>("confidentialBalanceOf", [me]);
      if (isZeroHandle(balance)) throw new Error("there is no pool balance to leave with");
      let amount: readonly unknown[] = [balance];
      if (shareUnits !== "all") {
        if (shareUnits <= 0n || shareUnits > (await zama.userDecrypt(balance, d.shares))) throw new Error("cannot leave with more than the pool balance");
        const { handle, proof } = await zama.encrypt64(shareUnits, d.shares, me);
        amount = [handle, proof];
      }
      const sent = await toShares("unwrap", [me, me, ...amount]);
      const receipt = await pc.getTransactionReceipt({ hash: sent.hash });
      const event = parseEventLogs({ abi: abis.wrapper, eventName: "UnwrapRequested", logs: receipt.logs })[0];
      if (!event) throw new Error(`${sent.hash} has no UnwrapRequested event`);
      return { sent, requestId: event.args.unwrapRequestId };
    },

    async finalize(requestId) {
      if ((await share<Address>("unwrapRequester", [requestId])) === zeroAddress) throw new Error("this public exit is unknown or already finished");
      const handle = await share<Hash>("unwrapAmount", [requestId]);
      const { values, proof } = await zama.publicDecrypt([handle]);
      return { ...(await toShares("finalizeUnwrap", [requestId, values[0]!, proof])), shareUnits: values[0]! };
    },

    async redeem() {
      const held = await vTokens();
      if (held === 0n) throw new Error("this wallet holds no Venus deposit tokens");
      // Venus reports some refusals as a returned code, in a transaction that succeeds.
      const sent = await send(d.vToken, abis.vToken as Abi, "redeem", [held], (code) => {
        if (code !== 0n) throw new Error(`Venus refused the redeem with code ${code}`);
      });
      // The receipt decides. A balance read here could come from a node that has not seen the block yet.
      const { logs } = await pc.getTransactionReceipt({ hash: sent.hash });
      const transfers = parseEventLogs({ abi: erc20Abi, eventName: "Transfer", logs });
      const taken = transfers.some(
        (e) => e.address.toLowerCase() === d.vToken.toLowerCase() && e.args.from.toLowerCase() === me.toLowerCase() && e.args.value === held,
      );
      if (!taken) throw new Error(`Venus refused the redeem in ${sent.hash}`);
      const paid = transfers.filter((e) => e.address.toLowerCase() === d.underlying.toLowerCase() && e.args.to.toLowerCase() === me.toLowerCase());
      return { ...sent, dollarUnits: paid.reduce((sum, e) => sum + e.args.value, 0n) / RAW_PER_DOLLAR_UNIT };
    },
  };
}
