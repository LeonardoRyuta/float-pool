// The page of one round, as the person whose wallet it is sees it: who is in it, one button, and once it is settled what went in,
// what went out and what Venus saw of it. The sentences are in status.ts; receipts and the rest are on the details page.
import { formatDollars, readRoundTxs, sharesToDollars, venusNet, type Address, type Deployment, type Hash, type PoolView, type RoundView } from "@float/core";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GUEST_ROLE, useCast, useLabel } from "../../app/cast";
import { captureMode, pc } from "../../app/env";
import { paths, roundPath } from "../../app/paths";
import { handlesOf, useMember, usePendingHandles, usePool, useRest, useRound, useRoundTxs, type PendingHandles } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { useSigner } from "../../app/signer";
import { setOwnPending, useOwnPending, type OwnPending } from "../../app/stores";
import { useFloatActions } from "../../app/zama";
import { Reading } from "../../components/Reading";
import { LookUp } from "../../components/RoundPanel";
import { short } from "../../components/Who";
import { Rosette } from "../../skin/marks";
import { Button, Handle, Money, Quiet, Sealed, Sentence, TxLine } from "../../ui";
import { Block } from "../../ui/parts";
import { Asks, AsksToFinish } from "../actions/asks";
import { askForFigures, emptySide, useFigures, useRoundKinds } from "../actions/figures";
import { Progress } from "../actions/parts";
import { usePress } from "../actions/press";
import { useRun, useTask, whyNotOpened } from "../actions/session";
import { NoCompany } from "./company";
import { inFull, plain, useKept, useMoved, useTotalsSealed } from "./details";
import { sits, useOlder, useRoundStatus } from "./facts";
import { finishRound, useUnpaid } from "./finish";
import { OutOfGas } from "./gas";
import { Held, RescuedNote, TakeBack } from "./index";
import { canFinish, Detail, LABEL, useNext } from "./next";
import { useLastRounds } from "./panels";
import { CLOSE, did, FINAL, moving, notAdding, notOnChain, oneSided, PRESS, STUCK, THEN, whose, withVenus, type Status } from "./status";
import "./round.css";

/** Our label without the number of the cast, as on the cover. */
const named = (label: string) => label.replace(/ \(test cast \d+\)$/, "");

/** The parts of a member: from the sealed amounts that wait, which are one question for the whole round, until its own record is read. */
function usePart(d: Deployment, round: RoundView, member: Address, pending: PendingHandles | undefined) {
  const info = useMember(d, round.id, member).data;
  const waits = pending?.[member];
  return { waits, claimed: !!info?.claimed, joined: info?.joined ?? !!waits?.join, left: info?.left ?? !!waits?.exit };
}

/** This wallet's own amounts: sealed until it has opened them. */
function useOwn(d: Deployment, round: RoundView, me: Address | undefined) {
  const getActions = useFloatActions();
  const amounts = useOwnPending(d.pool, round.id, me ?? d.pool);
  const [state, setState] = useState<"sealed" | "decrypting">("sealed");
  const [why, setWhy] = useState("");
  const open = async () => {
    setState("decrypting");
    setWhy("");
    try {
      const of = await handlesOf(d, round.id, me!);
      setOwnPending(d.pool, round.id, me!, await (await getActions())!.pendingAmounts(round.id), of);
    } catch (error) {
      setWhy(whyNotOpened(error, "your amount"));
    }
    setState("sealed");
  };
  return { amounts, state, why, open };
}
type Own = ReturnType<typeof useOwn>;

const dollars = (own: OwnPending, pool: PoolView) => ({ join: own.joinDollarUnits, exit: sharesToDollars(own.exitShareUnits, pool.exchangeRate) });

function MemberRow({ d, round, pool, member, pending, own, kept }: { d: Deployment; round: RoundView; pool: PoolView; member: Address; pending?: PendingHandles; own?: Own; kept?: { join: bigint; exit: bigint } }) {
  const info = useLabel(member);
  const part = usePart(d, round, member, pending);
  const over = round.state === "settled";
  const mine = kept ?? (own?.amounts && !part.claimed ? dollars(own.amounts, pool) : undefined);
  const both = mine && mine.join > 0n && mine.exit > 0n;
  return (
    <li data-testid="member-row" data-member={member}>
      <span className="ui-label">
        <span title={member}>
          <Rosette address={member} small />
          {info ? named(info.label) : own ? "You" : <code>{short(member)}</code>}
          {info && own && ", you"}
        </span>
        <span className="ui-note" data-testid="moving">{over ? did(part) : moving(part)}</span>
        {info?.role === GUEST_ROLE && <span className="ui-note">its key is published</span>}
      </span>
      {!mine && !over && part.waits && <span className="ui-aside"><Handle value={part.waits.join} /> <Handle value={part.waits.exit} /></span>}
      <span className="round-own" data-testid={own ? "own-pending" : undefined}>
        {!mine ? <Sealed size="row" state={own?.state} />
          : both ? <><Money units={mine.join} size="row" mine /> in <Money units={mine.exit} size="row" mine /> out</>
          : <Money units={mine.join || mine.exit} size="row" mine />}
        {own && !mine && !over && !part.claimed && <Quiet onClick={own.open} disabled={own.state === "decrypting"} data-testid="show-mine">{own.why ? "Try again" : "Show mine"}</Quiet>}
      </span>
    </li>
  );
}

