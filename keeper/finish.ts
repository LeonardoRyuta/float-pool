// Finish a round that is closed or settled: decrypt and settle before the deadline, rescue after it, claim otherwise.
// Every step is permissionless and may have been done by someone else in the meantime.
import { readRound, type actions, type Net } from "@float/core";
import { BaseError, ContractFunctionRevertedError } from "viem";
import * as env from "./env.js";

type Act = ReturnType<typeof actions>;
type Log = (event: string, extra?: Record<string, unknown>) => void;

/** The contract itself said no, as opposed to a node or Zama's network not answering. */
export const refusedByContract = (error: unknown): ContractFunctionRevertedError | null =>
  error instanceof BaseError ? (error.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;

const nets = new Map<number, Net>(); // a round's net does not change: a refused settlement is tried again without asking Zama again

/** True once nothing is left to do for this round. False while it waits for its deadline: `settle` was refused, and only a rescue helps then. */
export async function finishRound(id: number, act: Act, log: Log): Promise<boolean> {
  const d = env.deployment();
  let round = await readRound(env.pc, d, id);
  if (round.state === "closed" && !round.rescueOpen) {
    const opened = nets.has(id) ? undefined : await act.decryptNet(id);
    if (opened) nets.set(id, opened);
    const net = nets.get(id)!;
    let refused: string | undefined;
    try {
      const sent = await act.settle(id, net);
      log("settle", { round: id, tx: sent.hash, netSupply: net.netSupply, netRedeem: net.netRedeem, decryptMs: opened?.ms });
    } catch (error) {
      if ((await readRound(env.pc, d, id)).state !== "settled") {
        const revert = refusedByContract(error);
        if (!revert) throw error;
        refused = revert.data?.errorName ?? "no reason given";
      }
    }
    round = await readRound(env.pc, d, id);
    if (refused && round.state === "closed" && !round.rescueOpen)
      log("settle refused; it can be rescued after its deadline", { round: id, reason: refused, deadline: new Date(round.deadline! * 1000).toISOString() });
  }
  if (round.state === "open" || (round.state === "closed" && !round.rescueOpen)) return false;
  const pay = round.state === "settled" ? "claim" : "rescue";
  for (const member of round.members) {
    if (!(await env.hasPending(id, member))) continue;
    try {
      const sent = await act[pay](id, member);
      log(pay, { round: id, member, tx: sent.hash });
    } catch (error) {
      if (await env.hasPending(id, member)) throw error;
    }
  }
  nets.delete(id);
  return true;
}
