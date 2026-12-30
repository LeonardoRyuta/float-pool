// The frame around every page: whose view it is, the menu on the left, what needs a word (connection, reminder, a step that
// goes on), the page itself, and the foot. Nothing of it reaches the top right corner of a wide screen.
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useOursOnScreen, useSeen } from "../app/cast";
import { LOCAL, onRescueDemo, shownDeployment } from "../app/env";
import { paths } from "../app/paths";
import { useChainDown } from "../app/queries";
import { useSigner } from "../app/signer";
import { useViewer, type Viewer } from "../app/viewer";
import { ChainDown } from "../components/ChainDown";
import { NetworkStrip } from "../components/PrivateNetwork";
import { useHandles } from "../features/actions/figures";
import { useRunningElsewhere } from "../features/actions/session";
import { UnfinishedReminder } from "../features/actions/unfinished";
import { RoundReminder } from "../features/round/reminder";
import { Wordmark } from "../skin/marks";

const NOBODY: Viewer = { kind: "outsider", name: "Outsider" }; // a signed-in wallet changes nothing on such a page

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
        <li><Link className="wordmark" to={paths.home}><Wordmark /></Link></li>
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

function Foot() {
  const ours = useOursOnScreen();
  return (
    <footer className="frame-foot" data-testid="foot">
      {LOCAL
        ? <span data-testid="local-mock-badge">Local mock chain: nothing here is encrypted for real.</span>
        : <span>BSC testnet, test dollars, unaudited.</span>}
      {ours !== "none" && (
        <span data-testid="ours-label">
          {ours === "all" ? "All wallets on this screen are ours (test wallets)." : "Wallets with a name are ours (test wallets)."}
        </span>
      )}
      <Link to={paths.how} data-testid="how-link">How this works</Link>
    </footer>
  );
}

/** `viewer="outsider"`: the page of somebody without a wallet, whoever is signed in. `title`: its first line, where it has none of its own. */
export function Page({ viewer, title, children }: { viewer?: "outsider"; title?: string; children: ReactNode }) {
  const signedIn = useViewer();
  const who = viewer && signedIn.kind !== "outsider" ? NOBODY : signedIn;
  const outsider = who.kind === "outsider";
  const { pathname } = useLocation();
  const queries = useQueryClient();
  const down = useChainDown(shownDeployment());
  useSeen(outsider ? undefined : who.kind !== "own");
  // These pages have the box with the button themselves.
  const hasRound = pathname === paths.app || pathname.startsWith(paths.round);
  const hasCashOut = pathname === paths.app || pathname === paths.cashOut;
  return (
    <div className={`frame ${outsider ? "frame-outsider" : ""}`} data-viewer={who.kind}>
      <header className="topbar">
        <span className="viewer">
          {outsider ? <b className="viewer-name" data-testid="viewer">{who.name}</b> : <Link className="viewer-name" data-testid="viewer" to={paths.wallet}>{who.name}</Link>}
          {who.note && <span className="viewer-note" data-testid="viewer-note">{who.note}</span>}
        </span>
        {outsider && <><Link className="wordmark" to={paths.home}><Wordmark /></Link><Link className="frame-try" to={paths.app}>Try it</Link></>}
      </header>
      {!outsider && <Menu />}
      <div className="frame-main">
        {onRescueDemo() && <p className="frame-line" data-testid="rescue-demo-badge">Rescue demo pool, not the main pool</p>}
        <NetworkStrip />
        {down && <ChainDown retry={() => void queries.refetchQueries({ type: "active", predicate: (q) => !["figures", "received"].includes(q.queryKey[0] as string) })} />}
        <TaskLine />
        {!outsider && !hasRound && <RoundReminder />}
        {!outsider && !hasCashOut && <UnfinishedReminder />}
        <main>
          {title && <h1 className="page-title">{title}</h1>}
          {children}
        </main>
      </div>
      <Foot />
    </div>
  );
}
