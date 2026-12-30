// Pay someone out of the pool balance. It needs no round. What the form checks and sends is here once, for /pay (PayForm,
// usePayment) and for the panel of /app (Pay, which goes with that page).
import { formatDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useEffect, useReducer, useRef, useState, type FocusEvent } from "react";
import { getAddress, isAddress, zeroAddress } from "viem";
import { useOpenCard } from "../../app/card";
import { useCast, useSeen } from "../../app/cast";
import { captureMode } from "../../app/env";
import { useTxBlock } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { short } from "../../components/Who";
import { Button, Field, More, Quiet } from "../../ui";
import { Asks, AsksToShow } from "./asks";
import { useHandles } from "./figures";
import { useRecord, type Payment } from "./member";
import { fit, parseDollars, pay } from "./money";
import { AmountField, Move, Progress } from "./parts";
import { useResult, useRun, useTask, useTaskError, useTrail } from "./session";

/** Our name for a wallet, without the number of its cast, or its short address. Said on a page, it counts as a wallet on it. */
export function useNameOf(who: Address | undefined): { name: string; known: boolean } {
  const label = useCast().labels[who ? getAddress(who) : zeroAddress]?.label;
  useSeen(who && !!label);
  return { name: label ? label.replace(/ \(test cast \d+\)$/, "") : who ? short(who) : "", known: !!label };
}

/**
 * What the last press asked for, by wallet: the page names it while it runs, and has it in the form again if it did not go
 * through. In memory, like the results. `handle`: the pool balance before it. `over`: its end was read, and the form is wanted again.
 */
export type Asked = { to: Address; units: bigint; text: string; handle?: Hash; over?: boolean };
const asked = new Map<Address, Asked>();

/** `start`: as in `Add`. `to`: an address to begin with; nothing is sent for it. `again`: what did not go through. */
function useForm({ d, me, worth, start, to: given, again }: { d: Deployment; me: Address; worth?: bigint; start: boolean; to?: Address; again?: Asked }) {
  const run = useRun();
  const busy = !!useTask();
  const { signer, guests } = useSigner();
  const handle = useHandles(d, me)?.share;
  const at = guests.findIndex((g) => g.address.toLowerCase() === me.toLowerCase());
  // Paying another guest keeps the money among the guest wallets, for the next visitor.
  const nextGuest = signer?.kind === "guest" && guests.length > 1 ? guests[(at + 1) % guests.length]!.address : "";
  const [typed, setTo] = useState<string | null>(again?.to ?? given ?? null);
  const to = typed ?? (start ? nextGuest : ""); // after a reload the list of guest wallets comes later than this form
  const [text, setText] = useState(again?.text ?? (start ? "10" : ""));
  const units = parseDollars(text);
  const address = to.trim();
  // Money sent to any of these would be lost or refused (contracts/LIMITS.md, item 7).
  const contract = [d.pool, d.shares, d.dollars, d.underlying, d.vToken, zeroAddress].some((a) => a.toLowerCase() === address.toLowerCase());
  const badAddress =
    address !== "" &&
    (!isAddress(address, { strict: false }) ? "That is not a complete address: it should be 0x and 40 more characters." : !isAddress(address) ? "This address has a typo: its capital letters do not match the rest. Copy it again." : address.toLowerCase() === me.toLowerCase() ? "That is your own address." : contract && "That is not a person's wallet: it is a contract of Float, Venus or the test dollar, or the empty address. Money sent there is lost.");
  const amount = units && fit(units, worth);
  const tooMuch = amount && worth !== undefined && amount > worth && `Your pool balance is ${formatDollars(worth)}. Nothing was sent.`;
  const ready = !!amount && !tooMuch && !!address && !badAddress;
  return {
    to, setTo, text, setText, nextGuest, badAddress, tooMuch, busy, ready,
    who: isAddress(address) ? getAddress(address) : undefined,
    async submit() {
      if (!ready || busy) return;
      const payee = getAddress(address);
      asked.set(me, { to: payee, units: amount, text, handle });
      // Two units short of everything: the core library rounds a payment up to the next share unit.
      const value = amount === worth ? amount - 2n : amount;
      if (await run("pay", "Checking your pool balance", (s) => pay(s, payee, value, (hash) => s.result({ hash, to: payee, units: String(value) })))) setText("");
    },
  };
}

type View =
  /** `why`: how it ended has not been read yet, so the form says it. */
  | { at: "form"; again?: Asked; why?: boolean }
  | { at: "paying"; ask: Asked }
  | { at: "paid"; ask: Asked; paid: Payment }
  | { at: "nothing"; paid: Payment }
  /** Sent, and then no receipt, or one that says it failed. */
  | { at: "failed" | "unknown"; ask: Asked };

