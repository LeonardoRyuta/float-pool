// Close, open the net, settle, pay out: one round, by id. Anyone can do any step, so each one checks first whether the
// keeper or another member got there, and carries on from the state on chain. That also makes it resumable.
import { abis, formatDollars, readRound, type Address, type Deployment, type Hash, type Net } from "@float/core";
import { pc } from "../../app/env";
import type { Session } from "../actions/session";
import { EVERY, isZero } from "../actions/figures";

/** Members of a round whose money has not been paid out (or rescued) yet. */
export async function unpaidMembers(d: Deployment, id: number, members: Address[]): Promise<Address[]> {
  const pending = await Promise.all(
    members.map((m) => pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(id), m] })),
  );
  return members.filter((_, i) => (pending[i] as readonly Hash[]).some((h) => !isZero(h)));
}

export async function finishRound(s: Session, id: number, usual?: string) {
  const read = () => readRound(pc, s.d, id);
  let round = await read();

  if (round.state === "open") {
    s.step("Closing the round");
    try {
      s.record((await s.a.close()).hash, `Closed round ${id}`);
    } catch (error) {
      if ((await read()).state === "open") throw error;
    }
    round = await read();
  }

  if (round.state === "closed" && !round.rescueOpen) {
    s.step("Working out the difference", usual);
    const net = await firstOf(s.a.decryptNet(id), async () => (await read()).state === "settled");
    if (net) {
      s.step("Sending the difference to Venus");
      try {
        s.record((await s.a.settle(id, net)).hash, `Settled round ${id}`, `net ${formatDollars(net.netSupply || net.netRedeem)}`);
      } catch (error) {
        if ((await read()).state !== "settled") throw error;
      }
    }
    round = await read();
  }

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
