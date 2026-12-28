import { encodeFunctionData, pad, parseEventLogs, toFunctionSelector, type AbiFunction, type PublicClient } from "viem";
import { abis } from "./abis.js";
import { allDeployments } from "./deployments.js";
import { findTx } from "./find.js";
import { RAW_PER_DOLLAR_UNIT, sharesToDollars } from "./format.js";
import type { Address, Deployment, Hash, Hex } from "./types.js";

const E18 = 10n ** 18n;
const ZERO_HANDLE = `0x${"0".repeat(64)}`;

export type RoundView = {
  id: number;
  state: "open" | "closed" | "settled";
  /** Closed and past its deadline, so anyone may return the members' money (or already has, see `rescued`). */
  rescueOpen: boolean;
  /** Every member got their exact amount back. The contract keeps such a round "closed" forever. */
  rescued?: boolean;
  members: Address[];
  closedAt?: number;
  deadline?: number;
  netSupplyHandle?: Hash;
  netRedeemHandle?: Hash;
  netSupply?: bigint;
  netRedeem?: bigint;
  closedBlock?: number;
  settledBlock?: number;
  /** Pinned at close, scaled 1e9. */
  sharesPerDollar?: bigint;
  dollarsPerShare?: bigint;
  /** A redeem round: what Venus paid out, in dollar units, from the settlement's receipt. A hair more than the pinned rate gives. */
  venusPaidDollarUnits?: bigint;
};

export type PoolView = {
  currentRound: number;
  minMembers: number;
  /** vU held by the share wrapper, in share units. */
  poolShareUnits: bigint;
  poolValueDollarUnits: bigint;
  /** Venus exchange rate, scaled 1e18, accrued to the latest block. */
  exchangeRate: bigint;
  supplyAprPct: number;
  /** Venus's cash, in dollar units. */
  venusCash: bigint;
  /** The vU held by all our deployments' share wrappers on this vToken, in dollar units. */
  oursInVenusDollarUnits: bigint;
};

/** `exchangeRateCurrent` is not a view, so it is simulated rather than read. */
export async function exchangeRate(pc: PublicClient, vToken: Address): Promise<bigint> {
  const { result } = await pc.simulateContract({ address: vToken, abi: abis.vToken, functionName: "exchangeRateCurrent" });
  return result as bigint;
}

const aprAbi = [
  { type: "function", name: "interestRateModel", inputs: [], outputs: [{ type: "address" }], stateMutability: "view" },
  { type: "function", name: "BLOCKS_PER_YEAR", inputs: [], outputs: [{ type: "uint256" }], stateMutability: "view" },
] as const;

/** Venus's live supply rate, simple annual percent. The local mock vToken has no rate model and reports 0. */
export async function supplyAprPct(pc: PublicClient, vToken: Address): Promise<number> {
  try {
    const model = await pc.readContract({ address: vToken, abi: aprAbi, functionName: "interestRateModel" });
    const [perBlock, blocksPerYear] = await Promise.all([
      pc.readContract({ address: vToken, abi: abis.vToken, functionName: "supplyRatePerBlock" }),
      pc.readContract({ address: model, abi: aprAbi, functionName: "BLOCKS_PER_YEAR" }),
    ]);
    return (Number((perBlock * blocksPerYear * 1_000_000n) / E18) / 1_000_000) * 100;
  } catch (error) {
    if (pc.chain?.id === 31337) return 0;
    throw error;
  }
}

export async function readPool(pc: PublicClient, d: Deployment): Promise<PoolView> {
  const chainId = pc.chain?.id === 31337 ? 31337 : 97;
  const wrappers = new Set(
    [d, ...allDeployments(chainId)].filter((x) => x.vToken.toLowerCase() === d.vToken.toLowerCase()).map((x) => x.shares.toLowerCase() as Address),
  );
  const held = (who: Address) => pc.readContract({ address: d.vToken, abi: abis.vToken, functionName: "balanceOf", args: [who] }) as Promise<bigint>;
  const [currentRound, minMembers, rate, apr, cash, shareRate, dollarRate, mine, all] = await Promise.all([
    pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }),
    pc.readContract({ address: d.pool, abi: abis.pool, functionName: "minMembers" }),
    exchangeRate(pc, d.vToken),
    supplyAprPct(pc, d.vToken),
    pc.readContract({ address: d.vToken, abi: abis.vToken, functionName: "getCash" }),
    pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "rate" }),
    pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "rate" }),
    held(d.shares),
    Promise.all([...wrappers].map(held)),
  ]);
  const poolShareUnits = mine / (shareRate as bigint);
  const oursShareUnits = all.reduce((sum, v) => sum + v, 0n) / (shareRate as bigint);
  return {
    currentRound: Number(currentRound),
    minMembers: Number(minMembers),
    poolShareUnits,
    poolValueDollarUnits: sharesToDollars(poolShareUnits, rate),
    exchangeRate: rate,
    supplyAprPct: apr,
    venusCash: (cash as bigint) / (dollarRate as bigint),
    oursInVenusDollarUnits: sharesToDollars(oursShareUnits, rate),
  };
}

