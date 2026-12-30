// /replay: recorded real runs, each step re-checked against the chain. No wallet, no signer.
import { formatDollars, RAW_PER_DOLLAR_UNIT, txUrl } from "@float/core";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { byLead, useSeen } from "../../app/cast";
import { LOCAL } from "../../app/env";
import { Fold } from "../../components/Fold";
import { detailsOf, FIXTURE_LABEL, hasOutsiders, isMain, outsideRound, plainWords, replays, resultOf, storyOf, titleOf, type Replay } from "./data";
import { Observer } from "./Observer";
import { Step, stepQuery } from "./Step";
import { findStory, Story } from "./Story";
import { Sums } from "./Sums";
import { Technical } from "./Technical";
import { Page } from "../../ui";
import "./replay.css";

function Tally({ replay }: { replay: Replay }) {
  const sent = replay.run.steps.filter((s) => s.tx);
  const checks = useQueries({ queries: sent.map((s) => stepQuery(replay, s)) });
  const count = (r: string) => checks.filter((c) => c.data?.result === r).length;
  const waiting = checks.filter((c) => !c.data && !c.isError).length;
  return (
    <p className="tally" data-testid="replay-tally">
      {sent.length} recorded transactions: {count("pass")} agree with {replay.fixture ? "the test stub" : "the chain"}, {count("fail")} contradict the file,{" "}
      {count("not-rechecked") + checks.filter((c) => c.isError).length} not re-checked
      {waiting > 0 && `, ${waiting} still being fetched`}.
    </p>
  );
}

/** `told`: the story above has already said what happened, so only the evidence is left, folded. */
function Run({ replay, told }: { replay: Replay; told: boolean }) {
  const { run, fixture } = replay;
  const outsiders = hasOutsiders(run);
  const [disclosed, setDisclosed] = useState(!fixture && run.name.startsWith("netted"));
  const redeemed = run.rounds.find((r) => r.direction === "redeem" && r.venusAmountRaw);
  const paidOut = redeemed && formatDollars(BigInt(redeemed.venusAmountRaw!) / RAW_PER_DOLLAR_UNIT);
  const steps = (
    <>
      {run.steps.some((s) => s.disclosedByUs) && <Sums replay={replay} on={disclosed} toggle={() => setDisclosed(!disclosed)} />}
      <ol className="replay-steps">
        {run.steps.map((s) => <Step key={s.n} replay={replay} step={s} disclosed={disclosed} />)}
      </ol>
    </>
  );
  return (
    <>
      <h2 className="run-title">{told ? `The evidence for part 2: ${titleOf(run)}` : titleOf(run)}</h2>
      {!told && resultOf(run) && <p className="run-result" data-testid="run-result">{resultOf(run)}</p>}
      {(!told || outsiders) && storyOf(run) && (
        <p className="run-story" data-testid="run-story">{outsiders ? <span data-testid="outsiders-label">{storyOf(run)}</span> : storyOf(run)}</p>
      )}
      <p>
        {!outsiders && <><span data-testid="ours-label">All wallets in this run are ours (test wallets).</span>{" "}</>}Recorded {run.startedAt.slice(0, 10)} on{" "}
        {fixture ? "no chain: invented test data" : "BSC testnet"}.
      </p>
      {run.notes && <p className="step-note">{plainWords(run.notes)}</p>}
      <Tally replay={replay} />
      {told ? <Fold title="Every step of this round, and whether the chain agrees" id="replay-evidence">{steps}</Fold> : steps}
      <Fold title="For auditors: the script's own checks, what an observer can work out, and the sealed totals" id="replay-audit">
        <p className="empty">Pool <code>{run.deployment.pool}</code> ({run.deployment.label}). Run file: evidence/runs/{run.name}.json.</p>
        {run.checks.length > 0 && (
          <section className="panel">
            <h2>What the script checked when it ran</h2>
            {!outsiders && <p className="empty">These lines name amounts of our own wallets. Nobody can read them on chain.</p>}
            <ul>
              {run.checks.map((c) => (
                <li key={c.name}>
                  {c.pass ? "Passed" : "FAILED"}: {plainWords(c.name)}. {plainWords(c.detail)}
                  {/* The recorded line is evidence and stays; its last figure was converted at the wrong rate. */}
                  {/Venus saw/.test(c.detail) && paidOut && ` (The script worked its last figure out at the rate members are paid at. Venus paid ${paidOut} U: see the receipt.)`}
                </li>
              ))}
            </ul>
          </section>
        )}
        <Observer replay={replay} />
        <Technical replay={replay} />
      </Fold>
      {!fixture && !LOCAL && run.rounds.map((r) => r.settleTx && (
        <p key={r.id}><a href={txUrl(r.settleTx)} target="_blank" rel="noreferrer">Round {r.id} settlement on BscScan</a></p>
      ))}
    </>
  );
}

