// Which round comes first, and on /app the box with the one thing to do next about it, always in view there. The page of a
// round (page.tsx) has its own button, and every other page a line that leads to it (reminder.tsx).
import type { Address, Deployment, RoundView } from "@float/core";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { captureMode } from "../../app/env";
import { paths } from "../../app/paths";
import { usePool, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Fold } from "../../components/Fold";
import { AsksToFinish, AsksToShow } from "../actions/asks";
import { askForFigures, useFigures } from "../actions/figures";
import { Progress } from "../actions/parts";
import { useRun, useTask, useTaskError } from "../actions/session";
import { useBorrowedSeat, useCompany, useNewGuest } from "./company";
import { sits as has, useOlder, useRoundStatus, type Judged } from "./facts";
import { finishRound, useUnpaid } from "./finish";
import { pickRound, STUCK, type Status } from "./status";

export const canFinish = (round: RoundView, minMembers: number, unpaid: Address[] | undefined) =>
  round.state === "open" ? round.members.length >= minMembers : !round.rescued && (round.state === "closed" || !!unpaid?.length);

function useLastTwo(d: Deployment | null) {
  const id = usePool(d).data?.currentRound;
  const current = useRound(d, id).data;
  const previous = useRound(d, id && id > 1 ? id - 1 : undefined).data;
  return { current, previous, unpaid: useUnpaid(d, previous), id };
}

/** The rounds that hold money of this wallet right now: it is in neither of its two balances. */
export function useWaitingRounds(d: Deployment | null, who: Address | undefined): number[] {
  const { current, previous, unpaid } = useLastTwo(d);
  const older = (useOlder(d) ?? []).filter((r) => has(who, { members: r.unpaid! }));
  const waits = previous && (previous.state === "open" ? has(who, previous) : has(who, { members: unpaid ?? [] }));
  return [...older.map((r) => r.id).sort((a, b) => a - b), ...(waits ? [previous.id] : []), ...(has(who, current) ? [current!.id] : [])];
}

type Next = Judged & { also: string };

/** The round this visitor should look at first: pickRound of status.ts, given what is on the chain. */
export function useNext(d: Deployment | null): Next | null {
  const { signer } = useSigner();
  const { current, previous, unpaid } = useLastTwo(d);
  const { wanted, handles } = useFigures();
  const older = useOlder(d) ?? [];
  const [now, before] = [useRoundStatus(d, current), useRoundStatus(d, previous)];
  const me = useBorrowedSeat() ? undefined : signer?.address;
  // An earlier visitor may have left this guest wallet in a round. That is on the round's own card, and not this visitor's next step.
  const newGuest = useNewGuest();
  const rounds: Judged[] = [
    ...older,
    ...(previous && before ? [{ id: previous.id, round: previous, unpaid, status: before, mine: has(me, previous), owed: before.phase !== "paid" && has(me, previous.state === "settled" ? { members: unpaid ?? [] } : previous), result: previous.state === "settled" && !wanted && !!handles }] : []),
    ...(current && now ? [{ id: current.id, round: current, status: now, mine: has(me, current), owed: has(me, current), current: true }] : []),
  ];
  const pick = pickRound(rounds, !!signer?.paid || captureMode());
  const next = pick && { ...rounds.find((r) => r.id === pick.id)!, also: pick.also };
  return newGuest && !next?.status.busy ? null : next; // their first step is to pay
}

export const Detail = ({ status: s, also }: { status: Status; also?: string }) => (
  <>
    {s.detail}
    {s.slow && <>{" "}<span data-testid="slow-state">{s.slow}</span></>}
    {also && <>{" "}{also}</>}
  </>
);

const Stuck = ({ status: { stuck }, open }: { status: Status; open?: boolean }) => (stuck ? <Fold title={STUCK} id="if-stuck" open={open}><p>{stuck}</p></Fold> : null);

/** The sentence of status.ts about one round. `open`: with what is folded away elsewhere. */
export function StatusText({ status, also, open }: { status: Status; also?: string; open?: boolean }) {
  return (
    <div className="round-says">
      <p data-testid="round-status" data-phase={status.phase}><b>{status.headline}</b> <Detail status={status} also={also} /></p>
      <Stuck status={status} open={open} />
    </div>
  );
}

/** The most the strip may cover at the top of the window, in px. styles.css keeps it below this. */
const STRIP = 72;

