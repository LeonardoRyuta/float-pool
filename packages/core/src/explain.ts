// The explorer card: built only from the receipt and the deployment's addresses.
import { parseAbi, parseEventLogs, TransactionReceiptNotFoundError, zeroAddress, type PublicClient, type TransactionReceipt } from "viem";
import { abis } from "./abis.js";
import { formatDollars, RAW_PER_DOLLAR_UNIT, RAW_PER_SHARE_UNIT, txUrl } from "./format.js";
import type { Address, Deployment, Hash } from "./types.js";

export type CardRow = {
  from: string;
  to: string;
  amount: { kind: "clear"; text: string } | { kind: "sealed" };
  role: "venus" | "payment" | "join" | "leave" | "cashOut" | "internal" | "other";
};
/** A sealed payment's encrypted amount. `handle` is its name on chain, `token` the contract that holds it. */
export type SealedPayment = { handle: Hash; token: Address; from: Address; to: Address };
export type ExplorerCard = {
  hash: Hash;
  status: "success" | "reverted";
  block: number;
  title: string;
  rows: CardRow[];
  internalCount: number;
  url: string;
  /** Only when the transaction is one sealed payment. */
  payment?: SealedPayment;
};

const transferAbi = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
const lower = (a: string) => a.toLowerCase();

export function cardFromReceipt(receipt: TransactionReceipt, d: Deployment, labels: Record<Address, string> = {}): ExplorerCard {
  const names = new Map<string, string>(Object.entries(labels).map(([a, n]) => [lower(a), n]));
  names.set(lower(d.pool), "Float pool");
  names.set(lower(d.vToken), "Venus");
  names.set(lower(d.dollars), "Private dollars contract");
  names.set(lower(d.shares), "Pool balance contract");
  const name = (a: Address) => (a === zeroAddress ? "new tokens" : (names.get(lower(a)) ?? `${a.slice(0, 6)}...${a.slice(-4)}`));
  const is = (a: string, b: string) => lower(a) === lower(b);

  const poolEvents = parseEventLogs({ abi: abis.pool, logs: receipt.logs.filter((l) => is(l.address, d.pool)) });
  const wrapperEvents = parseEventLogs({
    abi: abis.wrapper,
    logs: receipt.logs.filter((l) => is(l.address, d.dollars) || is(l.address, d.shares)),
  });
  const transfers = parseEventLogs({
    abi: transferAbi,
    logs: receipt.logs.filter((l) => is(l.address, d.underlying) || is(l.address, d.vToken)),
  });
  const pool = (n: string) => poolEvents.find((e) => e.eventName === n) as { args: { round: bigint } } | undefined;
  const has = (n: string) => wrapperEvents.some((e) => e.eventName === n);

  const settled = pool("RoundSettled");
  const joined = pool("Joined");
  const left = pool("Left");
  const rows: { index: number; row: CardRow }[] = [];
  const payments: SealedPayment[] = [];
  let clearUnderlying = false;

  for (const t of transfers) {
    const { from, to, value } = t.args;
    const isUnderlying = is(t.address, d.underlying);
    clearUnderlying ||= isUnderlying;
    const dollarUnits = value / RAW_PER_DOLLAR_UNIT;
    const text = isUnderlying ? `${formatDollars(dollarUnits)} U` : `${formatDollars(value / RAW_PER_SHARE_UNIT)} vU`;
    const role: CardRow["role"] =
      isUnderlying && (is(from, d.vToken) || is(to, d.vToken))
        ? "venus"
        : settled
          ? "internal"
          : isUnderlying && is(from, d.dollars)
            ? "cashOut"
            : "other";
    rows.push({ index: t.logIndex, row: { from: name(from), to: name(to), amount: { kind: "clear", text }, role } });
  }

  for (const e of wrapperEvents) {
    if (e.eventName !== "ConfidentialTransfer") continue;
    const { from, to, amount } = e.args as { from: Address; to: Address; amount: Hash };
    const isDollars = is(e.address, d.dollars);
    // Creating or destroying private tokens next to the public transfer of the same money is bookkeeping.
    if ((from === zeroAddress || to === zeroAddress) && clearUnderlying) continue;
    let role: CardRow["role"];
    if (from === zeroAddress) role = "other";
    else if (to === zeroAddress) role = has("UnwrapRequested") ? "cashOut" : "internal";
    else if (is(to, d.pool)) role = isDollars ? "join" : "leave";
    else if (is(from, d.pool)) {
      // In a join or leave the pool hands back an encrypted zero; elsewhere it pays a member.
      if (joined || left) role = "internal";
      else if (pool("Rescued") || pool("PendingWithdrawn")) role = isDollars ? "join" : "leave";
      else role = isDollars ? "leave" : "join";
    } else {
      role = "payment";
      payments.push({ handle: amount, token: e.address, from, to });
    }
    rows.push({ index: e.logIndex, row: { from: name(from), to: name(to), amount: { kind: "sealed" }, role } });
  }
  rows.sort((a, b) => a.index - b.index);

  const round = (e: { args: { round: bigint } }) => `round ${e.args.round}`;
  let title = "Transaction";
  if (receipt.status !== "success") title = "Reverted: nothing changed";
  else if (settled) title = `Settlement of ${round(settled)}`;
  else if (pool("RoundClosed")) title = `Closed ${round(pool("RoundClosed")!)}`;
  else if (pool("Claimed")) title = `Paid out from ${round(pool("Claimed")!)}`;
  else if (pool("Rescued")) title = `Rescued from ${round(pool("Rescued")!)}`;
  else if (pool("PendingWithdrawn")) title = `Took back from ${round(pool("PendingWithdrawn")!)}`;
  else if (joined) title = `Joined ${round(joined)}`;
  else if (left) title = `Left ${round(left)}`;
  else if (has("UnwrapRequested")) title = "Cash-out requested";
  else if (has("UnwrapFinalized")) title = "Cashed out to public dollars";
  else if (rows.some((r) => r.row.role === "payment")) title = "Payment";
  else if (rows.some((r) => r.row.role === "venus")) title = "Venus, in public";
  else if (rows.some((r) => r.row.amount.kind === "sealed") && clearUnderlying) title = "Made dollars private";
  else if (transfers.length) title = "Public transfer";

  return {
    hash: receipt.transactionHash,
    status: receipt.status === "success" ? "success" : "reverted",
    block: Number(receipt.blockNumber),
    title,
    rows: rows.map((r) => r.row),
    internalCount: rows.filter((r) => r.row.role === "internal").length,
    url: txUrl(receipt.transactionHash),
    ...(title === "Payment" && payments.length === 1 && { payment: payments[0] }),
  };
}

/** Null when the node has no receipt for this hash. */
export async function explainTx(
  pc: PublicClient,
  d: Deployment,
  hash: Hash,
  labels?: Record<Address, string>,
): Promise<ExplorerCard | null> {
  try {
    return cardFromReceipt(await pc.getTransactionReceipt({ hash }), d, labels);
  } catch (error) {
    if (error instanceof TransactionReceiptNotFoundError) return null;
    throw error;
  }
}
