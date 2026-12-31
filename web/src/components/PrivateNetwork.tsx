// Private network mode on screen: its page (what goes which way, counted), its details, and the state of the connection on top
// of every page until it stands.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Flow } from "@float/core";
import { REPO, RPC_URL } from "../app/env";
import { leaveBy, useLeaving } from "../app/leaving";
import { paths } from "../app/paths";
import { useLastBlock } from "../app/queries";
import { chooseRoute, PRIVATE, PRIVATE_POSSIBLE, useRouteState } from "../app/route";
import { useSigner } from "../app/signer";
import { useTask } from "../features/actions/session";
import { Button, Row, Rows, Sentence } from "../ui/parts";
import { Fold } from "./Fold";
import { short } from "./Who";
import "./private-network.css";

const doc = `${REPO}/blob/main/docs/NYM.md`;

function WhatItDoes() {
  return (
    <>
      <p data-testid="network-measured">
        <b>Measured:</b> one join, take-back and payment, run with this off and on, 27 December 2026. With this off, the browser's own network log held 2,428
        entries for four outside servers: the chain's node, Zama's relayer, Zama's file host and an Ethereum Sepolia node. With it on, 0 for
        those four, in each of two runs: Zama's public key files then came from this site's own copy, directly. <a href={doc} target="_blank" rel="noreferrer">The logs' counts</a>
      </p>
      <p>
        <b>What it hides:</b> your internet (IP) address, from the BSC nodes this page asks and from Zama's relayer. Without it they get
        that address together with your wallet address and with what you read, open and send. With it they see the address of an exit of the
        Nym mixnet.
      </p>
      <p>
        <b>What it does not hide:</b> your wallet address, who pays whom and each round's net are as public as before, and the nodes and the
        relayer still see which wallet asks for what. Amounts are sealed by Zama's encryption with it or without it. GitHub, which
        serves this page, sees your internet address; so do Nym's directory and the Nym gateway you enter by, which can tell that you use Nym
        but not what you ask for. A link you open is an ordinary visit: BscScan sees your internet address with what you look at, and the
        faucet sees it with the wallet address you give it.
      </p>
      <OnlyInside />
    </>
  );
}

const OnlyInside = () => (
  <p data-testid="network-wallets">
    <b>Only for the wallets inside this page,</b> the guest and the throwaway wallet. A browser wallet such as MetaMask sends through servers
    of its own, so it cannot be used while this is on.
  </p>
);

/** In the wallet chooser, while it is off. */
export function NetworkChoice() {
  if (PRIVATE || !PRIVATE_POSSIBLE) return null;
  return <p><Link to={paths.network} data-testid="network-choice">Private network: off. {WITH_IT_ON}</Link></p>;
}

/** Between sealing and sending, a reload would lose the action. */
const BUSY = " Not while something of yours is on its way.";
const WITH_IT_ON = "With it on, the chain's nodes and Zama's relayer see the address of a Nym exit instead of yours";
const DETAILS = "What this hides, what it does not, and where this page's requests went";

function useSeconds(running: boolean, since: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Math.round((now - since) / 1000));
}

/** An answer that came back through the mixnet. A request that failed, or is still under way, is none. */
const answered = (f: Flow) => f.via === "mixnet" && f.ms !== undefined && !f.error;

/**
 * How many answers came since the page was loaded, by host. The list of requests (route.ts) keeps only the last 2,000, so they
 * are counted here as they come. The strip is on every page and looks at each change of the list.
 */
const tally = new Map<string, number>();
const counted = new WeakSet<Flow>();
const LISTED = 2_000;
function useTally(): ReadonlyMap<string, number> {
  for (const f of useRouteState().flows)
    if (answered(f) && !counted.has(f)) {
      counted.add(f);
      tally.set(f.host, (tally.get(f.host) ?? 0) + 1);
    }
  return tally;
}

/** One line for each host and way, busiest first. */
function byHost(flows: readonly Flow[]) {
  const rows = new Map<string, { way: string; host: string; n: number; failed: number; ms: number[] }>();
  for (const f of flows) {
    const way = f.via === "mixnet" ? "Nym mixnet" : f.via === "site" ? "copy on this site" : "refused";
    const row = rows.get(way + f.host) ?? { way, host: f.host || f.what, n: 0, failed: 0, ms: [] };
    row.n++;
    if (f.error) row.failed++;
    else if (f.ms !== undefined) row.ms.push(f.ms);
    rows.set(way + f.host, row);
  }
  return [...rows.values()].sort((a, b) => b.n - a.n).map((r) => ({ ...r, median: r.ms.sort((a, b) => a - b)[r.ms.length >> 1] }));
}

