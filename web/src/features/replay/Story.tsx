// The first thing behind "Watch a real round": three recorded transactions told as one story, with the result first. The
// figures come from the run files and the chain; the amounts of the first two parts are ours to tell, and say so.
import { castFromRuns, formatDollars, movedVersusSeen, readRound, type EvidenceStep, type Hash } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useOpenCard } from "../../app/card";
import { byLead } from "../../app/cast";
import { pc } from "../../app/env";
import { useSigner } from "../../app/signer";
import { AloneOrRound } from "../../components/AloneOrRound";
import { useWaiting } from "../../components/Reading";
import { SealedAmount } from "../../components/SealedAmount";
import type { Replay } from "./data";

type Found = { replay: Replay; step: EvidenceStep };
const CHOSEN = "an amount we chose (not readable on chain)";
const WORDS = ["no", "one", "two", "three", "four", "five"];
const usd = (units: string | bigint) => `${formatDollars(BigInt(units))} U`;

/** The three parts, or null while one of them has no recorded run. */
export function findStory(all: Replay[]) {
  const real = all.filter((r) => !r.fixture);
  const find = (test: (s: EvidenceStep) => boolean, among = real): Found | undefined => {
    for (const replay of among) for (const step of replay.run.steps) if (step.tx && step.expectStatus === "success" && test(step)) return { replay, step };
  };
  const netted = real.filter((r) => r.run.name.startsWith("netted") && r.run.rounds[0]?.settleTx).sort((a, b) => byLead(a.run, b.run))[0];
  // Every staged cast has a Ben of its own. The three parts are about one of them: the one in the netted round.
  const ben = (r?: Replay) => r?.run.wallets.find((w) => w.label === "Ben")?.address.toLowerCase();
  const same = (test: (s: EvidenceStep) => boolean) => {
    const own = real.filter((r) => ben(netted) && ben(r) === ben(netted));
    return find(test, own) ?? find(test);
  };
  const pay = same((s) => s.kind === "pay" && s.public.to === "Ben" && !!s.disclosedByUs?.payDollarUnits);
  const cash = same((s) => s.kind === "cashOutFinalize" && s.actor === "Ben" && !!s.public.cashOutDollarUnits);
  return pay && netted && cash ? { pay, netted, cash } : null;
}

function Part(p: { n: number; title: string; children: ReactNode; tx: Hash; run: string }) {
  const openCard = useOpenCard();
  return (
    <li className="panel story-part" data-testid={`story-${p.n}`}>
      <h2><span className="num">{p.n}</span> {p.title}</h2>
      {p.children}
      <p className="buttons">
        <button className="quiet" onClick={() => openCard(p.tx)}>What the explorer shows</button>
        <Link to={`/replay/${p.run}`}>The full run</Link>
      </p>
    </li>
  );
}

/** The way on. It names the guest wallet only while that is what a press leads to: some have test BNB, and no other wallet is in use. */
function TryIt() {
  const { signer, guests, fuel } = useSigner();
  const guest = (!signer || signer.kind === "guest") && guests.some((g) => fuel?.guests[g.address] !== false);
  return <p><Link className="button" data-testid="replay-try" to="/app">{guest ? "Now try it with a guest wallet" : "Now try it in the app"}</Link></p>;
}

export function Story({ story: { pay, netted, cash } }: { story: NonNullable<ReturnType<typeof findStory>> }) {
  const { run } = netted;
  const { id, settleTx } = run.rounds[0]!;
  const cast = castFromRuns([run]);
  const ours = Object.entries(cast.disclosed).find(([k]) => k.toLowerCase() === `${run.deployment.pool}:${id}`.toLowerCase())?.[1];
  const others = Object.keys(ours?.joins ?? {}).length;
  const sum = (side: Record<string, string> | undefined) => formatDollars(Object.values(side ?? {}).reduce((t, v) => t + BigInt(v), 0n));
  const seen = useQuery({
    queryKey: ["story-round", run.name, id],
    queryFn: async () => movedVersusSeen(cast, run.deployment, await readRound(pc, run.deployment, id)),
  });
  // No answer from the chain: the figure of the recorded run, called that.
  const wait = useWaiting(seen.isError);
  const silent = wait.late && !seen.data;
  return (
    <>
      <ol className="story" data-testid="replay-story">
        <Part n={1} title={`${pay.step.actor} paid ${pay.step.public.to}`} tx={pay.step.tx as Hash} run={pay.replay.run.name}>
          <p className="story-line"><SealedAmount /> <span>on the explorer</span></p>
          <p>It was <b>{usd(pay.step.disclosedByUs!.payDollarUnits!)}</b>, <span className="disclosed">{CHOSEN}</span>. The money stayed in Venus.</p>
        </Part>
        <Part n={2} title="One round, one deposit" tx={settleTx as Hash} run={run.name}>
          <p className="moved-line" data-testid="story-result">
            {sum(ours?.joins)} in, {sum(ours?.exits)} out, all sealed. <b className="moved-net">Venus saw {seen.data ? formatDollars(seen.data.seenDollarUnits) : formatDollars(BigInt(run.rounds[0]!.net))}.</b>
          </p>
          <p>
            {pay.step.public.to} left with what he was paid while {WORDS[others] ?? others} others added dollars. In and out are{" "}
            <span className="disclosed">amounts we chose (not readable on chain)</span>.{" "}
            {seen.isError || silent ? `The ${formatDollars(BigInt(run.rounds[0]!.net))} is our record of ${run.startedAt.slice(0, 10)}: ${wait.record}.` : !seen.data ? "Reading the round from the chain…" : seen.data.matchesChain ? "They add up to the net that the chain shows." : "They do NOT add up to the net that the chain shows."}
          </p>
          <AloneOrRound id="story-why" heading="h3" more={`Leaving alone, ${pay.step.public.to} would have shown his ${sum(ours?.exits)}.`} />
        </Part>
        <Part n={3} title={`${cash.step.actor} cashed out part`} tx={cash.step.tx as Hash} run={cash.replay.run.name}>
          <p className="moved-line">{usd(cash.step.public.cashOutDollarUnits!)}, in public</p>
          <p>What somebody cashes out, anyone can read. The rest stays sealed.</p>
        </Part>
      </ol>
      <TryIt />
    </>
  );
}
