// Pay someone out of the pool balance. It needs no round. The form of /pay (PayForm) and where its payment stands (usePayment).
import { formatDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useEffect, useLayoutEffect, useReducer, useState, useSyncExternalStore, type FocusEvent } from "react";
import { getAddress, isAddress, zeroAddress } from "viem";
import { useCast, useSeen } from "../../app/cast";
import { CHAIN_ID } from "../../app/env";
import { useTxBlock } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { short } from "../../components/Who";
import { Button, Field, More, Quiet } from "../../ui";
import { Asks, AsksToShow } from "./asks";
import { useHandles } from "./figures";
import { useRecord, type Payment } from "./member";
import { fit, parseDollars, pay } from "./money";
import { AmountField, Progress } from "./parts";
import { useSecondPress } from "./press";
import { mayHaveGone, useResult, useRun, useTask, useTaskError, useTrail } from "./session";

/** Our name for a wallet, without the number of its cast, or its short address. Said on a page, it counts as a wallet on it. */
export function useNameOf(who: Address | undefined): { name: string; known: boolean } {
  const label = useCast().labels[who ? getAddress(who) : zeroAddress]?.label;
  useSeen(who && !!label);
  return { name: label ? label.replace(/ \(test cast \d+\)$/, "") : who ? short(who) : "", known: !!label };
}

/**
 * What the last press asked for, by wallet: the page names it while it runs, and has it in the form again if nothing was
 * sent. In memory, like the results. `link`: the address that the page was opened for. `handle`: the pool balance before it.
 * `hash`: from the moment it is sent. `lost`: the sending got no answer. `over`: the form is wanted again. `earlier`: another one
 * to the same person was as unknown when it was sent.
 */
export type Asked = { to: Address; units: bigint; text: string; link?: Address; handle?: Hash; hash?: Hash; lost?: boolean; over?: boolean; reloaded?: boolean; earlier?: boolean };
/** What the form begins with after a press. */
export type Again = { to?: Address; text: string };
const asked = new Map<Address, Asked>();
addEventListener("float:forgot", () => asked.clear()); // Disconnect (app/signer.tsx)

/** A payment that was sent and whose receipt this page has not read, for this tab: a reload must not look as if nothing had been sent. No amount. */
const waitingKey = (me: Address) => `float.paying.${CHAIN_ID}.${me}`.toLowerCase();
const forget = (me: Address) => sessionStorage.removeItem(waitingKey(me));
/** Everybody a payment was for whose receipt nobody here has read: it may have gone through. Written before it is handed over, taken away by the receipt. For every tab of this browser, as the list of payments is, and without the amount. */
const lostKey = (me: Address) => `float.lost.${CHAIN_ID}.${me}`.toLowerCase();
const lostTo = (me: Address) => new Set((localStorage.getItem(lostKey(me)) ?? "").split(",").filter(Boolean) as Address[]);
const otherTabs = (redraw: () => void) => {
  addEventListener("storage", redraw);
  return () => removeEventListener("storage", redraw);
};
function setLost(me: Address, payee: Address, on: boolean) {
  const all = lostTo(me); // read again each time: another tab may have added one
  if (on) all.add(payee);
  else all.delete(payee);
  if (all.size) localStorage.setItem(lostKey(me), [...all].join());
  else localStorage.removeItem(lostKey(me));
}
function askedBy(me: Address): Asked | undefined {
  const kept = !asked.has(me) && sessionStorage.getItem(waitingKey(me));
  if (kept) asked.set(me, { ...(JSON.parse(kept) as { hash: Hash; to: Address; earlier?: boolean }), units: 0n, text: "", reloaded: true });
  return asked.get(me);
}

/** `start`: as in `Add`. `to`: an address to begin with; nothing is sent for it. `again`: what did not go through. */
function useForm({ d, me, worth, start, to: given, again }: { d: Deployment; me: Address; worth?: bigint; start: boolean; to?: Address; again?: Again }) {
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
  const who = isAddress(address) ? getAddress(address) : undefined;
  useSyncExternalStore(otherTabs, () => localStorage.getItem(lostKey(me)));
  const twice = !!who && lostTo(me).has(who);
  const shows = ready && !busy ? `${address}|${text}|${twice}` : null; // not the amount: of a whole balance it moves with the interest
  const { press, armed, calm } = useSecondPress(shows, twice, () => void send());
  async function send() {
    if (!ready || busy) return;
    const payee = getAddress(address);
    const earlier = lostTo(me).has(payee);
    const ask: Asked = { to: payee, units: amount, text, link: given, handle, earlier };
    asked.set(me, ask);
    forget(me);
    // Two units short of everything: the core library rounds a payment up to the next share unit.
    const value = amount === worth ? amount - 2n : amount;
    const through = await run("pay", "Checking your pool balance", (s) => {
      // Written down before it is handed over: a page loaded again in between must know whom it may have paid.
      // Through: then its reader had decided about an earlier one to the same person as well.
      s.onAsk((how) => setLost(me, payee, how === "asked" || (how === "not" && earlier)));
      s.onSent((hash) => {
        ask.hash = hash ?? undefined;
        if (!hash) return forget(me);
        sessionStorage.setItem(waitingKey(me), JSON.stringify({ hash, to: payee, ...(earlier && { earlier }) }));
      });
      return pay(s, payee, value, (hash) => {
        forget(me); // its receipt is read
        s.result({ hash, to: payee, units: String(value) });
      }).catch((error: unknown) => {
        if (!ask.hash && s.sending() && mayHaveGone(error)) {
          ask.lost = true; // and stays written down
        }
        throw error;
      });
    });
    // Whatever became of it: once it is sent, or may have been, the same amount must not be one press away.
    if (through || ask.hash || ask.lost) setText("");
  }
  // A change asks again, also one that leads back to what was confirmed.
  const change = (set: (value: string) => void) => (value: string) => (set(value), calm());
  return { to, setTo: change(setTo), text, setText: change(setText), nextGuest, badAddress, tooMuch, busy, ready, who, twice, armed, press };
}