/** What the page says first: for a member whose money waits in it which way it goes, for everybody else where the round is. */
function Headline({ d, round, pool, status, pending, own, me }: { d: Deployment; round: RoundView; pool: PoolView; status: Status; pending?: PendingHandles; own: Own; me: Address }) {
  const { joined, left } = usePart(d, round, me, pending);
  if (joined === left || status.busy) return <>{status.headline}</>; // both ways: each amount is in the row
  const mine = own.amounts && dollars(own.amounts, pool);
  return <>You are {moving({ joined, left })} {mine ? <Money units={left ? mine.exit : mine.join} size="figure" mine unit /> : <Sealed size="figure" state={own.state} />}</>;
}

/** Number, state, how many are in it, how many it takes and whose they are. */
function Line({ round, pool, wide }: { round: RoundView; pool: PoolView; wide?: boolean }) {
  const { labels } = useCast();
  const n = round.members.length;
  const ours = whose(round.members.filter((m) => labels[m]).length, n);
  // While this page finishes the round, its run has read more than the last look at the round: the two must not disagree.
  const at = useTask()?.round;
  const state = round.state === "open" && at?.id === round.id && at.step !== "closing" ? "closed" : round.state;
  return (
    <p className={`round-line ${wide ? "ui-wide" : ""}`}>
      <b><span data-testid="round-id">Round {round.id}</span>, <span data-testid="round-state">{round.rescued ? "rescued" : state}</span></b>{" "}
      <span data-testid="round-members">{n} {n === 1 ? "member" : "members"}</span>{" "}
      {state === "open" && <span data-testid="round-needed">{pool.minMembers} needed</span>}{" "}
      {ours && <span data-testid="round-ours">{ours}</span>}
    </p>
  );
}

/** In, out, and what Venus saw. The first two are figures only for a member (`mine`), and only where every amount behind them is known here. Everybody else sees what the chain publishes; what we published stands on the details page. A member's own amount stands in the sentence under the figures, or else in a row of its own (after `children`). One row, whatever the number of members, keeps the page to one screen; all rows are on the details page. */
function Result({ d, round, pool, mine, own, children }: { d: Deployment; round: RoundView; pool: PoolView; mine?: Address; own: Own; children: ReactNode }) {
  const [known] = useRoundKinds(d, [round]);
  const empty = emptySide(known);
  const sums = useMoved(d, round);
  const moved = mine ? sums : null;
  const sealed = useTotalsSealed(d, round, useRest());
  const [looked, setLooked] = useState<Hash>();
  const both = !!known && !empty && !!sealed;
  const net = venusNet(round);
  const shown = both && moved?.fits ? moved : undefined;
  const kept = useKept(d, round);
  const told = moved?.fits && moved.source.ours && !empty && sealed !== false;
  const hash = useRoundTxs(d, round).data?.settleTx ?? looked;
  const side = (name: string, units: bigint | undefined) => (
    <li><span className="ui-label"><span>{name}</span></span>{units === undefined ? <Sealed size="row" /> : <Money units={units} size="row" />}</li>
  );
  return (
    <>
      <ul className="ui-rows ui-sum" data-testid={shown && "moved-vs-seen"}>
        {both && side("in", shown?.came)}
        {both && side("out", shown?.went)}
        <li data-testid="round-net">
          <span className="ui-label"><span>Venus saw</span> <span className="ui-note">{withVenus(net)}</span></span>
          {inFull(net.dollarUnits) === formatDollars(net.dollarUnits)
            ? <Money units={net.dollarUnits} size="total" public />
            : <b className="ui-money ui-figure ui-public" data-money="public">{inFull(net.dollarUnits)}</b>}
        </li>
      </ul>
      {shown && <p data-testid="disclosed-label">{notOnChain(plain(shown.came), plain(shown.went), shown.source)}</p>}
      {moved && !moved.fits && <p data-testid="not-adding">{notAdding(moved.source.read)}</p>}
      {empty && <p data-testid="one-sided">{oneSided(empty, false)}</p>}
      {hash ? <TxLine hash={hash} label="Settled" block={round.settledBlock} />
        : round.settledBlock && (
          <p className="tx-line" data-testid="settled-block">
            <span>Settled</span> <Block n={round.settledBlock} />{" "}
            {PRIVATE && <LookUp label="See the receipt" find={async () => (await readRoundTxs(pc, d, round.id)).settleTx} onFound={setLooked} />}
          </p>
        )}
      {children}
      {mine && kept && !told && <ul className="ui-rows"><MemberRow d={d} round={round} pool={pool} member={mine} own={own} kept={kept} /></ul>}
    </>
  );
}

