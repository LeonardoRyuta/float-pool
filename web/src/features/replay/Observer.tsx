// What public data alone implies for each hidden amount: the same rules the outsider panel uses, over this run's wallets
// and rounds. Nothing is decrypted and none of our chosen amounts is used.
import { abis, exchangeRate, inferences, readPublicFacts, readRound, sharesToDollars, type Address, type EvidenceRun, type PublicRound } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { pc } from "../../app/env";
import { Pending } from "../../components/Pending";
import { labelsOf, roundIds, type Replay } from "./data";

async function observe(run: EvidenceRun) {
  const d = run.deployment;
  const rounds: PublicRound[] = await Promise.all(
    roundIds(run).map(async (id) => {
      const round = await readRound(pc, d, id);
      const kinds = await Promise.all(
        round.members.map(async (m) => {
          const [bits] = await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), m] });
          return [m, { joined: (bits & 1) !== 0, left: (bits & 2) !== 0 }] as const;
        }),
      );
      return { ...round, kinds: Object.fromEntries(kinds) };
    }),
  );
  const [rate, shareRate] = await Promise.all([
    exchangeRate(pc, d.vToken),
    pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "rate" }),
  ]);
  const facts = await Promise.all(
    run.wallets.map(async (w) => {
      // Leaving alone in public unwraps on the share wrapper, so it counts towards what was made public too.
      const [f, shares] = await Promise.all([
        readPublicFacts(pc, d, w.address),
        pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "publicOut", args: [w.address] }),
      ]);
      const madePublic = f.madePublic + sharesToDollars((shares as bigint) / (shareRate as bigint), rate);
      return [w.address, { madePrivate: f.madePrivate, madePublic }] as const;
    }),
  );
  const house = run.wallets.filter((w) => /^house/i.test(w.label) || w.role === "house").map((w) => w.address);
  return inferences({ rounds, facts: Object.fromEntries(facts), house });
}

/** The core names a wallet by its short address; add our label so a reader can follow. */
function named(text: string, run: EvidenceRun) {
  return Object.entries(labelsOf(run)).reduce((out, [a, label]) => {
    const short = `${a.slice(0, 6)}…${a.slice(-4)}`;
    return out.replaceAll(short, `${label} (${short})`);
  }, text);
}

const WHO = { outsider: "Anyone", member: "A member of the round", twoSeats: "Whoever holds the other seats" };

function Findings({ replay: { run, fixture } }: { replay: Replay }) {
  const seen = useQuery({ queryKey: ["replay-observer", fixture, run.name, run.startedAt], queryFn: () => observe(run) });
  if (seen.isError) return <p>The chain could not be read, so nothing is worked out. Close and open this view to retry.</p>;
  if (!seen.data) return <Pending step="Reading public data from the chain" />;
  if (seen.data.length === 0) return <p>Nothing beyond what is public: no amount can be bounded from this run.</p>;
  return (
    <ul className="findings">
      {seen.data.map((f, i) => (
        <li key={i}><span className="tag">{WHO[f.who]}</span> {named(f.text, run)}</li>
      ))}
    </ul>
  );
}

export function Observer({ replay }: { replay: Replay }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel" data-testid="replay-observer">
      <h2>Observer: what public data alone implies</h2>
      <p className="empty">Read from the chain when it is opened, so it is the state after the last step of this run. No amount of ours is used.</p>
      <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show what an observer can work out"}</button>
      {open && <Findings replay={replay} />}
    </section>
  );
}
