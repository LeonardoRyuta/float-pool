// "Who can open this?": asks Zama's access list, at that moment, who may open the amount of one sealed payment. It says what
// was asked and what the chain answered. A read that failed is "no answer", never "no".
import { addressUrl, readAccessList, type Address, type SealedPayment } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { getAddress, isAddress } from "viem";
import fixedWallets from "../../../evidence/wallets.json";
import localHouse from "../../../tools/local-house.json";
import { bundledRuns, GUEST_ROLE, useCast, useSeen } from "../app/cast";
import { LOCAL, pc, shownDeployment } from "../app/env";
import { NoAnswer, Reading } from "./Reading";
import { short } from "./Who";
import "./who-can-open.css";

const LIST = LOCAL ? "the mock chain's stand-in for Zama's access list" : "Zama's access list on chain";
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

function useAccess(handle: SealedPayment["handle"], who: Address[]) {
  return useQuery({ queryKey: ["who-can-open", handle, ...who], queryFn: () => readAccessList(pc, handle, who), gcTime: 0 });
}
type Access = ReturnType<typeof useAccess>;

const Address = ({ of }: { of: Address }) =>
  LOCAL ? <code>{short(of)}</code> : <a href={addressUrl(of)} target="_blank" rel="noreferrer"><code>{short(of)}</code></a>;

const clock = (seconds: number) => new Date(seconds * 1000).toLocaleTimeString("en-GB");

function Answer({ access, yes }: { access: Access; yes: boolean | undefined }) {
  const said = yes === undefined ? (access.isError ? "no answer" : "…") : yes ? "yes" : "no";
  return <b className={`may may-${said === "yes" || said === "no" ? said : "unknown"}`} data-testid="who-answer">{said}</b>;
}

/** What stands under the answers while there are none. */
function Missing({ access }: { access: Access }) {
  if (access.data) return null;
  if (!access.isError) return <p className="hint"><Reading /></p>;
  return (
    <p className="hint" data-testid="who-no-answer">
      <NoAnswer who="The chain" />{" "}
      <button type="button" className="quiet" onClick={() => void access.refetch()}>Ask again</button>
    </p>
  );
}

/** One address that a visitor typed. */
function Typed({ handle, address }: { handle: SealedPayment["handle"]; address: Address }) {
  const access = useAccess(handle, [address]);
  const label = useCast().labels[address];
  useSeen(Boolean(label));
  const yes = access.data?.allowed[0];
  return (
    <div data-testid="who-typed">
      <p className="who-line">
        <span>{label && <strong>{label.label}</strong>} <Address of={address} /></span>
        <Answer access={access} yes={yes} />
      </p>
      {access.data && <p className="hint">{yes ? "On the list" : "Not on the list"} for this amount at {clock(access.data.at)}, block {access.data.block}.</p>}
      <Missing access={access} />
    </div>
  );
}

function AskAny({ handle }: { handle: SealedPayment["handle"] }) {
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
        <input data-testid="who-address" value={text} onChange={(e) => setText(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} aria-invalid={!!wrong} />
      </label>
      <button className="button secondary" data-testid="who-ask">Ask</button>
      {wrong && <p className="who-wrong" role="alert" data-testid="who-wrong">{wrong}</p>}
      {asked && <Typed key={asked} handle={handle} address={asked} />}
    </form>
  );
}

function Panel({ hash, payment }: { hash: string; payment: SealedPayment }) {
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
  const access = useAccess(handle, asked.map((a) => a.address));
  const { data } = access;

  const end = useRef<HTMLDivElement>(null);
  const settled = !!data || access.isError;
  useEffect(() => void end.current?.scrollIntoView({ block: "nearest" }), [settled]); // `void`: newer Chrome returns a promise, which React would take for a clean-up

  // Said only of wallets that the chain has just answered "yes" for.
  const sides = [from, ...(same(from, to) ? [] : [to])].filter((_, i) => data?.allowed[i]).map((a) => labels[getAddress(a)]).filter((i) => !!i);
  const names = (guest: boolean) => sides.filter((i) => (i.role === GUEST_ROLE) === guest).map((i) => i.label);
  const [guests, ours] = [names(true), names(false)];
  let keys: ReactNode = null;
  if (guests.length) keys = <>The key of {guests.join(" and ")} is published, so anyone can use it to open this amount. </>;
  if (ours.length) keys = <>{keys}We hold the {ours.length > 1 ? "keys" : "key"} of {ours.join(" and ")}: {ours.length > 1 ? "test wallets" : "a test wallet"} of ours. </>;

  return (
    <div className="who-can-open" data-testid="who-panel">
      <div ref={end}>
        <table>
          <caption>Who may open it, by {LIST}</caption>
          <tbody>
            {asked.map((a, i) => (
              <tr key={a.address} data-testid="who-row" data-address={a.address}>
                <th scope="row">{a.name && <strong>{a.name}</strong>} <Address of={a.address} /> {a.what && <span>{a.what}</span>}</th>
                <td><Answer access={access} yes={data?.allowed[i]} /></td>
              </tr>
            ))}
            <tr data-testid="who-anyone">
              <th scope="row"><strong>Anyone</strong> <span>publicly decryptable</span></th>
              <td><Answer access={access} yes={data?.publiclyDecryptable} /></td>
            </tr>
          </tbody>
        </table>
        <Missing access={access} />
        {data && (
          <p className="hint" data-testid="who-read">
            Read from the chain at {clock(data.at)}, block {data.block}. Contract asked: <Address of={data.acl} />. The amount's handle: <code title={handle}>{short(handle)}</code>.
          </p>
        )}
      </div>
      <AskAny handle={handle} />
      <p className="hint">
        {keys}{data?.allowed[2] && <>The contract is on the list so that it can compute with the amount. </>}The list does not say what can be worked out from public figures, or whether somebody on it lets another wallet read for them.
      </p>
    </div>
  );
}

export function WhoCanOpen({ hash, payment }: { hash: string; payment: SealedPayment }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="button secondary" data-testid="who-can-open" aria-expanded={open} onClick={() => setOpen(!open)}>Who can open this?</button>
      {open && <Panel hash={hash} payment={payment} />}
    </>
  );
}
