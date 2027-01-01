// The frame around every page. On the left its cover: whose view it is, the menu, the network and the last block read. Then what
// needs a word (connection, network, reminder, a step that goes on), the page itself, and the foot with the contracts.
// Nothing of it reaches the top right corner of a wide screen.
import { addressUrl, type Address } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import type { CSSProperties, ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useOursOnScreen, useSeen } from "../app/cast";
import { CHAIN_ID, LOCAL, onRescueDemo, shownDeployment, TEST_U } from "../app/env";
import { paths } from "../app/paths";
import { useChainDown, useLastBlock } from "../app/queries";
import { PRIVATE } from "../app/route";
import { onAnotherNetwork, SWITCH, useSigner } from "../app/signer";
import { useViewer, type Viewer } from "../app/viewer";
import { ChainDown } from "../components/ChainDown";
import { NetworkStrip } from "../components/PrivateNetwork";
import { short } from "../components/Who";
import { useHandles } from "../features/actions/figures";
import { useRunningElsewhere } from "../features/actions/session";
import { UnfinishedReminder } from "../features/actions/unfinished";
import { RoundReminder } from "../features/round/reminder";
import { Rosette, Wordmark } from "../skin/marks";

/** Letters of the longest word: a name is set so large that this one fits the cover, and is never broken. */
const longest = (name: string) => Math.max(...name.split(/\s+/).map((word) => word.length));

const NOBODY: Viewer = { kind: "outsider", name: "Outsider" }; // a signed-in wallet changes nothing that such a page says

function Menu() {
  const { signer } = useSigner();
  const received = useHandles(shownDeployment(), signer?.address)?.received;
  const items: [string, string][] = [
    [paths.pay, "Pay"],
    ...(received ? [[paths.received, "Received"] as [string, string]] : []),
    [paths.round, "Round"], [paths.cashOut, "Cash out"], [paths.network, "Private network"],
  ];
  return (
    <nav className="menu" aria-label="Menu" data-testid="menu">
      <ul>
        {items.map(([to, name]) => <li key={to}><NavLink to={to}>{name}</NavLink></li>)}
      </ul>
    </nav>
  );
}

/** The step of a running action, once its own form is not on the page any more. */
function TaskLine() {
  const task = useRunningElsewhere();
  if (!task) return null;
  return <p className="frame-line" role="status" data-testid="task-line">{task.phase ? `${task.phase}. ${task.step}` : task.step}</p>;
}

/** Short, and the whole of it on BscScan. The mock chain is not there. */
function Contract({ name, address }: { name: string; address: Address }) {
  const code = <code>{short(address)}</code>;
  return <span>{name} {LOCAL ? code : <a href={addressUrl(address)} title={address} target="_blank" rel="noreferrer">{code}</a>}</span>;
}

function Foot() {
  const ours = useOursOnScreen();
  const d = shownDeployment();
  return (
    <footer className="frame-foot" data-testid="foot">
      {d && (
        <p className="contracts" data-testid="contracts">
          <Contract name="Pool" address={d.pool} /> <Contract name="Venus market vU" address={d.vToken} /> <Contract name="Test dollar U" address={d.underlying} />
        </p>
      )}
      <p>
        {LOCAL
          ? <span data-testid="local-mock-badge">Local mock chain: nothing here is encrypted for real.</span>
          : <span>BSC testnet, test dollars, unaudited.</span>}{" "}
        {ours !== "none" && (
          <span data-testid="ours-label">
            {ours === "all" ? "All wallets on this screen are ours (test wallets)." : "Wallets with a name are ours (test wallets)."}
          </span>
        )}{" "}
        {PRIVATE && <span data-testid="foot-mixnet">BscScan links open outside the mixnet.</span>}{" "}
        <Link to={paths.how} data-testid="how-link">How this works</Link>
      </p>
    </footer>
  );
}

/** Address and way out. In private mode the address stays on this site: BscScan would see it together with your internet address. */
function Account({ address }: { address: Address }) {
  const { disconnect } = useSigner();
  const code = <code>{short(address)}</code>;
  return (
    <p className="account">
      {LOCAL || PRIVATE
        ? <Link to={paths.wallet} title={address} data-testid="account">{code}</Link>
        : <a href={addressUrl(address)} title={address} target="_blank" rel="noreferrer" data-testid="account">{code}</a>}{" "}
      <button type="button" className="quiet" onClick={disconnect}>Disconnect</button>
    </p>
  );
}