const settlementOf = (pc: PublicClient, d: Deployment, id: number, block: number) =>
  findTx(pc, block, { to: d.pool, selector: selectorsOf(abis.pool, "settle")[0]!, includes: [pad(`0x${id.toString(16)}`)] });

const paid = new Map<string, bigint>(); // a settlement does not change

/** What Venus paid for the shares a round redeemed, from the receipt. Undefined when no node has the transaction at hand. */
async function venusPaid(pc: PublicClient, d: Deployment, id: number, block: number): Promise<bigint | undefined> {
  const key = `${pc.chain?.id}:${d.pool}:${id}`.toLowerCase();
  if (paid.has(key)) return paid.get(key);
  try {
    const hash = await settlementOf(pc, d, id, block);
    if (!hash) return undefined;
    const { logs } = await pc.getTransactionReceipt({ hash });
    const event = parseEventLogs({ abi: abis.pool, eventName: "RoundSettled", logs }).find((e) => e.address.toLowerCase() === d.pool.toLowerCase());
    if (!event) return undefined;
    paid.set(key, event.args.underlyingRedeemed / RAW_PER_DOLLAR_UNIT);
    return paid.get(key);
  } catch {
    return undefined; // the round itself was read; callers say "about"
  }
}

/** A settled round's net with Venus in dollars. `exact` is false only while a redeem's receipt could not be read. */
export function venusNet(r: RoundView): { dollarUnits: bigint; out: boolean; exact: boolean } {
  if (!r.netRedeem) return { dollarUnits: r.netSupply ?? 0n, out: false, exact: true };
  const { venusPaidDollarUnits: got } = r;
  return { dollarUnits: got ?? (r.netRedeem * (r.dollarsPerShare ?? 0n)) / 1_000_000_000n, out: true, exact: got !== undefined };
}

/** `receipt: false` leaves out what Venus paid for a redeem, which takes two more questions, the second after the first. */
export async function readRound(pc: PublicClient, d: Deployment, id: number, { receipt = true } = {}): Promise<RoundView> {
  const [r, members] = await Promise.all([
    pc.readContract({ address: d.pool, abi: abis.pool, functionName: "rounds", args: [BigInt(id)] }),
    pc.readContract({ address: d.pool, abi: abis.pool, functionName: "membersOf", args: [BigInt(id)] }),
  ]);
  const state = (["open", "closed", "settled"] as const)[r.state]!;
  const view: RoundView = { id, state, rescueOpen: false, members: [...members] };
  if (state === "open") return view;
  Object.assign(view, {
    closedAt: Number(r.closedAt),
    deadline: Number(r.deadline),
    closedBlock: Number(r.closedBlock),
    netSupplyHandle: r.netSupplyHandle,
    netRedeemHandle: r.netRedeemHandle,
    sharesPerDollar: r.sharesPerDollar,
    dollarsPerShare: r.dollarsPerShare,
  });
  if (state === "settled") {
    Object.assign(view, { netSupply: r.netSupply, netRedeem: r.netRedeem, settledBlock: Number(r.settledBlock) });
    const got = receipt && r.netRedeem > 0n ? await venusPaid(pc, d, id, Number(r.settledBlock)) : undefined;
    if (got !== undefined) view.venusPaidDollarUnits = got;
  }
  else if ((await pc.getBlock()).timestamp >= r.deadline) {
    view.rescueOpen = true;
    const pending = await Promise.all(
      members.map((m) => pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(id), m] })),
    );
    view.rescued = pending.every((handles) => handles.every(isZeroHandle));
  }
  return view;
}

