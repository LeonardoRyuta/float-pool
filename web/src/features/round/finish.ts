// Close, open the net, settle, pay out: one round, by id. Anyone can do any step, so each one checks first whether the
// keeper or another member got there, and carries on from the state on chain. That also makes it resumable.
import { abis, readRound, type Address, type Deployment, type Hash, type Net, type RoundView } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { BaseError, ContractFunctionRevertedError } from "viem";
import { pc } from "../../app/env";
import { recordRefusal } from "../../app/stores";
import type { Session } from "../actions/session";
import { EVERY, isZero } from "../actions/figures";
import { inFull } from "./details";
import type { Refusal } from "./status";

/** Members of a round whose money has not been paid out (or rescued) yet. */
export async function unpaidMembers(d: Deployment, id: number, members: Address[]): Promise<Address[]> {
  const pending = await Promise.all(
    members.map((m) => pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(id), m] })),
  );
  return members.filter((_, i) => (pending[i] as readonly Hash[]).some((h) => !isZero(h)));
}

/** Venus or its rate stood in the way of a settlement: a later try can end differently. Any other revert is no such thing. */
function refusalOf(error: unknown): Refusal["reason"] | null {
  const revert = error instanceof BaseError && (error.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null);
  const name = revert ? revert.data?.errorName : undefined;
  return name === "VenusError" || name === "VenusShortfall" || name === "RateMoved" ? name : null;
}

/** Members of a closed round still waiting for their money. */
export const useUnpaid = (d: Deployment | null, round: RoundView | undefined) =>
  useQuery({
    queryKey: ["unpaid", d?.pool, round?.id, round?.state],
    enabled: !!d && !!round && round.state !== "open",
    // Once everyone is paid nothing can change.
    refetchInterval: (q) => (q.state.data?.length === 0 ? false : EVERY),
    queryFn: () => unpaidMembers(d!, round!.id, round!.members),
  }).data;

export async function finishRound(s: Session, id: number) {
  const read = () => readRound(pc, s.d, id);
  let round = await read();

  if (round.state === "open") {
    s.at(id, "closing");
    s.step("Closing the round");
    try {
      s.record((await s.a.close()).hash, `Closed round ${id}`);
    } catch (error) {
      if ((await read()).state === "open") throw error;
    }
    round = await read();
  }

  if (round.state === "closed" && !round.rescueOpen) {
    s.at(id, "asking");
    s.step("Working out the difference");
    const net = await firstOf(s.a.decryptNet(id), async () => (await read()).state === "settled");
    if (net) {
      s.at(id, "answered");
      s.step("Sending the difference to Venus");
      try {
        s.record((await s.a.settle(id, net)).hash, `Settled round ${id}`, `net ${inFull(net.netSupply || net.netRedeem)}`);
      } catch (error) {
        if ((await read()).state !== "settled") {
          const reason = refusalOf(error);
          if (reason) recordRefusal(s.d.pool, id, reason);
          throw error;
        }
      }
    }
    round = await read();
  }

  s.at(id, "paying");
  const rescue = round.state !== "settled";
  const mine = (m: Address) => Number(m.toLowerCase() === s.me.toLowerCase());
  const members = [...round.members].sort((a, b) => mine(b) - mine(a)); // your own money first
  for (const [i, member] of members.entries()) {
    if ((await unpaidMembers(s.d, id, [member])).length === 0) continue;
    s.step(`${rescue ? "Returning the exact amount of" : "Paying out"} member ${i + 1} of ${members.length}`);
    try {
      const { hash } = await (rescue ? s.a.rescue(id, member) : s.a.claim(id, member));
      s.record(hash, `${rescue ? "Rescued" : "Paid out"} ${mine(member) ? "my part" : "a member"} of round ${id}`);
    } catch (error) {
      if ((await unpaidMembers(s.d, id, [member])).length > 0) throw error;
    }
  }
}

/** The decrypted net, or null as soon as the chain shows that someone else settled. */
function firstOf(net: Promise<Net>, settled: () => Promise<boolean>): Promise<Net | null> {
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => void settled().then((yes) => yes && done(() => resolve(null)), () => {}), EVERY);
    const done = (f: () => void) => {
      clearInterval(timer);
      f();
    };
    net.then((n) => done(() => resolve(n)), (e) => done(() => reject(e)));
  });
}
