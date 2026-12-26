// Finish a round that is closed or settled: decrypt and settle before the deadline, rescue after it, claim otherwise.
// Every step is permissionless and may have been done by someone else in the meantime.
import { readRound, type actions } from "@float/core";
import * as env from "./env.js";

type Act = ReturnType<typeof actions>;
type Log = (event: string, extra?: Record<string, unknown>) => void;

export async function finishRound(id: number, act: Act, log: Log): Promise<void> {
  const d = env.deployment();
  let round = await readRound(env.pc, d, id);
  if (round.state === "closed" && !round.rescueOpen) {
    const net = await act.decryptNet(id);
    try {
      const sent = await act.settle(id, net);
      log("settle", { round: id, tx: sent.hash, netSupply: net.netSupply, netRedeem: net.netRedeem, decryptMs: net.ms });
    } catch (error) {
      if ((await readRound(env.pc, d, id)).state !== "settled") throw error;
    }
    round = await readRound(env.pc, d, id);
  }
  if (round.state === "open" || (round.state === "closed" && !round.rescueOpen)) return;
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
}
