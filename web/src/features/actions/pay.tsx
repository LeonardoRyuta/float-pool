// Pay someone out of the pool balance. It needs no round.
import { formatDollars, type Address, type Deployment, type Hash } from "@float/core";
import { useEffect, useRef, useState } from "react";
import { getAddress, isAddress, zeroAddress } from "viem";
import { useOpenCard } from "../../app/card";
import { useCast } from "../../app/cast";
import { captureMode } from "../../app/env";
import { useSigner } from "../../app/signer";
import { short } from "../../components/Who";
import { Asks } from "./asks";
import { useRecord } from "./member";
import { fit, parseDollars, pay } from "./money";
import { AmountField, Move, Progress } from "./parts";
import { useResult, useRun, useTask } from "./session";

/** `start`: as in `Add`. `to`: an address to begin with; nothing is sent for it. Paying another guest keeps the money among the guest wallets, for the next visitor. */
export function Pay({ d, me, worth, start, to: given }: { d: Deployment; me: Address; worth?: bigint; start: boolean; to?: Address }) {
  const run = useRun();
  const busy = !!useTask();
  const openCard = useOpenCard();
  const cast = useCast();
  const { signer, guests, guestTab } = useSigner();
  const { payments } = useRecord(d.pool, me);
  const at = guests.findIndex((g) => g.address.toLowerCase() === me.toLowerCase());
  const nextGuest = signer?.kind === "guest" && guests.length > 1 ? guests[(at + 1) % guests.length]!.address : "";
  const [typed, setTo] = useState<string | null>(given ?? null);
  const to = typed ?? (start ? nextGuest : ""); // after a reload the list of guest wallets comes later than this form
  const [text, setText] = useState(start ? "10" : "");
  const sent = useResult("pay")?.hash;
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
  const shownFor = useRef<Hash | undefined>(sent); // a payment from before this form was opened is not brought into view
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
        // Two units short of everything: the core library rounds a payment up to the next share unit.
        const value = amount === worth ? amount - 2n : amount;
        if (await run("pay", "Checking your pool balance", (s) => pay(s, getAddress(address), value, (hash) => s.result({ hash, to: getAddress(address), units: String(value) })))) setText("");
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