/** The only way out of private mode: says who sees what from then on, and asks. */
function TurnOff() {
  const { signer, disconnect } = useSigner();
  const [asking, setAsking] = useState(false);
  const { phase } = useRouteState();
  // Without a connection there is nothing to wait for.
  const busy = !!useTask() && phase === "ready";
  if (!asking)
    return (
      <p>
        <button className="button secondary" data-testid="network-off" disabled={busy} onClick={() => setAsking(true)}>Turn it off…</button>
        {busy && BUSY}
      </p>
    );
  return (
    <div className="network-ask" role="alertdialog" aria-label="Turn the private network off?" data-testid="network-ask">
      <p>
        <b>Turn it off in this tab?</b> From then on the BSC nodes this page asks and Zama's relayer see your internet address, together with every
        wallet you use here and with what you read, open and send.
      </p>
      {signer && (
        <p data-testid="network-ask-wallet">
          <b>That includes {short(signer.address)}, the wallet you are using now.</b> It is signed out first, so nothing is asked for it. If you choose
          it again over the direct connection, they can connect it with your internet address, and so with what you did privately.
          {signer.kind === "throwaway" && " Its key stays in this tab."}
        </p>
      )}
      <p className="buttons">
        <button className="button" data-testid="network-stay" onClick={() => setAsking(false)}>Keep it on</button>
        <button className="button secondary" data-testid="network-direct" disabled={busy} onClick={() => { disconnect(); chooseRoute("direct"); }}>Turn it off and show my internet address</button>
      </p>
    </div>
  );
}

