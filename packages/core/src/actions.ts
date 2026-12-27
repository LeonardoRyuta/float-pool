// Every transaction a member or the keeper sends.
import {
  ContractFunctionRevertedError,
  BaseError,
  maxUint256,
  pad,
  parseEventLogs,
  zeroAddress,
  type Abi,
  type PublicClient,
  type WalletClient,
} from "viem";
import { abis } from "./abis.js";
import { findTx } from "./find.js";
import { dollarsToShares, formatDollars, sharesToDollars } from "./format.js";
import { exchangeRate, isZeroHandle, readRound, selectorsOf } from "./reads.js";
import type { Address, Deployment, Hash, Hex } from "./types.js";
import type { ZamaClient } from "./zama.js";

export type Sent = { hash: Hash; blockNumber: bigint; gasUsed: bigint; ms: number };
export type Net = { netSupply: bigint; netRedeem: bigint; encoded: Hex; proof: Hex };

const DOLLAR = 1_000_000n;
const FAUCET_RAW = 1000n * 10n ** 18n;
/** How many incoming entries `lastReceived` reads at most: each one is a decryption. */
const RECEIVED_LOOKBACK = 25n;

export type ActionContext = { pc: PublicClient; wc: WalletClient; zama: ZamaClient; d: Deployment };

type Call = { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] };

