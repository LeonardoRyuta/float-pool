// What a member can do: add to the pool, pay, leave, cash out, one form at a time. Paying, leaving and cashing out appear
// once there is a balance to do it with.
import { formatDollars, HOUSE_RANGES, sharesToDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getAddress, isAddress, zeroAddress } from "viem";
import { useOpenCard } from "../../app/card";
import { useCast } from "../../app/cast";
import { LEAVING_NEEDS } from "../../app/copy";
import { captureMode, shownDeployment } from "../../app/env";
import { Fold } from "../../components/Fold";
import { usePool, usePublicFacts, useRound } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { useActivity } from "../../app/stores";
import { short } from "../../components/Who";
import "./actions.css";
import { useCompany, useReplayFirst } from "../round/company";
import { useRoundStatus } from "../round/facts";
import { joinNote } from "../round/status";
import { Asks, AsksToAdd, AsksToShow } from "./asks";
import { askForFigures, houseOf, isZero, useFigures } from "./figures";
import { useRecord } from "./member";
import { addToPool, cashOut, finishUnfinished, fit, leave, parseDollars, pay } from "./money";
import { AmountField, Move, Progress } from "./parts";
import { LeaveInPublic, RevealWarning, useRevealRisk } from "./reveal";
import { useRun, useTask } from "./session";

const WRAP = 1_000_000_000n; // every wallet makes the same 1,000 private, so that amount says nothing about the join