/** Home's one line about the round of people we asked. Nothing until its run file exists. */
export function OutsideRoundLine() {
  const found = outsideRound(replays());
  useSeen(found ? false : undefined); // so the top bar does not call every wallet on this page ours
  if (!found) return null;
  const { replay: { run, fixture }, round } = found;
  const day = new Date(run.startedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <p data-testid="outside-line">
      Round {round.id}, {day}: {round.members.length} members, people we asked. We sent them test BNB. We do not know their amounts.{" "}
      <Link to={`/replay/${run.name}`}>Check the round against the chain</Link>
      {fixture && <> <span className="fixture-tag">{FIXTURE_LABEL}</span></>}
    </p>
  );
}

function RunLink({ replay: { run, fixture }, here }: { replay: Replay; here: boolean }) {
  return (
    <Link data-testid="replay-run" aria-current={here ? "page" : undefined} to={`/replay/${encodeURIComponent(run.name)}`}>
      {titleOf(run)}
      <span className="run-details">{detailsOf(run)}</span>
      {fixture && <span className="fixture-tag">{FIXTURE_LABEL}</span>}
    </Link>
  );
}

function RunList({ all, chosen }: { all: Replay[]; chosen?: Replay }) {
  const link = (r: Replay) => <RunLink key={`${r.fixture}-${r.run.name}`} replay={r} here={chosen?.run.name === r.run.name && chosen.fixture === r.fixture} />;
  const [main, rest] = [all.filter(isMain), all.filter((r) => !isMain(r))];
  return (
    <nav className="runs" aria-label="All recorded runs">
      <h2>All recorded runs</h2>
      <div className="run-list">{main.map(link)}</div>
      {rest.length > 0 && <Fold title={`${rest.length} more: ${main.length ? "first rounds, single payments and exits" : "every run"}`} id="more-runs"><div className="run-list">{rest.map(link)}</div></Fold>}
    </nav>
  );
}

export function ReplayPage() {
  const { name } = useParams();
  const all = replays();
  const story = name ? null : findStory(all);
  // The netted round is the one to see first; a fixture is never chosen over a real run.
  const real = all.filter((r) => !r.fixture);
  const chosen = name ? all.find((r) => r.run.name === name) : (real.filter((r) => r.run.name.startsWith("netted")).sort((a, b) => byLead(a.run, b.run))[0] ?? real[0] ?? all[0]);
  return (
    <Page cover="slim">
    <div className="replay">
      {chosen?.fixture && (
        <p className="fixture-banner" role="note" data-testid="replay-fixture-label">
          {FIXTURE_LABEL}. Invented test data: no transaction was sent, and the ticks below come from the test harness.
        </p>
      )}
      <h1>{chosen?.fixture ? "Replay a test fixture" : all.length === 0 ? "No round to replay" : story ? "A real round, start to finish" : "Replay a real round"}</h1>
      {all.length > 0 && (
        <p>
          {chosen?.fixture
            ? "No wallet needed. These transactions never happened: the test harness answers in place of the chain."
            : story
              ? "Three moments from our recorded runs on BSC testnet, made with wallets of ours. No wallet needed."
              : "No wallet needed. This page asks the chain for each recorded transaction and compares the answer with the file."}
        </p>
      )}
      {all.length === 0 && (
        <p data-testid="replay-empty">
          {LOCAL
            ? "This is the local mock build. Recorded rounds are on BSC testnet, so there is nothing to replay here."
            : "No round has been recorded on the testnet yet, so there is nothing to replay."}{" "}
          <Link to="/app">Try the app instead</Link>.
        </p>
      )}
      {story && <Story story={story} />}
      {name && !chosen && <p>There is no recorded run called {name}.</p>}
      {chosen && <Run key={`${chosen.fixture}-${chosen.run.name}`} replay={chosen} told={!!story} />}
      {all.length > 0 && <RunList all={all} chosen={chosen} />}
    </div>
    </Page>
  );
}