export function actions({ pc, wc, zama, d }: ActionContext) {
  const account = wc.account;
  if (!account) throw new Error("the wallet client has no account");
  const me = account.address;

  const read = <T>(address: Address, abi: Abi, functionName: string, args: readonly unknown[] = []) =>
    pc.readContract({ address, abi, functionName, args }) as Promise<T>;
  const pool = <T>(functionName: string, args?: readonly unknown[]) => read<T>(d.pool, abis.pool as Abi, functionName, args);
  const wrapper = <T>(token: Address, functionName: string, args?: readonly unknown[]) =>
    read<T>(token, abis.wrapper as Abi, functionName, args);

  async function wait(hash: Hash, started: number, expect: "success" | "reverted" = "success"): Promise<Sent> {
    const receipt = await pc.waitForTransactionReceipt({ hash });
    if (receipt.status !== expect) throw new Error(`transaction ${hash} ${receipt.status}, expected ${expect}`);
    return { hash, blockNumber: receipt.blockNumber, gasUsed: receipt.gasUsed, ms: Date.now() - started };
  }

  /** Simulates first, so a revert comes back with its contract error and nothing is sent. */
  async function send(call: Call): Promise<Sent> {
    const started = Date.now();
    await pc.simulateContract({ ...call, account } as never);
    const estimate = await pc.estimateContractGas({ ...call, account } as never);
    // A quarter spare: Venus's interest accrual can cost more in the block that includes the transaction.
    const hash = await wc.writeContract({ ...call, account, chain: wc.chain, gas: (estimate * 5n) / 4n } as never);
    return wait(hash, started);
  }
  const toPool = (functionName: string, args: readonly unknown[] = []) =>
    send({ address: d.pool, abi: abis.pool as Abi, functionName, args });
  const toToken = (token: Address, functionName: string, args: readonly unknown[]) =>
    send({ address: token, abi: abis.wrapper as Abi, functionName, args });

  async function balanceOf(token: Address): Promise<bigint> {
    const handle = await wrapper<Hash>(token, "confidentialBalanceOf", [me]);
    return zama.userDecrypt(handle, token);
  }

  async function sealed(amount: bigint, token: Address) {
    const { handle, proof } = await zama.encrypt64(amount, token, me);
    return [handle, proof] as const;
  }

  async function join(dollarUnits: bigint): Promise<Sent> {
    const balance = await balanceOf(d.dollars);
    if (dollarUnits <= 0n || dollarUnits > balance)
      throw new Error(`cannot join ${formatDollars(dollarUnits)}: private dollars are ${formatDollars(balance)}`);
    return toToken(d.dollars, "confidentialTransferAndCall", [d.pool, ...(await sealed(dollarUnits, d.dollars)), "0x"]);
  }

  async function leave(shareUnits: bigint | "all"): Promise<Sent> {
    if (shareUnits === "all") {
      // The balance handle itself: the whole balance, no encryption and nothing to decrypt.
      const handle = await wrapper<Hash>(d.shares, "confidentialBalanceOf", [me]);
      if (isZeroHandle(handle)) throw new Error("there is no pool balance to leave with");
      return toToken(d.shares, "confidentialTransferAndCall", [d.pool, handle, "0x"]);
    }
    const balance = await balanceOf(d.shares);
    if (shareUnits <= 0n || shareUnits > balance) throw new Error("cannot leave with more than the pool balance");
    return toToken(d.shares, "confidentialTransferAndCall", [d.pool, ...(await sealed(shareUnits, d.shares)), "0x"]);
  }

  async function addToPool(joinDollarUnits: bigint): Promise<Sent[]> {
    const rate = await wrapper<bigint>(d.dollars, "rate");
    const publicIn = (await wrapper<bigint>(d.dollars, "publicIn", [me])) / rate;
    const balance = publicIn === 0n ? 0n : await balanceOf(d.dollars);
    const mustWrap = balance < joinDollarUnits || publicIn === 0n;
    const wrappedTotal = publicIn + (mustWrap ? 1000n * DOLLAR : 0n);
    if (joinDollarUnits <= 0n || joinDollarUnits >= wrappedTotal || (mustWrap && joinDollarUnits > balance + 1000n * DOLLAR))
      throw new Error(`join less than what you made private: ${formatDollars(joinDollarUnits)} of ${formatDollars(wrappedTotal)}`);
    const sent: Sent[] = [];
    if (mustWrap) {
      const held = await read<bigint>(d.underlying, abis.erc20 as Abi, "balanceOf", [me]);
      if (held < FAUCET_RAW) throw new Error("fewer than 1,000 public dollars: get test dollars first");
      const allowance = await read<bigint>(d.underlying, abis.erc20 as Abi, "allowance", [me, d.dollars]);
      if (allowance < FAUCET_RAW)
        sent.push(await send({ address: d.underlying, abi: abis.erc20 as Abi, functionName: "approve", args: [d.dollars, maxUint256] }));
      sent.push(await toToken(d.dollars, "wrap", [me, FAUCET_RAW]));
    }
    sent.push(await join(joinDollarUnits));
    return sent;
  }

  async function transferOf(hash: Hash): Promise<{ handle: Hash; token: Address }> {
    const receipt = await pc.getTransactionReceipt({ hash });
    const found = parseEventLogs({ abi: abis.wrapper, eventName: "ConfidentialTransfer", logs: receipt.logs }).filter((e) => {
      const isToken = [d.dollars, d.shares].some((t) => t.toLowerCase() === e.address.toLowerCase());
      const { from, to } = e.args;
      return isToken && from !== zeroAddress && to !== zeroAddress && [from, to].some((a) => a.toLowerCase() === me.toLowerCase());
    });
    // In a join or leave the second transfer is the encrypted zero handed back; the first is the amount.
    const event = found[0];
    if (!event) throw new Error(`${hash} holds no private transfer to or from this wallet`);
    return { handle: event.args.amount, token: event.address };
  }

  async function canClose(): Promise<{ ok: true } | { ok: false; members: number; minMembers: number }> {
    try {
      await pc.simulateContract({ address: d.pool, abi: abis.pool, functionName: "close", account } as never);
      return { ok: true };
    } catch (error) {
      const revert = error instanceof BaseError ? error.walk((e) => e instanceof ContractFunctionRevertedError) : null;
      const data = (revert as ContractFunctionRevertedError | null)?.data;
      if (data?.errorName !== "RoundHeld") throw error;
      const [members, minMembers] = data.args as [bigint, bigint];
      return { ok: false, members: Number(members), minMembers: Number(minMembers) };
    }
  }

  const close = () => toPool("close");

  async function decryptNet(id: number) {
    const r = await readRound(pc, d, id);
    if (!r.netSupplyHandle || !r.netRedeemHandle) throw new Error(`round ${id} is not closed`);
    const started = Date.now();
    // The key network needs a few seconds after close; keep asking for three minutes.
    for (;;) {
      try {
        const { values, encoded, proof } = await zama.publicDecrypt([r.netSupplyHandle, r.netRedeemHandle]);
        return { netSupply: values[0]!, netRedeem: values[1]!, encoded, proof, ms: Date.now() - started };
      } catch (error) {
        if (Date.now() - started > 180_000) throw error;
        await new Promise((done) => setTimeout(done, 5_000));
      }
    }
  }

  const settle = (id: number, net: Net) => toPool("settle", [BigInt(id), net.netSupply, net.netRedeem, net.proof]);
  const claim = (id: number, member: Address) => toPool("claim", [BigInt(id), member]);
  const rescue = (id: number, member: Address) => toPool("rescue", [BigInt(id), member]);

  async function pendingMembers(id: number, members: Address[]): Promise<Address[]> {
    const handles = await Promise.all(members.map((m) => pool<[Hash, Hash]>("pendingOf", [BigInt(id), m])));
    return members.filter((_, i) => !handles[i]!.every(isZeroHandle));
  }

  async function unfinished(id: number): Promise<boolean> {
    if (id < 1) return false;
    const r = await readRound(pc, d, id);
    return (r.state === "closed" && !r.rescued) || (r.state === "settled" && (await pendingMembers(id, r.members)).length > 0);
  }

  async function finishRound(onStep: (s: string) => void = () => {}): Promise<Sent[]> {
    const current = Number(await pool<bigint>("currentRound"));
    const sent: Sent[] = [];
    let id = current - 1;
    if (!(await unfinished(id))) {
      // Nothing left over: close the open round, unless it is empty.
      if ((await pool<readonly unknown[]>("membersOf", [BigInt(current)])).length === 0) return sent;
      id = current;
      onStep("close");
      try {
        sent.push(await close());
      } catch (error) {
        if ((await readRound(pc, d, id)).state === "open") throw error; // held, or a real failure
      }
    }
    let round = await readRound(pc, d, id);
    if (round.state === "closed" && !round.rescueOpen) {
      onStep("decrypt");
      const net = await decryptNet(id);
      onStep("settle");
      try {
        sent.push(await settle(id, net));
      } catch (error) {
        // Someone else may have settled it first.
        if ((await readRound(pc, d, id)).state !== "settled") throw error;
      }
      round = await readRound(pc, d, id);
    }
    const pay = round.state === "settled" ? claim : rescue;
    for (const member of await pendingMembers(id, round.members)) {
      onStep(`${round.state === "settled" ? "claim" : "rescue"} ${member}`);
      sent.push(await pay(id, member));
    }
    return sent;
  }

  return {
    getTestDollars: () =>
      send({ address: d.underlying, abi: abis.testDollar as Abi, functionName: "faucet", args: [FAUCET_RAW] }),
    addToPool,
    join,
    leave,
    withdrawPending: () => toPool("withdrawPending"),

    async pendingAmounts(roundId: number): Promise<{ joinDollarUnits: bigint; exitShareUnits: bigint }> {
      const [join_, exit] = await pool<[Hash, Hash]>("pendingOf", [BigInt(roundId), me]);
      return { joinDollarUnits: await zama.userDecrypt(join_, d.pool), exitShareUnits: await zama.userDecrypt(exit, d.pool) };
    },

    /** Sends pool balance worth `dollarValueUnits` at the live Venus rate, rounded up to the next unit. */
    async pay(to: Address, dollarValueUnits: bigint): Promise<Sent> {
      const rate = await exchangeRate(pc, d.vToken);
      const shareUnits = dollarsToShares(dollarValueUnits, rate) + 1n;
      const balance = await balanceOf(d.shares);
      if (dollarValueUnits <= 0n || shareUnits > balance)
        throw new Error(`cannot pay ${formatDollars(dollarValueUnits)}: the pool balance is ${formatDollars(sharesToDollars(balance, rate))}`);
      return toToken(d.shares, "confidentialTransfer", [to, ...(await sealed(shareUnits, d.shares))]);
    },

    /** The amount of a transaction's private transfer: share units for a payment or leave, dollar units for a join. */
    async transferAmount(hash: Hash): Promise<bigint> {
      const { handle, token } = await transferOf(hash);
      return zama.userDecrypt(handle, token);
    },

    /**
     * The newest payment to this wallet that moved money. Anyone can add an encrypted zero to the list, so entries that
     * decrypt to zero are skipped, newest first, up to RECEIVED_LOOKBACK of them.
     */
    async lastReceived(): Promise<{ from: Address; shareUnits: bigint; dollarValueUnits: bigint; hash: Hash | null } | null> {
      const count = await wrapper<bigint>(d.shares, "receivedCount", [me]);
      const oldest = count > RECEIVED_LOOKBACK ? count - RECEIVED_LOOKBACK : 0n;
      for (let i = count - 1n; i >= oldest; i--) {
        const [block, from, handle] = await wrapper<[bigint, Address, Hash]>(d.shares, "receivedAt", [me, i]);
        const shareUnits = await zama.userDecrypt(handle, d.shares);
        if (shareUnits === 0n) continue;
        const rate = await exchangeRate(pc, d.vToken);
        let hash: Hash | null = null;
        for (const selector of selectorsOf(abis.wrapper, "confidentialTransfer"))
          hash ??= await findTx(pc, Number(block), { to: d.shares, from, selector, includes: [pad(me)] });
        return { from, shareUnits, dollarValueUnits: sharesToDollars(shareUnits, rate), hash };
      }
      return null;
    },

    canClose,
    close,

    /** Sends a `close` that must fail, with a fixed gas limit so no estimate stops it. For the recorded refusal. */
    async closeExpectingRevert(gas: bigint): Promise<Sent> {
      if ((await canClose()).ok) throw new Error("close would succeed; not sent");
      const started = Date.now();
      const hash = await wc.writeContract({ address: d.pool, abi: abis.pool, functionName: "close", account, chain: wc.chain, gas } as never);
      return wait(hash, started, "reverted");
    },

    decryptNet,
    settle,
    claim,
    rescue,
    finishRound,

    async balances(): Promise<{ shareUnits: bigint; poolBalanceDollarUnits: bigint; privateDollarUnits: bigint }> {
      const shareUnits = await balanceOf(d.shares);
      const privateDollarUnits = await balanceOf(d.dollars);
      const rate = await exchangeRate(pc, d.vToken);
      return { shareUnits, poolBalanceDollarUnits: sharesToDollars(shareUnits, rate), privateDollarUnits };
    },

    async cashOutRequest(dollarUnits: bigint | "all"): Promise<{ sent: Sent; requestId: Hash }> {
      let args: unknown[];
      if (dollarUnits === "all") {
        const handle = await wrapper<Hash>(d.dollars, "confidentialBalanceOf", [me]);
        if (isZeroHandle(handle)) throw new Error("there are no private dollars to cash out");
        args = [me, me, handle];
      } else {
        const balance = await balanceOf(d.dollars);
        if (dollarUnits <= 0n || dollarUnits > balance) throw new Error("cannot cash out more than the private dollars");
        args = [me, me, ...(await sealed(dollarUnits, d.dollars))];
      }
      const sent = await toToken(d.dollars, "unwrap", args);
      const receipt = await pc.getTransactionReceipt({ hash: sent.hash });
      const event = parseEventLogs({ abi: abis.wrapper, eventName: "UnwrapRequested", logs: receipt.logs })[0];
      if (!event) throw new Error(`${sent.hash} has no UnwrapRequested event`);
      return { sent, requestId: event.args.unwrapRequestId };
    },

    /** `dollarUnits`: what arrived in public. An encrypted transfer above the balance moves zero, so it can be less than was asked for. */
    async cashOutFinalize(requestId: Hash): Promise<Sent & { dollarUnits: bigint }> {
      const handle = await wrapper<Hash>(d.dollars, "unwrapAmount", [requestId]);
      if (isZeroHandle(handle)) throw new Error("this cash-out is unknown or already finished");
      const { values, proof } = await zama.publicDecrypt([handle]);
      return { ...(await toToken(d.dollars, "finalizeUnwrap", [requestId, values[0]!, proof])), dollarUnits: values[0]! };
    },
  };
}