function CoverFoot({ address, front }: { address?: Address; front?: boolean }) {
  const { block } = useLastBlock();
  return (
    <div className="cover-foot">
      {/* On the front of the book there is one too. It is drawn from the test dollar's address: any would do. */}
      {(address || front) && <Rosette address={address ?? TEST_U} />}
      <p className="network-line" data-testid="network-line">
        <b>{LOCAL ? "Local mock chain" : "BSC testnet"}</b>, <span>chain {CHAIN_ID}</span>{" "}
        {block !== undefined && <code data-testid="last-block"><span className="network-said">last </span>block <span className="network-said">read </span>{block.toLocaleString("en-US")}</code>}
      </p>
    </div>
  );
}

/** Where a wallet is needed and the connected one is on another network. These pages have the button the sentence names. */
const NEEDS_WALLET: string[] = [paths.app, paths.pay, paths.received, paths.round, paths.add, paths.takeOut, paths.cashOut, paths.wallet, paths.reader];
const needsWallet = (pathname: string) => NEEDS_WALLET.includes(pathname) || /^\/round\/\d+$/.test(pathname);
function Elsewhere({ chainId }: { chainId: number }) {
  const { elsewhere, switchNetwork } = useSigner();
  return (
    <section className="elsewhere" role="alert" data-testid="elsewhere">
      <p>{onAnotherNetwork(chainId)}</p>
      <p className="buttons"><button type="button" className="button" data-testid="switch-network" onClick={switchNetwork}>{SWITCH}</button></p>
      {elsewhere?.refused && <p className="warn" data-testid="switch-refused">{elsewhere.refused}</p>}
    </section>
  );
}

/**
 * `viewer="outsider"`: the page of somebody without a wallet, whoever is signed in; a member only has the menu and the way
 * back to the wallet beside it. `title`: its first line, where it has none
 * of its own. `cover`: `front` on Home, `slim` on pages for reading.
 */
export function Page({ viewer, title, cover, children }: { viewer?: "outsider"; title?: string; cover?: "front" | "slim"; children: ReactNode }) {
  const signedIn = useViewer();
  const { pathname } = useLocation();
  const queries = useQueryClient();
  const down = useChainDown(shownDeployment());
  const noWallet = signedIn.kind === "outsider";
  const who = viewer && !noWallet ? NOBODY : noWallet && pathname === paths.app ? { ...NOBODY, name: "No wallet" } : signedIn;
  const outsider = who.kind === "outsider";
  const elsewhere = who.kind === "elsewhere";
  const member = !outsider && !elsewhere;
  const visiting = !member && signedIn.kind !== "elsewhere" && !noWallet; // a member who looks at an outsider's page
  useSeen(member ? who.kind !== "own" : undefined);
  // These pages have the box with the button themselves.
  const hasRound = pathname === paths.app || pathname.startsWith(paths.round);
  const hasCashOut = pathname === paths.app || pathname === paths.cashOut || pathname === paths.takeOut;
  return (
    <div className={`frame ${outsider ? "frame-outsider" : ""} ${cover ? `frame-${cover}` : ""}`} data-viewer={who.kind}>
      <header className="topbar">
        <Link className="wordmark" to={paths.home}><Wordmark /></Link>
        {!(cover === "front" && outsider) && (
          <span className="viewer" style={{ "--letters": longest(who.name) } as CSSProperties}>
            {member ? <Link className="viewer-name" data-testid="viewer" to={paths.wallet}>{who.name}</Link> : <b className="viewer-name" data-testid="viewer">{who.name}</b>}
            {who.note && <span className="viewer-note" data-testid="viewer-note">{who.note}</span>}
          </span>
        )}
        {who.address && <Account address={who.address} />}
        {noWallet && pathname !== paths.app && <p className="account"><Link to={paths.app} data-testid="connect-link">Connect wallet</Link></p>}
        {visiting && <p className="account"><Link to={paths.wallet} data-testid="own-wallet-link">Back to your wallet</Link></p>}
      </header>
      {(member || visiting) && <Menu />}
      <CoverFoot address={member ? who.address : undefined} front={cover === "front"} />
      <div className="frame-main">
        {onRescueDemo() && <p className="frame-line" data-testid="rescue-demo-badge">Rescue demo pool, not the main pool</p>}
        <NetworkStrip />
        {down && <ChainDown retry={() => void queries.refetchQueries({ type: "active", predicate: (q) => !["figures", "received"].includes(q.queryKey[0] as string) })} />}
        {elsewhere && needsWallet(pathname) && <Elsewhere chainId={who.chainId!} />}
        <TaskLine />
        {member && !hasRound && <RoundReminder />}
        {member && !hasCashOut && <UnfinishedReminder />}
        <main>
          {title && <h1 className="page-title">{title}</h1>}
          {children}
        </main>
      </div>
      <Foot />
    </div>
  );
}
