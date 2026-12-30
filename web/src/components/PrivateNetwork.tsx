// Private network mode on screen: the choice, beside the wallets it depends on, and the state of the connection at the top.
import { useEffect, useState } from "react";
import type { Flow } from "@float/core";
import { REPO } from "../app/env";
import { chooseRoute, PRIVATE, PRIVATE_POSSIBLE, useRouteState } from "../app/route";
import { useSigner } from "../app/signer";
import { useTask } from "../features/actions/session";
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
      <p data-testid="network-wallets">
        <b>Only for the wallets inside this page,</b> the guest and the throwaway wallet. A browser wallet such as MetaMask sends through servers
        of its own, so it cannot be used while this is on.
      </p>
    </>
  );
}

/** In the wallet chooser, while it is off. */
export function NetworkChoice() {
  if (PRIVATE || !PRIVATE_POSSIBLE) return null;
  return (
    <Fold id="network-choice" title="Private network: off. It hides your internet address from the chain's nodes and from Zama's relayer">
      <WhatItDoes />
      <p>{SPEED}</p>
      <p>
        Turn it on before you choose a wallet. What a wallet has asked for over the direct connection has already shown your internet address
        to the nodes and to the relayer. This tab then stays private until you turn it off in it, and new tabs of this browser start private.
      </p>
      <p><button className="button secondary" data-testid="network-on" onClick={() => chooseRoute("nym")}>Turn it on and reload</button></p>
    </Fold>
  );
}

function useSeconds(running: boolean, since: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return Math.max(0, Math.round((now - since) / 1000));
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
  // Between sealing and sending, a reload would lose the action. Without a connection there is nothing to wait for.
  const busy = !!useTask() && phase === "ready";
  if (!asking)
    return (
      <p>
        <button className="button secondary" data-testid="network-off" disabled={busy} onClick={() => setAsking(true)}>Turn it off…</button>
        {busy && " Not while something of yours is on its way."}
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
      <caption>Since this page was loaded{setupMs !== undefined && ` (the connection took ${(setupMs / 1000).toFixed(1)} s)`}</caption>
      <thead><tr><th scope="col">Host</th><th scope="col">Way</th><th scope="col">Requests</th><th scope="col">Failed</th><th scope="col">Median</th></tr></thead>
      <tbody>
        {byHost(flows).map((r) => (
          <tr key={r.way + r.host}><td>{r.host}</td><td>{r.way}</td><td>{r.n}</td><td>{r.failed}</td><td>{r.median === undefined ? "" : `${(r.median / 1000).toFixed(1)} s`}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

const ByBrowser = () => (
  <p>
    The browser itself connects to three places: this site, Nym's directory (validator.nymtech.net) and one Nym gateway. Its
    developer tools show it. <a href={doc} target="_blank" rel="noreferrer">How to check it yourself</a>
  </p>
);

/** All of it on a page of its own. */
export function NetworkDetails() {
  return (
    <div className="network-page">
      <WhatItDoes />
      <p>{SPEED}</p>
      {PRIVATE ? <><Hosts /><ByBrowser /></> : <p><a href={doc} target="_blank" rel="noreferrer">How to check it yourself</a></p>}
    </div>
  );
}

/** Under the top bar, while it is on. */
export function NetworkStrip() {
  const { phase, since, attempt, problem, flows } = useRouteState();
  const starting = phase === "loading" || phase === "connecting" || phase === "checking";
  const seconds = useSeconds(PRIVATE && starting, since);
  if (!PRIVATE) return null;
  const through = flows.filter((f) => f.via === "mixnet" && f.ms !== undefined && !f.error).length;
  const stopped = phase === "failed" || phase === "silent";
  return (
    <section className={`network ${stopped ? "network-stopped" : ""}`} aria-label="Private network" data-testid="network-strip" data-phase={phase}>
      <p role="status">
        {starting && <span className="spinner" aria-hidden="true" />}
        <b>Private network is on.</b>{" "}
        {phase === "loading" && `Loading Nym's client (18 MB, or 6.5 MB if the server compresses it): ${seconds} s.`}
        {phase === "connecting" && `Connecting to the Nym mixnet: ${seconds} s. The figures below come once it stands.`}
        {phase === "checking" && `Connected; waiting for the first answer from the chain's node: ${seconds} s.`}
        {starting && attempt > 1 && ` This is try ${attempt}: the last connection did not work, so the page reloaded to take another.`}
        {phase === "ready" && `${through} ${through === 1 ? "answer" : "answers"} came through the Nym mixnet. This app sends nothing directly to the chain's nodes or to Zama.`}
        {phase === "failed" && `There is no connection to the Nym mixnet, so nothing was sent and nothing can be read. This page tried ${attempt} times.`}
        {phase === "silent" && "The Nym mixnet has stopped passing this page's requests on. This page has not switched to a direct connection. If you were sending something, look at your activity before you send it again."}
      </p>
      {stopped && (
        <p className="buttons">
          <button className="button" data-testid="network-retry" onClick={() => chooseRoute("nym")}>Connect again (reloads the page)</button>
        </p>
      )}
      {stopped && <TurnOff />}
      {phase === "failed" && <Fold id="network-error" title="The error of the last try"><p>{problem}</p></Fold>}
      <Fold id="network-details" title="What this hides, what it does not, and where this page's requests went">
        <WhatItDoes />
        <p>{SPEED}</p>
        <Hosts />
        <ByBrowser />
        {!stopped && <TurnOff />}
      </Fold>
    </section>
  );
}

/** Measured on BSC testnet; every run is in docs/NYM.md. */
const SPEED =
  "It is slower. On our computer on 28 December 2026, in five loads of the app page without a wallet, who joined or left showed after 31 to 49 seconds (median 43) and the whole page was there after 83 to 123 seconds (median 118), against 3 seconds over the direct connection. The download of this site's own files is not in these times. On 27 December opening a balance took about 31 seconds instead of 9. In three runs over the mixnet (n = 3) a payment took between 53 seconds and 2 minutes 5 seconds, against 30 seconds in one direct run; a join took between 1 minute 25 seconds and 4 minutes 17 seconds, against 39 seconds. It can take longer still.";