/** `start`: a visitor who has just taken a guest wallet, so the form comes filled in. */
function Add({ d, me, primary, start, canPay }: { d: Deployment; me: Address; primary: boolean; start: boolean; canPay: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const cast = useCast();
  const guest = useSigner().signer?.kind === "guest";
  const facts = usePublicFacts(d, me).data!;
  const { figures } = useFigures();
  const company = useCompany(d);
  const alone = !!company && company.state !== "enough" && !company.justIn;
  const open = useRound(d, usePool(d).data?.currentRound).data;
  const status = useRoundStatus(d, open);
  const note = status && joinNote(status, !canPay);
  const [text, setText] = useState(start ? "100" : "");
  const [done, setDone] = useState<{ amount: string | null; round: number } | null>(null);
  // True only while the money waits in the round it joined: not after a take-back, a rescue or the settlement.
  const joined = useRound(d, done?.round).data;
  const waits = joined && joined.state !== "settled" && !joined.rescued && joined.members.includes(me);
  const houseThere = houseOf(cast).filter((h) => joined?.members.includes(h)).length;
  const units = parseDollars(text);
  const first = facts.madePrivate === 0n;
  const tooMuch =
    units &&
    (units === facts.madePrivate || units >= (first ? WRAP : facts.madePrivate + (facts.publicDollars >= WRAP ? WRAP : 0n))
      ? `What you make private (${formatDollars(first ? WRAP : facts.madePrivate)}) is public. Joining with all of it would show anyone your amount. Choose less.`
      : figures && units > figures.privateDollarUnits && facts.publicDollars < WRAP &&
        `You have ${formatDollars(figures.privateDollarUnits)} private dollars. Choose that or less.`);
  // The core library refuses the whole wrapped total. The rest of it, after an earlier join, is a weaker giveaway.
  const all = units && !tooMuch && figures && units >= figures.privateDollarUnits && figures.privateDollarUnits > 0n;
  const large = units && houseOf(cast).length > 0 && units > 2n * HOUSE_RANGES.joinMax;

  return (
    <Move
      title="Add to the pool"
      onSubmit={async () => {
        if (!units || tooMuch) return;
        setDone(null);
        const doing = first ? "Making 1,000 dollars private" : "Checking your private dollars";
        let joined: Awaited<ReturnType<typeof addToPool>> | undefined;
        if (await run("add", doing, async (s) => { joined = await addToPool(s, units); })) {
          setDone({ amount: joined!.arrived === null ? null : formatDollars(joined!.arrived), round: joined!.round });
          setText("");
        }
      }}
    >
      {start && !done && note && (
        <p data-testid="first-step">
          {alone
            ? <><b>A join would only wait right now:</b> the open round has too few members to finish. {canPay && 'Paying needs no round: press "Pay someone".'}</>
            : <><b>{note.lead}</b> {note.text}</>}
        </p>
      )}
      <AmountField id="add-to-pool-amount" label="Amount" value={text} onChange={setText} />
      {first && <p className="hint">Your wallet makes 1,000 private first (that figure is public), then joins with this amount, sealed.</p>}
      {tooMuch && <p className="warn" role="alert" data-testid="add-refused">{tooMuch}</p>}
      {!first && (
        <p className="hint">You made {formatDollars(facts.madePrivate)} private, and that figure is public. Do not join with all of it.</p>
      )}
      {all && (
        <p className="warn" data-testid="whole-amount-warning">
          This is all the private money you have left. Someone who knows what you joined with before can subtract it from the public figure.
        </p>
      )}
      {large && (
        <p className="warn" data-testid="large-amount-warning">
          This is large next to the house wallets ({formatDollars(HOUSE_RANGES.joinMin)} to {formatDollars(HOUSE_RANGES.joinMax)} each).
          From the round's net an outsider can tell roughly how much it is.
        </p>
      )}
      <p className="hint" data-testid="venus-risk">The pool lends your money out on Venus. A loss there is a loss for every member.</p>
      <AsksToAdd d={d} me={me} wraps={first || (figures ? !!units && units > figures.privateDollarUnits : undefined)} />
      <button className={`button ${primary ? "" : "secondary"}`} data-testid="add-to-pool" disabled={!units || !!tooMuch || busy}>Add to the pool</button>
      <Progress of="add" />
      {done && waits && (
        <p className="done" data-testid="added">
          {guest
            ? `${done.amount ? `Your ${done.amount}` : "What you joined with"} is sealed on the explorer, but this guest wallet is ours and we hand its key to visitors, so anyone with it can open the amount.`
            : `${done.amount ? `Your ${done.amount}` : "What you joined with"} is hidden from outsiders.`}
          {houseThere > 0 && ` We run the house wallets in this round${houseThere === joined.members.length - 1 ? ", so we can work it out" : ""}.`}
        </p>
      )}
    </Move>
  );
}

/** `start`: as in `Add`. Paying another guest keeps the money among the guest wallets, for the next visitor. */
function Pay({ d, me, worth, start }: { d: Deployment; me: Address; worth?: bigint; start: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const openCard = useOpenCard();
  const cast = useCast();
  const { signer, guests, guestTab } = useSigner();
  const { payments } = useRecord(d.pool, me);
  const at = guests.findIndex((g) => g.address.toLowerCase() === me.toLowerCase());
  const nextGuest = signer?.kind === "guest" && guests.length > 1 ? guests[(at + 1) % guests.length]!.address : "";
  const [typed, setTo] = useState<string | null>(null);
  const to = typed ?? (start ? nextGuest : ""); // after a reload the list of guest wallets comes later than this form
  const [text, setText] = useState(start ? "10" : "");
  const [sent, setSent] = useState<Hash | null>(null);
  const units = parseDollars(text);
  const address = to.trim();
  // Money sent to any of these would be lost or refused (contracts/LIMITS.md, item 7).
  const contract = [d.pool, d.shares, d.dollars, d.underlying, d.vToken, zeroAddress].some((a) => a.toLowerCase() === address.toLowerCase());
  const badAddress =
    address !== "" &&
    (!isAddress(address, { strict: false }) ? "That is not a complete address: it should be 0x and 40 more characters." : !isAddress(address) ? "This address has a typo: its capital letters do not match the rest. Copy it again." : address.toLowerCase() === me.toLowerCase() ? "That is your own address." : contract && "That is not a person's wallet: it is a contract of Float, Venus or the test dollar, or the empty address. Money sent there is lost.");
  const amount = units && fit(units, worth);
  const tooMuch = amount && worth !== undefined && amount > worth && `Your pool balance is ${formatDollars(worth)}. Nothing was sent.`;
  const last = payments.find((p) => p.hash === sent);
  const paid = last && !busy && last.moved !== "0" ? last : undefined;
  const askWho = !!paid && !captureMode(); // the recording has an order of clicks of its own
  // The result makes the form longer. Once for each payment, so that nothing pulls the page back later.
  const whoButton = useRef<HTMLButtonElement>(null);
  const shownFor = useRef<Hash | null>(null);
  useEffect(() => {
    if (!askWho || shownFor.current === sent) return;
    shownFor.current = sent;
    whoButton.current?.scrollIntoView({ block: "nearest" });
  }, [askWho, sent]);
  const name = isAddress(address) && cast.labels[getAddress(address)]?.label;

  return (
    <Move
      title="Pay someone"
      onSubmit={async () => {
        if (!amount || tooMuch || badAddress || !address) return;
        setSent(null);
        // Two units short of everything: the core library rounds a payment up to the next share unit.
        const value = amount === worth ? amount - 2n : amount;
        if (await run("pay", "Checking your pool balance", (s) => pay(s, getAddress(address), value, setSent))) setText("");
      }}
    >
      {start && !sent && (
        <p className="hint" data-testid="pay-first">Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent.</p>
      )}
      <label className="field">
        <span>To{name && `: ${name}`}</span>
        <input data-testid="pay-to" value={to} placeholder="0x…" autoComplete="off" spellCheck={false} onChange={(e) => setTo(e.target.value)} />
      </label>
      {nextGuest && address !== nextGuest && (
        <button type="button" className="quiet" data-testid="pay-another-guest" onClick={() => setTo(nextGuest)}>Pay another guest wallet</button>
      )}
      <AmountField id="pay-amount" label="Amount" value={text} onChange={setText} />
      {badAddress && <p className="warn" role="alert">{badAddress}</p>}
      {tooMuch && <p className="warn" role="alert" data-testid="pay-refused">{tooMuch}</p>}
      <Asks tx={1} opens={["shares"]} />
      <button className={`button ${askWho ? "secondary" : ""}`} data-testid="pay" disabled={!amount || !!tooMuch || !address || !!badAddress || busy}>Pay</button>
      <Progress of="pay" />
      {paid && (
        <p className="done">
          <span data-testid="sent-amount">
            {paid.moved ? `Sent ${formatDollars(BigInt(paid.moved))} U` : "Payment sent"} to {cast.labels[paid.to]?.label ?? short(paid.to)}
          </span>.{" "}
          {!paid.moved && "Its amount could not be read back yet: check it in your payments below. "}
          The amount is sealed on the explorer.{" "}
          <button type="button" className="quiet" onClick={() => openCard(paid.hash)}>What the explorer shows</button>
          {guestTab(paid.to) && <>{" "}<a href={guestTab(paid.to)} target="_blank" rel="noopener" data-testid="see-as-payee">See it as the person you paid</a></>}
        </p>
      )}
      {askWho && <button ref={whoButton} type="button" className="button paid-who" data-testid="paid-who" onClick={() => openCard(paid!.hash, true)}>Who can open this?</button>}
    </Move>
  );
}

function Leave({ worth, waiting }: { worth?: bigint; waiting: boolean }) {
  const run = useRun();
  const busy = !!useTask();
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const typed = parseDollars(text);
  const units = typed && fit(typed, worth);
  const unclear = text.trim() !== "" && !units;
  const tooMuch = units && worth !== undefined && units > worth && `Your pool balance is ${formatDollars(worth)}. Nothing was sent.`;
  const empty = worth === 0n;
  return (
    <Move
      title="Leave the pool"
      onSubmit={async () => {
        if (unclear || tooMuch || empty) return;
        setDone(false);
        if (await run("leave", "Checking your pool balance", (s) => leave(s, units))) {
          setDone(true);
          setText("");
        }
      }}
    >
      <AmountField id="leave-amount" label="Amount, or leave empty for everything" value={text} placeholder="everything" onChange={setText} />
      {tooMuch && <p className="warn" role="alert" data-testid="leave-refused">{tooMuch}</p>}
      <Asks tx={1} opens={["shares", "pool"]} />
      <button className="button secondary" data-testid="leave-all" disabled={busy || unclear || !!tooMuch || empty}>Leave the pool</button>
      <Progress of="leave" />
      {done && waiting && <p className="done" data-testid="leaving">You are in the round, sealed. Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in.</p>}
      <p className="hint">No need to wait for other members or us: alone it is public. {LEAVING_NEEDS}</p>
      <LeaveInPublic quiet amount={units} disabled={unclear || !!tooMuch || empty} />
    </Move>
  );
}

function CashOut({ d, me, balance }: { d: Deployment; me: Address; balance?: bigint }) {
  const run = useRun();
  const busy = !!useTask();
  const [text, setText] = useState("");
  const [armed, setArmed] = useState<bigint | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const typed = parseDollars(text);
  const units = typed && fit(typed, balance);
  const risks = useRevealRisk(units, "private");
  const { wanted } = useFigures();
  const tooMuch = units && balance !== undefined && units > balance && `You have ${formatDollars(balance)} private dollars. Nothing was sent.`;
  const flagged = !!risks?.length && !tooMuch;
  const earlier = !!useRecord(d.pool, me).unfinished && !busy; // its button is above the forms
  const change = (value: string) => {
    setText(value);
    setArmed(null);
    if (value) setDone(null);
  };

  return (
    <Move
      title="Cash out"
      onSubmit={async () => {
        if (!units || tooMuch || !risks) return;
        if (flagged && armed !== units) return setArmed(units);
        let arrived: bigint | null = null;
        if (await run("cash-out", "Checking your private dollars", async (s) => { arrived = await cashOut(s, units); })) {
          setDone(arrived === null ? null : formatDollars(arrived));
          change("");
        }
      }}
    >
      <AmountField id="cash-out-amount" label="Amount" value={text} onChange={change} describedBy="cash-out-says" />
      {!wanted && (
        <>
          <p className="hint">What a cash-out gives away can only be checked against your own balance.</p>
          <AsksToShow />
          <button type="button" className="button" onClick={() => askForFigures(me)}>Show my balance</button>
        </>
      )}
      {tooMuch && <p className="warn" role="alert" data-testid="cash-out-refused">{tooMuch}</p>}
      {units && !tooMuch && (
        <p id="cash-out-says" className="warn" data-testid="cash-out-warning">Anyone will see {formatDollars(units)} U arrive at your address.</p>
      )}
      {flagged && <RevealWarning risks={risks} onUse={(part) => change(formatDollars(part))} />}
      {wanted && <Asks tx={2} opens={["dollars"]} />}
      <p className="buttons">
        <button className="button secondary" data-testid="cash-out-confirm" disabled={!units || !!tooMuch || !risks || busy || earlier}>
          {units && !risks ? "Reading your balance…" : armed ? "Yes, show it and cash out" : flagged ? "Cash out anyway" : "Cash out"}
        </button>
      </p>
      {earlier && <p className="hint" data-testid="finish-first">Finish the earlier one first: its button is at the top of this box.</p>}
      {armed && <p className="warn">Press once more to go ahead. This cannot be undone.</p>}
      <Progress of="cash-out" />
      {done && <p className="done" data-testid="cashed-out">{done} U arrived at your address, in public.</p>}
      <p className="hint">Private dollars become public dollars in your wallet. Everything you take out is public, and it adds up.</p>
    </Move>
  );
}

/** A cash-out or public exit that stopped half way: closed tab, slow network, refused signature. */
function Unfinished({ d, me }: { d: Deployment; me: Address }) {
  const run = useRun();
  const task = useTask();
  const { unfinished } = useRecord(d.pool, me);
  if (!unfinished || (task && task.key !== "unfinished")) return null;
  return (
    <div className="unfinished" data-testid="unfinished">
      <p>
        Your {unfinished.kind === "cashOut" ? "cash-out" : "exit in public"} is not finished: you asked for{" "}
        {formatDollars(BigInt(unfinished.dollarUnits))} U. The money is yours; the last step is missing.
      </p>
      <Asks tx={unfinished.kind === "cashOut" ? 1 : 2} upTo={unfinished.kind !== "cashOut"} />
      <button className="button" data-testid="finish-exit" disabled={!!task} onClick={() => run("unfinished", "Picking it up", finishUnfinished)}>Finish it</button>
      <Progress of="unfinished" />
    </div>
  );
}

export function ActionsPanel() {
  const d = shownDeployment();
  const { signer } = useSigner();
  const facts = usePublicFacts(d, signer?.address).data;
  const rate = usePool(d).data?.exchangeRate;
  const { handles, figures, updating } = useFigures();
  const [picked, setPicked] = useState<{ me: Address; tab: string } | null>(null);
  const round = useRound(d, usePool(d).data?.currentRound).data;
  const replayFirst = useReplayFirst(d);
  const company = useCompany(d);
  const run = useRun();
  const busy = !!useTask();
  const sent = useActivity(signer?.address).length;
  const begun = useRef<{ me: Address; start: boolean; seated: boolean } | null>(null); // decided once: a form must not change under a result
  if (!d || !signer || !facts || !handles) return null;

  const me = signer.address;
  if (begun.current?.me !== me) {
    if (signer.kind === "guest" && !round) return null;
    // `seated`: another visitor has already put this wallet into the open round, so nothing asks to join it.
    begun.current = { me, start: signer.kind === "guest" && !signer.paid && sent === 0, seated: !!round?.members.some((m) => m.toLowerCase() === me.toLowerCase()) };
  }
  const { start, seated } = begun.current;
  const hasPool = !isZero(handles.share);
  // Nothing made private yet, so adding to the pool starts at the faucet. Someone who was only ever paid may never need it.
  const needsDollars = facts.publicDollars < WRAP && facts.madePrivate === 0n;
  const waiting = !!round?.members.some((m) => m.toLowerCase() === me.toLowerCase());
  // While a newer balance is being decrypted the old figure must not refuse anything.
  const worth = figures && rate && !updating ? sharesToDollars(figures.shareUnits, rate) : undefined;
  const balance = figures && !updating ? figures.privateDollarUnits : undefined;
  const faucet = (
    <Move title="Get test dollars">
      <p className="hint">1,000 public dollars from the test faucet. They are worth nothing.</p>
      <Asks tx={1} />
      <button
        type="button" className={`button ${needsDollars ? "" : "secondary"}`} data-testid="get-test-dollars" disabled={busy}
        onClick={() =>
          run("dollars", signer.kind === "injected" ? "Sending: confirm it in your wallet" : "Sending", async (s) =>
            s.record((await s.a.getTestDollars()).hash, "Got test dollars", "1000.00"))
        }
      >
        Get test dollars
      </button>
      <Progress of="dollars" />
    </Move>
  );
  const moreDollars = facts.publicDollars < WRAP && signer.kind !== "guest";
  const forms: { id: string; label: string; form: ReactNode; onPick?(): void }[] = [
    {
      id: "tab-add", label: needsDollars ? "Get test dollars" : "Add to the pool",
      form: (
        <>
          {!needsDollars && <Add d={d} me={me} primary={(!hasPool || start) && !replayFirst && !(company?.unfinished && company.state !== "enough")} start={start && !seated} canPay={hasPool} />}
          {needsDollars ? faucet : moreDollars && <Fold title="More test dollars">{faucet}</Fold>}
        </>
      ),
    },
    ...(hasPool ? [
      { id: "tab-pay", label: "Pay someone", form: <Pay d={d} me={me} worth={worth} start={start} /> },
      { id: "tab-leave", label: "Leave the pool", form: <Leave worth={worth} waiting={waiting} /> },
    ] : []),
    ...(!isZero(handles.dollar) ? [
      // The warnings need your own figures.
      { id: "cash-out", label: "Cash out", form: <CashOut d={d} me={me} balance={balance} />,
        // A connected wallet would be asked at once; there the form has a button for it.
        onPick: () => signer.kind !== "injected" && askForFigures(me) },
    ] : []),
  ];
  // Paying is what the pool is for, and it needs no round, so it comes first once there is something to pay with.
  const usual = hasPool ? "tab-pay" : "tab-add";
  const shown = picked?.me === me && forms.some((f) => f.id === picked.tab) ? picked.tab : usual;
  if (hasPool) forms.unshift(...forms.splice(1, 1));
  // A new wallet gets fresh state in every form.
  return (
    <section className="panel actions" id="move-money" aria-label="Move money" key={me}>
      <Unfinished d={d} me={me} />
      <div className="tabs" role="tablist">
        {forms.map((f) => (
          <button
            key={f.id} type="button" role="tab" id={`${f.id}-tab`} data-testid={f.id} aria-selected={f.id === shown} aria-controls={`${f.id}-form`}
            onClick={() => {
              f.onPick?.();
              setPicked({ me, tab: f.id });
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {/* All stay mounted, so a half-typed amount or a result is still there after a look at another tab. */}
      {forms.map((f) => <div key={f.id} role="tabpanel" id={`${f.id}-form`} aria-labelledby={`${f.id}-tab`} hidden={f.id !== shown}>{f.form}</div>)}
    </section>
  );
}