/** Where the payment of this wallet stands. `to`: the page was opened for this address, so what was paid to another one is not shown. */
export function usePayment(d: Deployment | null, me: Address, to?: Address): View & { back(): void } {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const running = useTask()?.key === "pay";
  const [error, result, trail] = [useTaskError("pay"), useResult("pay"), useTrail("pay")];
  const paid = useRecord(d?.pool, me).payments.find((p) => p.hash === result?.hash);
  const sent = trail?.steps.filter((s) => s.hash).at(-1);
  const late = useTxBlock(error && sent?.state === "now" ? sent.hash : undefined);
  const ask = asked.get(me);
  const view = ((): View => {
    if (!ask) return { at: "form" };
    if (running) return { at: "paying", ask };
    if (to && to !== ask.to) return { at: "form" };
    if (ask.over) return { at: "form", again: error ? ask : undefined };
    if (paid?.moved === "0") return { at: "nothing", paid };
    if (error) return sent ? { at: sent.state === "failed" || late?.failed ? "failed" : "unknown", ask } : { at: "form", again: ask, why: true };
    return paid ? { at: "paid", ask, paid } : { at: "form" };
  })();
  return {
    ...view,
    back() {
      if (ask) ask.over = true;
      redraw();
    },
  };
}

/** The form of /pay. A known name stands in the field for its address, which is above it; whoever goes into the field gets the address. */
export function PayForm({ d, me, worth, start, to, again, why }: { d: Deployment; me: Address; worth?: bigint; start: boolean; to?: Address; again?: Asked; why?: boolean }) {
  const form = useForm({ d, me, worth, start, to, again });
  const { signer } = useSigner();
  const [editing, setEditing] = useState(false);
  const { name, known } = useNameOf(form.who);
  const enter = (on: boolean) => (e: FocusEvent) => (e.target as HTMLElement).id === "pay-to" && setEditing(on);
  return (
    <>
      <form className="ui-form ui-wide pay-form" onFocus={enter(true)} onBlur={enter(false)} onSubmit={(e) => { e.preventDefault(); void form.submit(); }}>
        <Field id="pay-to" big label={known ? <>Pay to <code title={form.who}>{short(form.who!)}</code></> : "Pay to"} value={known && !editing ? name : form.to} onChange={form.setTo} />
        <AmountField id="pay-amount" label="Amount" value={form.text} onChange={form.setText} />
        <Button main type="submit" data-testid="pay" disabled={!form.ready || form.busy}>Pay</Button>
        {form.badAddress && <p className="ui-wrong ui-wide" role="alert">{form.badAddress}</p>}
        {form.tooMuch && <p className="ui-wrong ui-wide" role="alert" data-testid="pay-refused">{form.tooMuch}</p>}
        {why && <div className="ui-wide"><Progress of="pay" /></div>}
      </form>
      {form.nextGuest && form.who !== form.nextGuest && <p><Quiet data-testid="pay-another-guest" onClick={() => form.setTo(form.nextGuest)}>Pay another guest wallet</Quiet></p>}
      {start && !again && <p data-testid="pay-first">Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent.</p>}
      <p>One transaction. It moves cvU, the pool's sealed share token. The fee is paid in test BNB.</p>
      {signer?.kind === "injected" && <More title="What your wallet will ask"><Asks tx={1} opens={["shares"]} /><AsksToShow /></More>}
    </>
  );
}

/** The form in the panel of /app, with its result below it. */
export function Pay({ d, me, worth, start, to: given }: { d: Deployment; me: Address; worth?: bigint; start: boolean; to?: Address }) {
  const { to, setTo, text, setText, nextGuest, badAddress, tooMuch, busy, ready, who, submit } = useForm({ d, me, worth, start, to: given });
  const openCard = useOpenCard();
  const cast = useCast();
  const { guestTab } = useSigner();
  const { payments } = useRecord(d.pool, me);
  const sent = useResult("pay")?.hash;
  const last = payments.find((p) => p.hash === sent);
  const paid = last && !busy && last.moved !== "0" ? last : undefined;
  const askWho = !!paid && !captureMode(); // the recording has an order of clicks of its own
  // The result makes the form longer. Once for each payment, so that nothing pulls the page back later.
  const whoButton = useRef<HTMLButtonElement>(null);
  const shownFor = useRef<Hash | undefined>(sent); // a payment from before this form was opened is not brought into view
  useEffect(() => {
    if (!askWho || shownFor.current === sent) return;
    shownFor.current = sent;
    whoButton.current?.scrollIntoView({ block: "nearest" });
  }, [askWho, sent]);
  const name = who && cast.labels[who]?.label;

  return (
    <Move
      title="Pay someone"
      onSubmit={() => void submit()}
    >
      {start && !sent && (
        <p className="hint" data-testid="pay-first">Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent.</p>
      )}
      <label className="field">
        <span>To{name && `: ${name}`}</span>
        <input data-testid="pay-to" value={to} placeholder="0x…" autoComplete="off" spellCheck={false} onChange={(e) => setTo(e.target.value)} />
      </label>
      {nextGuest && to.trim() !== nextGuest && (
        <button type="button" className="quiet" data-testid="pay-another-guest" onClick={() => setTo(nextGuest)}>Pay another guest wallet</button>
      )}
      <AmountField id="pay-amount" label="Amount" value={text} onChange={setText} />
      {badAddress && <p className="warn" role="alert">{badAddress}</p>}
      {tooMuch && <p className="warn" role="alert" data-testid="pay-refused">{tooMuch}</p>}
      <Asks tx={1} opens={["shares"]} />
      <button className={`button ${askWho ? "secondary" : ""}`} data-testid="pay" disabled={!ready || busy}>Pay</button>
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