/**
 * Its headline and button. Once the box they stand in is scrolled away they stay at the top of the window, without the
 * sentence, which stays where it is on the page. Never over a field: while one is up there, the strip is not.
 */
function Strip({ stays, children }: { stays: boolean; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    if (!stays) return setAt(null);
    const look = () => {
      const { top, height } = place.current!.getBoundingClientRect();
      const { left, width } = place.current!.closest(".next")!.getBoundingClientRect();
      const field = [...document.querySelectorAll(".you .field input")].some((e) => {
        const r = e.getBoundingClientRect();
        return r.height > 0 && r.top < STRIP && r.bottom > 0;
      });
      // 10 px is where it stands once it stays, so nothing jumps. Its place on the page keeps its height.
      setAt((was) => (top >= 10 || field ? null : was?.left === left && was.width === width ? was : { left, width, height: was?.height ?? height }));
    };
    look();
    const resized = new ResizeObserver(look); // another form, or something new above it
    resized.observe(document.body);
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => {
      resized.disconnect();
      removeEventListener("scroll", look);
      removeEventListener("resize", look);
    };
  }, [stays]);
  return (
    <div ref={place} style={at ? { height: at.height } : undefined}>
      <div className={`next-strip ${at ? "next-stays" : ""}`} style={at ? { left: at.left, width: at.width } : undefined}>{children}</div>
    </div>
  );
}

export const LABEL = { finish: "Finish this round", retry: "Try to settle it again", payout: "Pay out this round" } as const;

export function NextStep({ d }: { d: Deployment }) {
  const next = useNext(d);
  const { signer } = useSigner();
  const lonely = useCompany(d);
  const run = useRun();
  const task = useTask();
  const box = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const pressed = useRef(false);
  const failed = useTaskError(`round-${next?.round.id}`);
  // The button can be pressed from further down, and why it failed is said in the box.
  useEffect(() => {
    if (failed && pressed.current) box.current?.scrollIntoView({ block: "nearest" });
    if (failed) pressed.current = false;
  }, [failed]);
  if (!next) return null;
  const { round, unpaid, status, mine, also } = next;
  const { action, phase } = status;
  const key = `round-${round.id}`;
  const payout = action === "payout";
  // While we record, our keeper pays everyone out in those seconds.
  const pressable = signer && (payout ? !captureMode() || status.busy : action === "finish" || action === "retry" || action === "rescue");
  // The main thing for a member; for somebody else only while they could not start a round of their own.
  const main = !payout && (mine || (!!lonely && lonely.state !== "enough"));
  return (
    <section className="next" data-testid="next-step" aria-live="polite" ref={box}>
      <div data-testid="round-status" data-phase={phase}>
        {/* With nothing left for the member to do it scrolls away. In a recording nothing stays. */}
        <Strip stays={!payout && !captureMode()}>
          {/* The button is before the headline here and after it on screen, so that the headline and its sentence are read as one. */}
          {pressable && (
            <button
              className={main ? "button" : "button secondary"} data-testid="next-finish" disabled={!!task}
              onClick={() => {
                pressed.current = true;
                void run(key, "Reading the round", (s) => finishRound(s, round.id));
              }}
            >
              {action === "rescue" ? `Rescue round ${round.id}` : LABEL[action as keyof typeof LABEL]}
            </button>
          )}
          {phase === "filling" && (
            <button className="button secondary" data-testid="next-see" onClick={() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth", block: "center" })}>
              See the round
            </button>
          )}
          {action === "balance" && signer && (
            <button
              className="button" data-testid="next-balance"
              onClick={() => {
                askForFigures(signer.address);
                const balance = document.getElementById("balance");
                if (balance) balance.scrollIntoView({ behavior: "smooth", block: "center" });
                else navigate(paths.wallet); // a page without the balance on it
              }}
            >
              Open my balance
            </button>
          )}
          <b className="next-headline">{status.headline}</b>
        </Strip>{" "}
        {(status.detail || also) && <p className="next-detail"><Detail status={status} also={also} /></p>}
      </div>
      <Stuck status={status} />
      {pressable && !task && <AsksToFinish round={round} unpaid={unpaid} />}
      {action === "balance" && <AsksToShow />}
      <Progress of={key} />
    </section>
  );
}
