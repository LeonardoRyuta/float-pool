// "Who can open this?": asks Zama's access list, at that moment, who is on it for the amount of one sealed payment. It says
// what was asked and what the chain answered. A read that failed is "no answer", and one from before the payment "not read yet",
// never "no". Being on the list is not the same as opening: a contract on it has no key (FHE.isUserDecryptable in
// @fhevm/solidity also refuses a contract that asks for itself), so the contract that holds the amount never gets a "yes".
import { addressUrl, NodeBehind, readAccessList, type Address, type SealedPayment } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { getAddress, isAddress } from "viem";
import fixedWallets from "../../../evidence/wallets.json";
import localHouse from "../../../tools/local-house.json";
import { bundledRuns, GUEST_ROLE, useCast, useSeen } from "../app/cast";
import { LOCAL, pc, shownDeployment } from "../app/env";
import { PRIVATE } from "../app/route";
import { Answer, Button, More } from "../ui";
import { NoAnswer, Reading } from "./Reading";
import { short } from "./Who";
import "./who-can-open.css";

const LIST = LOCAL ? "the mock chain's stand-in for Zama's access list" : "Zama's access list";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const fixed = (name: string) => (LOCAL ? localHouse : fixedWallets).find((w) => w.name === name)?.address as Address | undefined;

type Asked = { address: Address; name?: string; what?: string };

/** Someone who joined the pool in the same recording and has no part in this payment. */
function anotherMember(hash: string, party: (a: string) => boolean): Asked | undefined {
  const run = bundledRuns.find((r) => r.steps.some((s) => s.tx && same(s.tx, hash)));
  for (const step of run?.steps ?? []) {
    const wallet = step.kind === "join" && step.expectStatus === "success" && run!.wallets.find((w) => w.label === step.actor);
    if (wallet && !party(wallet.address)) return { address: wallet.address, name: wallet.label, what: "joined the pool, no part in this payment" };
  }
}

/** The amount asked about, its two sides, and the block of its payment. */
type Amount = { payment: SealedPayment; block: number };

function useAccess({ payment: { handle, token, from, to }, block }: Amount, who: Address[]) {
  const sides = { parties: same(from, to) ? [from] : [from, to], contract: token };
  return useQuery({ queryKey: ["who-can-open", handle, ...who], queryFn: () => readAccessList(pc, handle, who, block, sides), gcTime: 0 });
}
type Access = ReturnType<typeof useAccess>;

/** Whether the i-th address asked about can open the amount, and which sides let it in when it is not on the list itself. */
function verdict({ data }: Access, i: number, { payment }: Amount) {
  if (!data) return { yes: undefined, letIn: "" };
  const by = data.allowed[i] ? [] : (data.letIn?.[i] ?? []);
  const sides = by.map((a) => (same(a, payment.from) ? "the payer" : "the payee"));
  return { yes: data.allowed[i] || by.length > 0, letIn: sides.length ? `Not on the list itself: ${sides.join(" and ")} ${sides.length > 1 ? "let" : "lets"} it read.` : "" };
}

// In private mode no address leads to BscScan from here: any of them may be the visitor's own, and a visit would show BscScan
// that address beside the internet address the mode hides.
const Address = ({ of, full }: { of: Address; full?: boolean }) => {
  const code = <code>{full ? of : short(of)}</code>;
  return LOCAL || PRIVATE ? code : <a href={addressUrl(of)} target="_blank" rel="noreferrer">{code}</a>;
};

const n = (block: number) => block.toLocaleString("en-US");
const clock = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString("en-GB");

/** What the chain said. `holder`: the contract that holds the amount. */
function said(access: Access, yes: boolean | undefined, holder?: boolean) {
  if (yes === undefined) return !access.isError ? "…" : access.error instanceof NodeBehind ? "not read yet" : "no answer";
  return !yes ? "no" : holder ? "on the list" : "yes";
}

/** What stands under the answers while there are none. */
function Missing({ access }: { access: Access }) {
  if (access.data) return null;
  if (!access.isError) return <p className="hint"><Reading /></p>;
  return (
    <p className="hint" data-testid="who-no-answer">
      {access.error instanceof NodeBehind ? (
        <>The node answered from block {n(access.error.block)}, before this payment's block {n(access.error.since)}.</>
      ) : (
        <NoAnswer who="The chain" />
      )}{" "}
      <button type="button" className="quiet" onClick={() => void access.refetch()}>Ask again</button>
    </p>
  );
}

/** One address that a visitor typed. */
function Typed({ amount, address }: { amount: Amount; address: Address }) {
  const access = useAccess(amount, [address]);
  const label = useCast().labels[address];
  useSeen(Boolean(label));
  const { yes, letIn } = verdict(access, 0, amount);
  return (
    <div className="who-typed" data-testid="who-typed">
      {/* All 42 characters, so that it can be read back: the field shows only part of it. */}
      <p>{label && <strong>{label.label}</strong>} <Address of={address} full /></p>
      <p><Answer large said={said(access, yes, same(address, amount.payment.token))} /></p>
      {access.data && <p className="hint">{letIn ? `${letIn} Asked` : `${yes ? "On the list" : "Not on the list"} for this amount`} at {clock(access.data.at)}, block {n(access.data.block)}.</p>}
      <Missing access={access} />
    </div>
  );
}