/** The one button, with what cannot be undone beside it before it is pressed. */
function Press({ d, round, pool, status, mine, wide }: { d: Deployment; round: RoundView; pool: PoolView; status: Status; mine: boolean; wide: boolean }) {
  const { signer, elsewhere } = useSigner();
  const run = useRun();
  const task = useTask();
  const navigate = useNavigate();
  const unpaid = useUnpaid(d, round);
  const [held, setHeld] = useState(false);
  const key = `round-${round.id}`;
  const { phase, action, waited } = status;
  const ready = phase === "ready" && !status.busy && task?.key !== key; // its step takes the place of the sentence
  // The address names the round from the press on, so that it stays this one when the next has opened.
  const stay = () => navigate(roundPath(round.id), { replace: true });
  const finish = () => {
    stay();
    void run(key, "Reading the round", (s) => finishRound(s, round.id));
  };
  /** Too few to close: asked all the same, because somebody may have joined, and then the reason is said with the ways out. */
  const closeOrExplain = () =>
    run(key, "Asking the pool", async (s) => {
      if ((await s.a.canClose()).ok) return stay(), finishRound(s, round.id);
      setHeld(true);
    });
  const payout = round.state === "settled";
  // While we record, whoever settled the round pays everyone out in those seconds.
  const finishable = canFinish(round, pool.minMembers, unpaid) && !(captureMode() && payout);
  const [id, label] = round.state === "open" ? ["close-round", CLOSE] : round.rescueOpen ? ["rescue-round", "Rescue this round"] : ["finish-round", payout ? LABEL.payout : action === "retry" ? LABEL.retry : LABEL.finish];
  const filling = phase === "filling";
  // Another button in the same place, or the same one after a run, is not the one that was being pressed.
  const press = usePress(task || !(filling || finishable) ? null : `${filling}|${label}`, () => (filling ? void closeOrExplain() : finish()));

  if (!signer) {
    if (action !== "wallet") return null;
    return (
      <div className={`buttons ${wide ? "ui-wide" : ""}`}>
        {!elsewhere && <Link className="button" data-testid="round-wallet" to={paths.app}>Choose a wallet</Link>}
        {ready && <p className="beside" data-testid="round-status"><b>{FINAL}</b><br />{waited} {PRESS}</p>}
      </div>
    );
  }
  if (filling) {
    if (!mine) return null;
    if (held) return <Held d={d} round={round} />;
    return (
      <>
        <div className="buttons">
          <Button data-testid="close-round" {...press} disabled={!!task}>{CLOSE}</Button>
        </div>
        <TakeBack round={round} quiet />
        <Progress of={key} />
      </>
    );
  }
  return (
    <>
      {finishable && (
        <div className={`buttons ${wide ? "ui-wide" : ""}`}>
          <Button main={!payout} data-testid={id} {...press} disabled={!!task}>{label}</Button>
          {ready && <p className="beside" data-testid="round-status"><b>{FINAL}</b><br />{THEN} {waited}</p>}
        </div>
      )}
      {finishable && !task && <AsksToFinish round={round} unpaid={unpaid} />}
      <Progress of={key} />
    </>
  );
}

/** The other rounds one may be looking for: the open one, the one before it, and older ones with somebody's money still in them. */
function Others({ d, shown }: { d: Deployment; shown: number }) {
  const { current, previous } = useLastRounds(d);
  const older = useOlder(d) ?? [];
  const rounds = [current, previous, ...older.map((o) => o.round)].filter((r): r is RoundView => !!r && r.id !== shown);
  return <>{rounds.map((r) => <Link key={r.id} data-testid="other-round" to={roundPath(r.id)}>Round {r.id}, {r.rescued ? "rescued" : r.state}</Link>)}</>;
}

function Links({ d, shown, children }: { d: Deployment; shown: number; children?: ReactNode }) {
  return <div className="round-links ui-wide">{children}<Others d={d} shown={shown} /></div>;
}