type View =
  /** `why`: how it ended has not been read yet, so the form says it. */
  | { at: "form"; again?: Again; why?: boolean }
  | { at: "paying"; ask: Asked }
  /** `listed`: it is among the payments of this wallet, where its amount can be asked for again. */
  | { at: "paid"; ask: Asked; paid: Pick<Payment, "hash" | "to" | "moved">; listed: boolean }
  | { at: "nothing"; paid: Payment }
  /** Sent, and then a receipt that says it failed, or none. */
  | { at: "failed"; ask: Asked; block?: number }
  | { at: "unknown"; ask: Asked };

/** Where the payment of this wallet stands. `to`: the page was opened for this address, so a payment that began under another link is not shown. */
export function usePayment(d: Deployment | null, me: Address, to?: Address): View & { back(): void } {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const running = useTask()?.key === "pay";
  const [error, result, trail] = [useTaskError("pay"), useResult("pay"), useTrail("pay")];
  const paid = useRecord(d?.pool, me).payments.find((p) => p.hash === result?.hash);
  const ask = askedBy(me);
  const sent = ask?.reloaded ? undefined : trail?.steps.filter((s) => s.hash).at(-1);
  // No receipt came while the payment ran, or the page was loaded again before one did.
  const waits = !running && (ask?.reloaded || (error && sent?.state === "now")) ? ask?.hash : undefined;
  const late = useTxBlock(waits);
  useEffect(() => {
    if (late || sent?.state === "failed") forget(me);
    if (late && ask) setLost(me, ask.to, late.failed && !!ask.earlier); // the receipt that came after all
  }, [late?.block, sent?.state, me, ask]);
  const view = ((): View => {
    if (!ask) return { at: "form" };
    if (running) return { at: "paying", ask };
    const again: Again | undefined = ask.hash ? { text: "" } : error ? { to: ask.to, text: ask.lost ? "" : ask.text } : undefined;
    if (!ask.reloaded && to && to !== ask.link && to !== ask.to) return { at: "form", again: ask.hash ? again : undefined };
    if (ask.over) return { at: "form", again: ask.hash && !paid?.moved ? { to: ask.to, text: "" } : again };
    if (paid?.moved === "0") return { at: "nothing", paid };
    if (sent?.state === "failed" || late?.failed) return { at: "failed", ask, block: late?.block ?? sent?.block };
    if (late) return { at: "paid", ask, paid: { hash: waits!, to: ask.to }, listed: false };
    if (waits) return { at: "unknown", ask };
    if (error) return { at: "form", again, why: true };
    return paid ? { at: "paid", ask, paid, listed: true } : { at: "form" };
  })();
  return {
    ...view,
    back() {
      if (ask) ask.over = true;
      redraw();
    },
  };
}

/** The form of /pay. Enter in a field sends nothing. A known name stands in the field for its address, which is above it; whoever goes into the field gets the address. */
export function PayForm({ d, me, worth, start, to, again, why }: { d: Deployment; me: Address; worth?: bigint; start: boolean; to?: Address; again?: Again; why?: boolean }) {
  const form = useForm({ d, me, worth, start, to, again });
  const { signer } = useSigner();
  const [editing, setEditing] = useState(false);
  const { name, known } = useNameOf(form.who);
  // The address takes the place of the name while somebody is in the field, and is selected: what is typed or pasted replaces it.
  useLayoutEffect(() => {
    if (editing) (document.getElementById("pay-to") as HTMLInputElement).select();
  }, [editing]);
  const enter = (on: boolean) => (e: FocusEvent) => (e.target as HTMLElement).id === "pay-to" && setEditing(on);
  return (
    <>
      <form className="ui-form ui-wide pay-form" onFocus={enter(true)} onBlur={enter(false)} onSubmit={(e) => e.preventDefault()}>
        <Field id="pay-to" big label={known ? <>Pay to <code title={form.who}>{short(form.who!)}</code></> : "Pay to"} value={known && !editing ? name : form.to} onChange={form.setTo} />
        <AmountField id="pay-amount" label="Amount" value={form.text} onChange={form.setText} />
        <Button main {...form.press} data-testid="pay" disabled={!form.ready || form.busy}>{form.armed ? "Yes, pay again" : form.twice ? "Pay anyway" : "Pay"}</Button>
        {/* After the button, so that the button stays where it is when somebody is chosen. */}
        {form.who && <p className="ui-wide pay-address" data-testid="pay-address"><code>{form.who}</code></p>}
        {form.twice && (
          <p className="ui-warn ui-wide" role="alert" data-testid="pay-twice">
            An earlier payment to {name} may have gone through. If it did, this one pays twice. {form.armed ? "Press once more to go ahead. This cannot be undone." : "Look at your balance first."}
          </p>
        )}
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
