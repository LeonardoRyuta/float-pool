// #/reader: a second reader for a pool balance, such as an accountant. One wallet names another on Zama's access list (one
// public transaction) and can take it back; the other one opens the balance with its own signature. What stands here about a
// permission is read from the chain, not remembered. Not in private mode: we have not tried it through the mixnet.
import { formatDollars, letRead, readBalanceOf, readPermission, stopReading, txUrl, type Address, type Deployment } from "@float/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getAddress, isAddress, zeroAddress } from "viem";
import { CHAIN_ID, EVERY, LOCAL, pc, shownDeployment } from "../../app/env";
import { guestFile } from "../../app/cast";
import { PRIVATE } from "../../app/route";
import { useGuestWallets, useSigner, type Signer } from "../../app/signer";
import { zamaFor } from "../../app/zama";
import { Pending } from "../../components/Pending";
import { NoAnswer, Reading } from "../../components/Reading";
import { short, Who } from "../../components/Who";
import { Asks } from "../actions/asks";
import { explain } from "../actions/session";
import { WalletChooser } from "../wallets";
import { Page } from "../../ui";
import "../../pages/limits.css";
import "./reader.css";

const LIST = LOCAL ? "the mock chain's stand-in for Zama's access list" : "Zama's access list";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const when = (seconds: number) => new Date(seconds * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** What is wrong with a typed address, or nothing. An empty field is not wrong yet. */
function wrong(text: string, me: Address, d: Deployment): string {
  if (!text) return "";
  if (!isAddress(text, { strict: false })) return "That is not a complete address: it should be 0x and 40 more characters.";
  if (!isAddress(text)) return "This address has a typo: its capital letters do not match the rest. Copy it again.";
  if (same(text, me)) return "That is your own address. You can always open your own balance.";
  // Nobody has the key of the lowest addresses (the chain's own functions) or of these two.
  const nobodys = BigInt(text) < 65_536n || [zeroAddress, `0x${"f".repeat(40)}`, "0x000000000000000000000000000000000000dEaD"].some((a) => same(a, text));
  return nobodys || [d.pool, d.shares, d.dollars, d.underlying, d.vToken].some((a) => same(a, text)) ? "That is not a person's wallet." : "";
}

/** Whom a wallet has let read from this browser: addresses only. Whether they still may is always asked from the chain. */
const readersKey = (d: Deployment, me: Address) => `float.readers.${CHAIN_ID}.${d.shares}.${me}`.toLowerCase();
const remembered = (d: Deployment, me: Address) => JSON.parse(localStorage.getItem(readersKey(d, me)) ?? "[]") as Address[];
function remember(d: Deployment, me: Address, reader: Address) {
  localStorage.setItem(readersKey(d, me), JSON.stringify([reader, ...remembered(d, me).filter((a) => !same(a, reader))]));
}

const usePermission = (d: Deployment, owner: Address | undefined, reader: Address | undefined) =>
  useQuery({ queryKey: ["permission", d.shares, owner, reader], enabled: !!owner && !!reader, refetchInterval: EVERY, queryFn: () => readPermission(pc, d, owner!, reader!) });

function AddressField({ id, label, value, onChange, problem }: { id: string; label: string; value: string; onChange(v: string): void; problem: string }) {
  return (
    <>
      <label className="field">
        <span>{label}</span>
        <input data-testid={id} value={value} placeholder="0x…" autoComplete="off" spellCheck={false} aria-invalid={!!problem} onChange={(e) => onChange(e.target.value)} />
      </label>
      {problem && <p className="warn" role="alert" data-testid={`${id}-wrong`}>{problem}</p>}
    </>
  );
}

/** What the access list says about one reader, and the way to end it. `asked`: also say so when there is no permission. */
function Standing({ d, me, reader, asked, busy, onStop }: { d: Deployment; me: Address; reader: Address; asked: boolean; busy: boolean; onStop(): void }) {
  const { signer, guestTab } = useSigner();
  const { data, isError } = usePermission(d, me, reader);
  if (!data) return <p className="hint" data-testid={isError ? "permission-unknown" : undefined}><Who address={reader} member={false} /> {isError ? <NoAnswer who="The chain" /> : <Reading />}</p>;
  if (!asked && !data.active && !data.everywhere) return null;
  // The same page for the reader: signed in when both are guest wallets, otherwise with a wallet of their own.
  const link = new URL(location.href);
  link.hash = `/reader?of=${me}`;
  const guest = signer?.kind === "guest" && !!guestTab(reader);
  if (guest) link.searchParams.set("guest", reader);
  return (
    <div className="standing" data-testid="permission" data-address={reader}>
      {data.active ? (
        <>
          <p><Who address={reader} member={false} /> may read for you until <b data-testid="permission-ends">{when(data.ends)}</b>.</p>
          <p className="buttons">
            <button type="button" className="button secondary" data-testid="stop-reading" disabled={busy} onClick={onStop}>Stop it</button>
            <a href={link.href} target="_blank" rel="noopener" data-testid="reader-link">{guest ? "Open this page as the reader" : "The page for your reader, to send them"}</a>
          </p>
        </>
      ) : (
        <p>No permission from you to <Who address={reader} member={false} /> for pool balances is on {LIST}{data.ends > 0 && <>: it ended on {when(data.ends)}</>}.</p>
      )}
      {data.everywhere && (
        <p className="warn" data-testid="permission-everywhere">This wallet holds a wider permission from you, for every contract, that was not given here. This page cannot stop it.</p>
      )}
    </div>
  );
}

/** What one run on chain 97 showed, and nothing more: evidence/reader/second-reader-20261229.json. */
const RUN = { given: "0xdb66ebd010e334a8ea3642e3e3221981edd31f353d9617a6eb642db2f27fee9a", stopped: "0x0e265437217a730734b9d3bc7e0b5bcecbba9671f0c8665300ca828c4dea41ca" } as const;
const TriedOnce = () => (
  <span data-testid="tried-once">
    We tried this once with this pool on BSC testnet, on 29 December 2026, between two guest wallets of ours: after{" "}
    <a href={txUrl(RUN.given)} target="_blank" rel="noopener">the permission</a> the reader opened the balance and an older payment, and
    after <a href={txUrl(RUN.stopped)} target="_blank" rel="noopener">the stop</a> Zama's network refused our first request, about 5 seconds after its block.
  </span>
);

function Let({ d, signer }: { d: Deployment; signer: Signer }) {
  const { guests } = useSigner();
  const queries = useQueryClient();
  const me = signer.address;
  const at = guests.findIndex((g) => same(g.address, me));
  const nextGuest = signer.kind === "guest" && guests.length > 1 ? guests[(at + 1) % guests.length]!.address : "";
  const [typed, setTyped] = useState<string | null>(null);
  const [days, setDays] = useState(7);
  const [doing, setDoing] = useState("");
  const [said, setSaid] = useState<{ error?: string; done?: string }>({});
  const [known, setKnown] = useState(() => remembered(d, me));
  const [armed, setArmed] = useState(false);
  const pressed = useRef(0);
  // The file with the published keys, and the same list as it was when the site was built, in case the file comes back broken.
  // While there is no answer at all nobody is let in: it could be one of them.
  const list = useGuestWallets();
  const published = list && [...list, ...guestFile];
  const text = (typed ?? nextGuest).trim();
  const problem = wrong(text, me, d);
  const reader = text && !problem ? getAddress(text) : undefined;
  const open = !!reader && !!published?.some((g) => same(g.address, reader));
  useEffect(() => setArmed(false), [reader, days]);
  // A guest wallet is used by many, in browsers that remember nothing of each other, so the other guests are asked about too.
  const others = [...known, ...(signer.kind === "guest" ? guests.map((g) => g.address) : [])].filter((a) => !same(a, me));
  const listed = [...new Set([...(reader ? [reader] : []), ...others.map((a) => getAddress(a))])];

  async function send(first: string, done: string, work: (s: Parameters<typeof letRead>[0]) => Promise<unknown>) {
    let sent = false;
    setSaid({});
    setDoing(first);
    try {
      if (LOCAL) await pc.request({ method: "evm_mine", params: [] } as never); // one change a block, and an idle mock chain makes none
      await work({ pc, wc: signer.walletClient, d, onSent: () => { sent = true; setDoing(signer.kind === "injected" ? "Sending: confirm it in your wallet" : "Sending"); } });
      setSaid({ done });
    } catch (error) {
      console.warn("permission failed", error);
      const why = explain(error, sent);
      setSaid({ error: why.includes("may have gone through") ? "No confirmation of this transaction came back. What stands above is read from the chain: look there before you try again." : why });
    }
    await queries.invalidateQueries({ queryKey: ["permission"] });
    setDoing("");
  }

  return (
    <form
      className="panel" aria-labelledby="let-read"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!reader || !published || doing) return;
        if (open && signer.kind !== "guest") {
          // A double click, or a key held down, is one press: the next one counts a second after the last.
          const early = Date.now() - pressed.current < 1_000;
          pressed.current = Date.now();
          if (!armed) return setArmed(true);
          if (early) return;
        }
        setArmed(false);
        // Remembered before it is sent: a transaction that was never confirmed here may have gone through.
        void send("Asking the chain", "", (s) => letRead({ ...s, onSent: () => { remember(d, me, reader); setKnown(remembered(d, me)); s.onSent?.(); } }, reader, days));
      }}
    >
      <h2 id="let-read">Let somebody read</h2>
      <AddressField id="reader-address" label="Their wallet address" value={typed ?? nextGuest} onChange={(v) => { setTyped(v); setSaid({}); }} problem={problem} />
      <fieldset className="days">
        <legend>For how long</legend>
        {[7, 30].map((n) => (
          <label key={n}><input type="radio" name="days" data-testid={`days-${n}`} checked={days === n} onChange={() => setDays(n)} /> {n} days</label>
        ))}
      </fieldset>
      <ul className="know" data-testid="before-you-let">
        <li>
          <b>It opens every sealed amount of your pool balance,</b> from before the permission and until it ends: each balance, each payment sent or received, what
          you leave with, also while that waits in a round, and what a round pays you in shares. So also what the other side of a payment sent or got.
          This page shows your reader the balance only; with other software they can open the rest.
        </li>
        <li>
          <b>It does not open your private dollars,</b> or a join while it waits. But your reader can work out what you joined with once it is paid out
          in shares, and what leaving paid you.
        </li>
        <li><b>The permission is public.</b> Anyone can see which wallet may read for yours, and until when.</li>
        <li><b>Stopping it does not undo what was read.</b>{!LOCAL && <> It takes the permission off Zama's access list. <TriedOnce /></>}</li>
        {signer.kind === "guest" && (
          <li>
            <b>This is a guest wallet, and its key is published.</b> Anyone can already open everything in it, and give or stop permissions
            from it. This shows how it works and protects nothing.
          </li>
        )}
      </ul>
      {open && <p className="warn" role="alert" data-testid="reader-is-public">The key of your reader's wallet is published on this site. Letting it read lets everyone read.</p>}
      {reader && !published && (
        <p className="warn" data-testid="published-unknown">
          This page does not know whether that wallet's key is published on this site, so it lets nobody in. If this stays, reload the page.
        </p>
      )}
      <Asks tx={1} />
      <button className="button" data-testid="let-read-button" disabled={!reader || !published || !!doing}>
        {!reader ? "Let them read" : armed ? `Yes, let everyone read for ${days} days` : `Let ${short(reader)} read for ${days} days`}
      </button>
      {listed.map((a) => (
        <Standing
          key={a} d={d} me={me} reader={a} asked={a === reader} busy={!!doing}
          onStop={() => void send("Asking the chain", "Stopped. What they read before, they still know.", (s) => stopReading(s, a))}
        />
      ))}
      <p className="hint" data-testid="keep-address">Only readers you let in from this browser are listed. For one you let in from somewhere else, type the address to see or stop it.</p>
      {doing && <p><Pending step={doing} /></p>}
      {said.done && <p className="done" data-testid="permission-done">{said.done}</p>}
      {said.error && <p className="warn" role="alert" data-testid="permission-error">{said.error}</p>}
    </form>
  );
}