function One({ d, round, pool, status, also }: { d: Deployment; round: RoundView; pool: PoolView; status: Status; also?: string }) {
  const { signer } = useSigner();
  const pending = usePendingHandles(d, round);
  const own = useOwn(d, round, signer?.address);
  const mine = round.members.find((m) => sits(signer?.address, { members: [m] }));
  const { wanted } = useFigures();
  const { phase } = status;
  const ready = phase === "ready" && !status.busy;
  const settled = round.state === "settled";
  const over = settled || !!round.rescued;
  // With more rows, or a notice below them, the page scrolls at 1080 px, and they would pass through the corner of the camera.
  const wide = !over && phase !== "filling" && round.members.length <= 4;
  return (
    <div className="round round-page ui-wide" data-testid="round-page" data-phase={phase}>
      <div className="round-top">
        <Sentence>
          <span data-testid="round-headline">
            {mine && round.state === "open" ? <Headline d={d} round={round} pool={pool} status={status} pending={pending} own={own} me={mine} /> : status.headline}
          </span>
        </Sentence>{" "}
        {/* Of a round that can close it stands beside the button. */}
        {ready ? also && <p data-testid="round-also">{also}</p> : (status.detail || also) && <p data-testid="round-status"><Detail status={status} also={also} /></p>}
        {own.why && <p className="warn" role="alert" data-testid="show-mine-failed">{own.why}</p>}
      </div>
      {settled && <Result d={d} round={round} pool={pool} mine={mine} own={own}><Line round={round} pool={pool} wide={wide} /></Result>}
      {round.rescued && <RescuedNote />}
      {!settled && <Line round={round} pool={pool} wide={wide} />}
      {!over && round.members.length > 0 && (
        <ul className={`ui-rows ${wide ? "ui-wide" : ""}`}>
          {round.members.map((m) => <MemberRow key={m} d={d} round={round} pool={pool} member={m} pending={pending} own={m === mine ? own : undefined} />)}
        </ul>
      )}
      {mine && !over && !own.amounts && <Asks opens={["pool"]} />}
      <Press d={d} round={round} pool={pool} status={status} mine={!!mine} wide={wide} />
      <Links d={d} shown={round.id}>
        {signer && status.action === "balance" && !wanted && <Link data-testid="next-balance" to={paths.wallet} onClick={() => askForFigures(signer.address)}>Open my balance</Link>}
        {ready && mine && <TakeBack round={round} quiet />}
        {round.members.length > 0 && <Link data-testid="round-details" to={roundPath(round.id, true)}>{status.stuck ? `Receipts, and ${STUCK[0]!.toLowerCase()}${STUCK.slice(1)}` : "Receipts and sealed totals"}</Link>}
        {signer && round.state === "open" && <><Link to={paths.add}>Put money in</Link><Link to={paths.takeOut}>Take out</Link></>}
      </Links>
      {phase === "filling" && <NoCompany d={d} />}
      {(phase === "filling" || signer?.kind === "guest") && !over && <OutOfGas />}
    </div>
  );
}

/** One round, as long as the pool has it. */
export function RoundById({ d, id, also }: { d: Deployment; id: number; also?: string }) {
  const pool = usePool(d).data;
  const round = useRound(d, pool && id <= pool.currentRound ? id : undefined).data;
  const status = useRoundStatus(d, round);
  if (pool && id > pool.currentRound)
    return <div className="round-page"><Sentence>Round {id} does not exist</Sentence><Links d={d} shown={id} /></div>;
  if (!pool || !round || !status) return <p><Reading /></p>;
  return <One key={id} d={d} round={round} pool={pool} status={status} also={also} />;
}

/**
 * Without a number in the address: the round that comes first for this visitor (pickRound of status.ts), otherwise the one before
 * while it waits, otherwise the open one. Picked once, when everything it depends on is read, and kept: what is on the page must
 * not be another round a moment before somebody presses. Only a result that was old news already gives way: nothing can be
 * pressed there, and the reading of a round this wallet has just gone into may come seconds later.
 */
export function FirstRound({ d }: { d: Deployment }) {
  const { signer } = useSigner();
  const { pool, current, previous, previousOver } = useLastRounds(d);
  const next = useNext(d);
  const { handles } = useFigures();
  const known = !!useOlder(d) && !!current && (pool?.currentRound === 1 || !!previous) && (!signer || !!handles);
  const paid = useUnpaid(d, previous) !== undefined || previous?.state === "open" || !previous;
  const [picked, setPicked] = useState<{ id: number; old: boolean }>();
  if (known && paid && (!picked || picked.old)) {
    const id = next?.round.id ?? (previousOver || !previous ? current.id : previous.id);
    if (id !== picked?.id) setPicked({ id, old: !!next && ["paid", "rescued"].includes(next.status.phase) });
  }
  if (!picked) return <p><Reading /></p>;
  return <RoundById d={d} id={picked.id} also={next?.round.id === picked.id ? next.also : undefined} />;
}
