import type { PublicClient } from "viem";
import { abis } from "./abis.js";
import { readRound } from "./reads.js";
import type { Deployment } from "./types.js";

/**
 * From close to settle, for the last `n` closed rounds, read from chain only. `unsettled` counts those with no
 * settlement: still waiting, or past the deadline and rescued. All zero when no round has closed.
 */
export async function recentRoundTimes(
  pc: PublicClient,
  d: Deployment,
  n: number,
): Promise<{ count: number; medianSeconds: number; worstSeconds: number; unsettled: number; unsettledIds: number[] }> {
  const current = Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }));
  const ids = Array.from({ length: Math.min(n, current - 1) }, (_, i) => current - 1 - i);
  const seconds = await Promise.all(
    ids.map(async (id) => {
      const r = await readRound(pc, d, id, { receipt: false });
      if (!r.settledBlock) return null;
      return Number((await pc.getBlock({ blockNumber: BigInt(r.settledBlock) })).timestamp) - r.closedAt!;
    }),
  );
  const settled = seconds.filter((s) => s !== null).sort((a, b) => a - b);
  const [low, high] = [settled[(settled.length - 1) >> 1] ?? 0, settled[settled.length >> 1] ?? 0];
  return { count: settled.length, medianSeconds: Math.round((low + high) / 2), worstSeconds: settled.at(-1) ?? 0, unsettled: ids.length - settled.length, unsettledIds: ids.filter((_, i) => seconds[i] === null) };
}