/** Everything here is public. Amounts are in dollar units; `testBnb` is in wei. */
export async function readPublicFacts(
  pc: PublicClient,
  d: Deployment,
  account: Address,
): Promise<{ madePrivate: bigint; madePublic: bigint; publicDollars: bigint; testBnb: bigint }> {
  const wrapper = (functionName: "publicIn" | "publicOut") =>
    pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName, args: [account] }) as Promise<bigint>;
  const [madePrivate, madePublic, held, rate, testBnb] = await Promise.all([
    wrapper("publicIn"),
    wrapper("publicOut"),
    pc.readContract({ address: d.underlying, abi: abis.erc20, functionName: "balanceOf", args: [account] }) as Promise<bigint>,
    pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "rate" }) as Promise<bigint>,
    pc.getBalance({ address: account }),
  ]);
  return { madePrivate: madePrivate / rate, madePublic: madePublic / rate, publicDollars: held / rate, testBnb };
}

export const selectorsOf = (abi: readonly unknown[], name: string): Hex[] =>
  (abi as AbiFunction[]).filter((x) => x.type === "function" && x.name === name).map((x) => toFunctionSelector(x));

export async function readRoundTxs(pc: PublicClient, d: Deployment, id: number): Promise<{ closeTx?: Hash; settleTx?: Hash }> {
  const r = await readRound(pc, d, id);
  const out: { closeTx?: Hash; settleTx?: Hash } = {};
  if (r.closedBlock) {
    const data = encodeFunctionData({ abi: abis.pool, functionName: "close" });
    out.closeTx = (await findTx(pc, r.closedBlock, { to: d.pool, data })) ?? undefined;
  }
  if (r.settledBlock) out.settleTx = (await settlementOf(pc, d, id, r.settledBlock)) ?? undefined;
  return out;
}

/** What a member did in a round, in one question to the chain. The blocks lead to the transactions (`readMember`); 0n is "never". */
export async function readMemberKinds(
  pc: PublicClient,
  d: Deployment,
  id: number,
  member: Address,
): Promise<{ joined: boolean; left: boolean; lastActionBlock: bigint; claimedBlock: bigint }> {
  const [kinds, lastActionBlock, claimedBlock] = await pc.readContract({
    address: d.pool,
    abi: abis.pool,
    functionName: "memberInfo",
    args: [BigInt(id), member],
  });
  return { joined: (kinds & 1) !== 0, left: (kinds & 2) !== 0, lastActionBlock, claimedBlock };
}

/** Who joined or left a round, and the transactions that show it: at least one more question for each. Works after the claim too. */
export async function readMember(
  pc: PublicClient,
  d: Deployment,
  id: number,
  member: Address,
): Promise<{ joined: boolean; left: boolean; actionTx?: Hash; claimTx?: Hash }> {
  const { joined, left, lastActionBlock, claimedBlock } = await readMemberKinds(pc, d, id, member);
  const out: { joined: boolean; left: boolean; actionTx?: Hash; claimTx?: Hash } = { joined, left };
  if (lastActionBlock > 0n) {
    const block = Number(lastActionBlock);
    let hash: Hash | null = null;
    if (!joined && !left) {
      const data = encodeFunctionData({ abi: abis.pool, functionName: "withdrawPending" });
      hash = await findTx(pc, block, { to: d.pool, from: member, data });
    } else {
      // A join goes through the dollar wrapper, a leave through the share wrapper, both naming the pool.
      for (const to of [joined ? d.dollars : null, left ? d.shares : null]) {
        if (!to || hash) continue;
        for (const selector of selectorsOf(abis.wrapper, "confidentialTransferAndCall")) {
          hash ??= await findTx(pc, block, { to, from: member, selector, includes: [pad(d.pool)] });
        }
      }
    }
    out.actionTx = hash ?? undefined;
  }
  if (claimedBlock > 0n) {
    for (const functionName of ["claim", "rescue"] as const) {
      const data = encodeFunctionData({ abi: abis.pool, functionName, args: [BigInt(id), member] });
      out.claimTx ??= (await findTx(pc, Number(claimedBlock), { to: d.pool, data })) ?? undefined;
    }
  }
  return out;
}

export const isZeroHandle = (h: Hex) => h === ZERO_HANDLE;