function AskAny({ amount }: { amount: Amount }) {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<Address | null>(null);
  const [wrong, setWrong] = useState("");
  const ask = (e: FormEvent) => {
    e.preventDefault();
    const typed = text.trim();
    const problem = !isAddress(typed, { strict: false })
      ? "That is not a complete address: it should be 0x and 40 more characters."
      : !isAddress(typed) ? "This address has a typo: its capital letters do not match the rest. Copy it again." : "";
    setWrong(problem);
    setAsked(problem ? null : getAddress(typed));
  };
  return (
    <form className="who-ask" onSubmit={ask} noValidate>
      <label className="field">
        Ask about any other address
        <input className="is-address" data-testid="who-address" value={text} onChange={(e) => setText(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} aria-invalid={!!wrong} />
      </label>
      <Button main type="submit" data-testid="who-ask">Ask</Button>
      {wrong && <p className="who-wrong" role="alert" data-testid="who-wrong">{wrong}</p>}
      {asked && <Typed key={asked} amount={amount} address={asked} />}
    </form>
  );
}

function Panel({ hash, payment, block, close }: { hash: string; payment: SealedPayment; block: number; close(): void }) {
  const { labels } = useCast();
  const { handle, token, from, to } = payment;
  const party = (a: string) => same(a, from) || same(a, to);
  const named = (address: Address, what: string): Asked => ({ address, name: labels[getAddress(address)]?.label, what });
  const d = shownDeployment();
  const house = ["house1", "house2"].map(fixed).find((a) => a && !party(a));
  const other = anotherMember(hash, party) ?? (house && named(house, "house wallet of ours, no part in this payment"));
  // The keeper and the deployer are known for BSC testnet only.
  const [keeper, deployer] = LOCAL ? [] : [fixed("keeper"), fixed("deployer")];
  const asked: Asked[] = [
    named(from, "paid"),
    named(to, "was paid"),
    { address: token, name: d && same(token, d.shares) ? "Pool balance contract" : "Private dollars contract", what: "holds the sealed amount" },
    ...(other ? [other] : []),
    ...(keeper && !party(keeper) ? [{ address: keeper, name: "Our keeper" }] : []),
    ...(deployer && !party(deployer) ? [{ address: deployer, name: "Our deployer" }] : []),
  ];
  const amount = { payment, block };
  const access = useAccess(amount, asked.map((a) => a.address));
  const { data } = access;

  const end = useRef<HTMLDivElement>(null);
  const settled = !!data || access.isError;
  useEffect(() => void end.current?.scrollIntoView({ block: "nearest" }), [settled]); // `void`: newer Chrome returns a promise, which React would take for a clean-up

  // Said only of wallets that the chain has just answered "yes" for.
  const sides = [from, ...(same(from, to) ? [] : [to])].filter((_, i) => data?.allowed[i]).map((a) => labels[getAddress(a)]).filter((i) => !!i);
  const names = (guest: boolean) => sides.filter((i) => (i.role === GUEST_ROLE) === guest).map((i) => i.label);
  const [guests, ours] = [names(true), names(false)];

  const rows = asked.map((a, i) => {
    const { yes, letIn } = verdict(access, i, amount);
    return (
      <li key={`${a.address}-${a.what}`} data-testid="who-row" data-address={a.address}>
        <span className="ui-label">
          <span>{a.name ? <strong>{a.name}</strong> : <Address of={a.address} />}</span>
          <span className="ui-note">{a.name && <Address of={a.address} />} {a.what && <span>{a.what}</span>} {letIn && <span>{letIn}</span>}</span>
        </span>
        <Answer said={said(access, yes, same(a.address, token))} />
      </li>
    );
  });
  const sidesAsked = same(from, to) ? 1 : 2;

  return (
    <div className="who-can-open" data-testid="who-panel">
      <div className="who-lead" ref={end}>
        <h2><button type="button" className="who-title" data-testid="who-can-open" aria-expanded onClick={close}>Who can open this?</button></h2>
        <p className="hint" data-testid="who-list-name">Who is on {LIST} for this amount</p>
        <ul className="ui-rows">
          {rows.slice(0, sidesAsked)}
          <li data-testid="who-anyone">
            <span className="ui-label"><span><strong>Anyone</strong></span><span className="ui-note">publicly decryptable</span></span>
            <Answer said={said(access, data?.publiclyDecryptable)} />
          </li>
        </ul>
        <Missing access={access} />
        {guests.length > 0 && <p className="hint" data-testid="who-guest-keys">The {guests.length > 1 ? "keys" : "key"} of {guests.join(" and ")} {guests.length > 1 ? "are" : "is"} published, so anyone can use {guests.length > 1 ? "them" : "it"} to open this amount.</p>}
        <More title="The contract that holds it, and the others we asked about">
          <ul className="ui-rows">{rows.slice(sidesAsked)}</ul>
          {data && <p className="hint" data-testid="who-meaning">A wallet on the list can ask Zama's key network to open the amount for it, with its key. A contract on the list can compute with it, but has no key to open it with.</p>}
          {data && (
            <p className="hint" data-testid="who-read">
              Read from the chain at {clock(data.at)}, block {n(data.block)}. Contract asked: <Address of={data.acl} />. The amount's handle: <code title={handle}>{handle}</code>.
            </p>
          )}
          <p className="hint">
            {ours.length > 0 && <>We hold the {ours.length > 1 ? "keys" : "key"} of {ours.join(" and ")}: {ours.length > 1 ? "test wallets" : "a test wallet"} of ours. </>}
            Either side can let other wallets read for it; this panel knows only the ones it asked about. The list does not say what can be worked out from public figures.
          </p>
        </More>
      </div>
      <AskAny amount={amount} />
    </div>
  );
}

export function WhoCanOpen({ hash, payment, block, start = false }: { start?: boolean; hash: string; payment: SealedPayment; block: number }) {
  const [open, setOpen] = useState(start);
  if (!open)
    return (
      <p className="buttons">
        <Button main data-testid="who-can-open" aria-expanded={false} onClick={() => setOpen(true)}>Who can open this?</Button>
      </p>
    );
  return <Panel hash={hash} payment={payment} block={block} close={() => setOpen(false)} />;
}