/** Where this page's requests went, by host. */
function Hosts() {
  const { setupMs, flows } = useRouteState();
  return (
    <table className="network-hosts" data-testid="network-hosts">
      <caption>{flows.length < LISTED ? "Since this page was loaded" : "The last 2,000 requests"}{setupMs !== undefined && ` (the connection took ${(setupMs / 1000).toFixed(1)} s)`}</caption>
      <thead><tr><th scope="col">Host</th><th scope="col">Way</th><th scope="col">Requests</th><th scope="col">Failed</th><th scope="col">Median</th></tr></thead>
      <tbody>
        {byHost(flows).map((r) => (
          <tr key={r.way + r.host}><td>{r.host}</td><td>{r.way}</td><td>{r.n}</td><td>{r.failed}</td><td>{r.median === undefined ? "" : `${(r.median / 1000).toFixed(1)} s`}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

/** What the browser reaches without the mixnet. Without a tunnel the page does not know what of Nym it reached. */
function ReachedDirectly() {
  const { phase, setupMs } = useRouteState();
  const check = <a href={doc} target="_blank" rel="noreferrer">How to check it yourself</a>;
  if (phase === "failed" && setupMs === undefined)
    return <p data-testid="network-direct-hosts">The browser connected to this site. This page cannot tell whether it also reached Nym's directory or a gateway. {check}</p>;
  return (
    <p>
      The browser itself connects to three places: this site, Nym's directory (validator.nymtech.net) and one Nym gateway. Its
      developer tools show it. {check}
    </p>
  );
}

/** All of it on a page of its own. */
export function NetworkDetails() {
  const { phase } = useRouteState();
  return (
    <div className="network-page">
      <WhatItDoes />
      <p>{SPEED}</p>
      {PRIVATE ? <><Hosts /><ReachedDirectly /></> : <p><a href={doc} target="_blank" rel="noreferrer">How to check it yourself</a></p>}
      {PRIVATE && phase === "ready" && <TurnOff />}
      <p><Link to={paths.network}>Private network</Link></p>
    </div>
  );
}

const NODE = "BNB Chain's node";
const isNode = (host: string) => /(^|\.)bnbchain\.org(:\d+)?$/.test(host);
const isZama = (host: string) => /(^|\.)zama\.org$/.test(host);
const RELAYER = "relayer.testnet.zama.org";

/** A server's line. Its count is of answers that came; without one it says what is known instead, and no way there. */
function Server({ name, id, usual, mine }: { name: string; id: string; usual: string; mine(host: string): boolean }) {
  const { phase, setupMs, flows } = useRouteState();
  const asked = flows.filter((f) => f.via === "mixnet" && mine(f.host));
  const came = [...useTally()].filter(([host]) => mine(host));
  const n = came.reduce((sum, [, one]) => sum + one, 0);
  const up = phase === "ready" || phase === "silent";
  const waits =
    // Until the connection stands the page's requests wait in the page. Only the connection check has gone out, to the node.
    !up ? (id === "network-node" && setupMs !== undefined ? (phase === "checking" ? "waiting for an answer" : "no answer") : "nothing asked yet")
    : asked.some((f) => f.ms === undefined) ? "waiting for an answer"
    : asked.length ? "no answer"
    : "nothing asked yet";
  return (
    <Row
      label={name}
      note={<code>{came.map(([host]) => host).join(", ") || usual}</code>}
      aside={PRIVATE && n > 0 && "through the Nym mixnet"}
      value={
        !PRIVATE ? <b data-testid={id}>directly</b>
        : n ? <b className="ui-money ui-row" data-testid={id}>{n.toLocaleString("en-US")}</b>
        : <span className="ui-answer-soft" data-testid={id}>{waits}</span>
      }
    />
  );
}
const Servers = () => (
  <Rows>
    <Server name={NODE} id="network-node" usual={new URL(RPC_URL).host} mine={isNode} />
    <Server name="Zama's server" id="network-zama" usual={RELAYER} mine={isZama} />
  </Rows>
);

/** Servers that a library asks now and then. They are in the total, so they are named. */
function Others() {
  const more = [...useTally()].filter(([host]) => !isNode(host) && !isZama(host));
  if (!more.length) return null;
  return <p data-testid="network-others">Also through the Nym mixnet: {more.map(([host, n]) => `${host} (${n})`).join(", ")}.</p>;
}

/**
 * One real question to the chain's node, now. What it says after that is never old: the block is the one on the cover, which
 * the page's own reads go on renewing, and "gave no block" goes when a later one came.
 */
function AskAgain() {
  const { block, askAgain } = useLastBlock();
  const [asked, setAsked] = useState<{ at: number; over?: "answered" | "nothing"; before?: number }>();
  const asking = !!asked && !asked.over;
  const seconds = useSeconds(asking, asked?.at ?? 0);
  const ask = () => {
    const at = Date.now();
    setAsked({ at });
    askAgain().then(() => setAsked({ at, over: "answered" }), () => setAsked({ at, over: "nothing", before: block }));
  };
  return (
    <div className="buttons">
      <Button main data-testid="network-ask-again" disabled={asking} onClick={ask}>Ask again</Button>
      <p role="status" data-testid="network-asked">
        {asking ? (seconds < 10 ? `Asking ${NODE}: ${seconds} s.` : `${NODE} has not answered for ${seconds} s.`)
          : asked?.over === "nothing" && asked.before === block ? `${NODE} gave no block.`
          : asked && block !== undefined ? `The last block read is ${block.toLocaleString("en-US")}.`
          : `This asks ${NODE} only.`}
      </p>
    </div>
  );
}

function On() {
  const { phase, setupMs } = useRouteState();
  const total = [...useTally().values()].reduce((sum, n) => sum + n, 0);
  return (
    <>
      <Sentence>Private network is <span className="ui-inline-figure">On</span></Sentence>
      <p className="network-count">
        <b className="ui-money ui-total" data-testid="network-total">{total.toLocaleString("en-US")}</b>{" "}
        <span>{total === 1 ? "answer" : "answers"} came through the Nym mixnet since this page was loaded</span>
      </p>
      <Servers />
      <Others />
      {setupMs === undefined ? <ReachedDirectly /> : <p data-testid="network-direct-hosts">Reached directly: this site, Nym's directory, one Nym gateway.</p>}
      {phase === "ready" && <AskAgain />}
    </>
  );
}

function Off() {
  const busy = !!useTask();
  const leaving = useLeaving();
  const turning = leaving === "asking" || leaving === "loading";
  return (
    <>
      <Sentence>Private network is <span className="ui-inline-figure">Off</span></Sentence>
      <Servers />
      <p>{WITH_IT_ON}.</p>
      <OnlyInside />
      <p>
        Turn it on before you choose a wallet. What a wallet has asked for over the direct connection has already shown your internet address
        to the nodes and to the relayer. This tab then stays private until you turn it off in it, and new tabs of this browser start private.
      </p>
      <p role="status">
        <Button main data-testid="network-on" disabled={busy || turning} onClick={() => void leaveBy(() => chooseRoute("nym"))}>Turn it on and reload</Button>
        {leaving === "asking" ? " Waiting for the requests already on their way."
          : leaving === "loading" ? " Loading the private page."
          : busy ? BUSY
          : leaving === "missed" && " The private page did not load. Private network is Off."}
      </p>
    </>
  );
}

/** The page about it: on or off, each server and the way to it, and what is still reached directly. */
export function NetworkNow() {
  const { phase } = useRouteState();
  return (
    <div className="network-now">
      {PRIVATE ? <On /> : PRIVATE_POSSIBLE ? <Off /> : (
        <>
          <Sentence>Private network</Sentence>
          <p data-testid="network-not-offered">It is not offered here: the mock chain runs on this computer, where the mixnet cannot reach it.</p>
        </>
      )}
      {/* Until the connection stands, and when it stopped, the strip on top has this link. */}
      {(!PRIVATE || phase === "ready") && <p><Link to={paths.networkDetails} data-testid="network-more">{PRIVATE ? DETAILS : "What this hides, and what it does not"}</Link></p>}
    </div>
  );
}

/** On top of every page while it is on, until the connection stands and again when it stops. Its phase can always be read by a test. */
export function NetworkStrip() {
  const { phase, since, attempt, problem } = useRouteState();
  const starting = phase === "loading" || phase === "connecting" || phase === "checking";
  const seconds = useSeconds(PRIVATE && starting, since);
  useTally(); // also on the pages that do not show it
  if (!PRIVATE) return null;
  const stopped = phase === "failed" || phase === "silent";
  return (
    <section className={`network ${stopped ? "network-stopped" : ""}`} aria-label="Private network" data-testid="network-strip" data-phase={phase} hidden={phase === "ready"}>
      <p role="status">
        {starting && <span className="spinner" aria-hidden="true" />}
        <b>Private network is on.</b>{" "}
        {phase === "loading" && `Loading Nym's client (18 MB, or 6.5 MB if the server compresses it): ${seconds} s.`}
        {phase === "connecting" && `Connecting to the Nym mixnet: ${seconds} s. The figures below come once it stands.`}
        {phase === "checking" && `Connected; waiting for the first answer from the chain's node: ${seconds} s.`}
        {starting && attempt > 1 && ` This is try ${attempt}: the last connection did not work, so the page reloaded to take another.`}
        {phase === "failed" && `There is no connection to the Nym mixnet, so nothing was sent and nothing can be read. This page tried ${attempt} times.`}
        {phase === "silent" && "The Nym mixnet has stopped passing this page's requests on. This page has not switched to a direct connection. If you were sending something, look at your activity before you send it again."}
      </p>
      <div className="buttons">
        {stopped && <button className="button" data-testid="network-retry" onClick={() => chooseRoute("nym")}>Connect again (reloads the page)</button>}
        {phase !== "ready" && <TurnOff />}
      </div>
      {phase === "failed" && <Fold id="network-error" title="The error of the last try"><p>{problem}</p></Fold>}
      <p><Link to={paths.networkDetails}>{DETAILS}</Link></p>
    </section>
  );
}

/** Measured on BSC testnet; every run is in docs/NYM.md. */
const SPEED =
  "It is slower. On our computer on 28 December 2026, in five loads of the app page without a wallet, who joined or left showed after 31 to 49 seconds (median 43) and the whole page was there after 83 to 123 seconds (median 118), against 3 seconds over the direct connection. The download of this site's own files is not in these times. On 27 December opening a balance took about 31 seconds instead of 9. In three runs over the mixnet (n = 3) a payment took between 53 seconds and 2 minutes 5 seconds, against 30 seconds in one direct run; a join took between 1 minute 25 seconds and 4 minutes 17 seconds, against 39 seconds. It can take longer still.";