type Opened = { owner: Address; dollarUnits: bigint | null; at: Date };

function Read({ d, signer }: { d: Deployment; signer: Signer }) {
  const [params] = useSearchParams();
  const [text, setText] = useState(params.get("of") ?? "");
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState<Opened | null>(null);
  const me = signer.address;
  const problem = wrong(text.trim(), me, d);
  const owner = text.trim() && !problem ? getAddress(text.trim()) : undefined;

  async function open(of: Address) {
    setError("");
    setOpened(null);
    setReading(true);
    try {
      const p = await readPermission(pc, d, of, me);
      if (!p.active && !p.everywhere)
        return setError(p.ends > 0 ? `Their permission for you ended on ${when(p.ends)}.` : `No permission from this wallet to yours is on ${LIST}. Only its owner can give one.`);
      const balance = await readBalanceOf(pc, await zamaFor(signer.walletClient), d, of);
      setOpened({ owner: of, dollarUnits: balance && balance.dollarUnits, at: new Date() });
    } catch (e) {
      console.warn("reading for another wallet failed", e);
      // The SDK's word for a permission that is on the chain's list and that Zama's network does not know yet.
      const early = [e, (e as Error)?.cause].some((x) => (x as Error)?.name === "DelegationNotPropagatedError");
      setError(early ? "Zama's network may not know this permission yet. Try again in a minute." : explain(e));
    } finally {
      setReading(false);
    }
  }

  return (
    <form className="panel" aria-labelledby="read-for" onSubmit={(e) => { e.preventDefault(); if (owner && !reading) void open(owner); }}>
      <h2 id="read-for">Read for somebody</h2>
      <p>If another wallet has let yours read, you open its pool balance here with your own wallet. Its key is not needed.</p>
      <AddressField id="read-address" label="Whose balance" value={text} onChange={(v) => { setText(v); setError(""); setOpened(null); }} problem={problem} />
      {signer.kind === "injected" && <p className="hint">Your wallet asks for one signature, free, the first time.</p>}
      <button className="button secondary" data-testid="read-button" disabled={!owner || reading}>Open their pool balance</button>
      {reading && <p><Pending step={LOCAL ? "The mock is opening it for you" : "Zama's network is opening it for you"} usual={LOCAL ? undefined : "5 to 20 s"} /></p>}
      {opened && (
        <p className="opened" data-testid="read-result">
          {opened.dollarUnits === null ? <><Who address={opened.owner} member={false} /> has never had a balance in this pool.</> : (
            <><Who address={opened.owner} member={false} /> <span>Pool balance at {opened.at.toLocaleTimeString("en-GB")}:</span> <b className="num" data-testid="read-balance">{formatDollars(opened.dollarUnits)} U</b> <span className="hint">It does not update by itself.</span></>
          )}
        </p>
      )}
      {error && <p className="warn" role="alert" data-testid="read-error">{error}</p>}
    </form>
  );
}

export function ReaderPage() {
  const d = shownDeployment();
  const { signer, error } = useSigner();
  const sentHere = useSearchParams()[0].has("of"); // through the link for a reader: reading comes first
  const forms = signer && d ? [<Let key={`let-${signer.address}`} d={d} signer={signer} />, <Read key={`read-${signer.address}`} d={d} signer={signer} />] : [];
  return (
    <Page cover="slim">
    <div className="limits-page reader-page">
      <h1>Let somebody else read your pool balance</h1>
      <p>An accountant, for example. They read with their own wallet and cannot move anything; your key stays with you.</p>
      {PRIVATE ? (
        <p className="warn" data-testid="reader-private">Not while the private network is on: we have not tried a second reader through the mixnet.</p>
      ) : !d ? (
        <p className="empty">There is no pool here yet.</p>
      ) : !signer ? (
        <>
          <WalletChooser />
          {error && <p className="warn" role="alert">{error}</p>}
        </>
      ) : (
        <>
          <p className="hint">You are <Who address={signer.address} you member={false} /></p>
          {sentHere ? forms.reverse() : forms}
        </>
      )}
      <p><Link className="button secondary" to="/app">Back to the app</Link></p>
    </div>
    </Page>
  );
}
