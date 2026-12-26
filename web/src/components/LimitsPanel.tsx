import { addressUrl } from "@float/core";
import { Link } from "react-router-dom";
import { mainDeployment, REPO } from "../app/env";

export const LIMITS = [
  "Testnet only: test dollars, not real money.",
  "Every wallet with a name on this site is ours.",
  "The pool total and each round's net are public.",
  "Addresses are public.",
  "Making dollars private or public shows that amount.",
  "With one team in the pool, the total is that team's cash.",
  "Zama on BNB mainnet is planned for Q1 2027, so this cannot hold real money yet.",
  "The contracts are not audited.",
];

export function LimitsPanel() {
  const d = mainDeployment();
  return (
    <section className="panel limits" data-testid="limits-panel">
      <h2>Limits</h2>
      <ul>{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className="proof" data-testid="proof-links">
        <a href={`${REPO}/actions/workflows/ci.yml`} target="_blank" rel="noreferrer">
          <img src={`${REPO}/actions/workflows/ci.yml/badge.svg`} alt="CI status on GitHub" height="20" />
        </a>
        {d?.verified ? (
          <a href={`https://repo.sourcify.dev/97/${d.pool}`} target="_blank" rel="noreferrer">Verified source on Sourcify</a>
        ) : (
          <span>Source verification: not done yet</span>
        )}
        {d && d.pool && <a href={addressUrl(d.pool)} target="_blank" rel="noreferrer">Pool contract</a>}
        <a href={`${REPO}#readme`} target="_blank" rel="noreferrer">README</a>
        <a href={REPO} target="_blank" rel="noreferrer">Source code</a>
      </p>
      <Link className="button secondary" to="/replay">Check a real round yourself, no wallet</Link>
    </section>
  );
}
