import { addressUrl } from "@float/core";
import { MAIN_POOL_URL, onRescueDemo, REPO, RESCUE_DEMO_URL, rescueDemo, shownDeployment } from "../app/env";
import { ReplayHint } from "./ReplayLink";
import { IfSomethingFails } from "../features/safety";

export const LIMITS = [
  "Testnet only: test dollars, not real money.",
  "Every wallet with a name on this site is ours. Guest wallets, where this site offers them, have keys that every visitor can have, so anyone can open the amounts in them.",
  "The pool total and each round's net are public.",
  "In a round with only joins, or only exits, the net is that side's total.",
  "Addresses are public.",
  "Making dollars private or public shows that amount.",
  "With one team in the pool, the total is that team's cash.",
  "Zama on BNB mainnet is planned for Q1 2027, so this cannot hold real money yet.",
  "The contracts are not audited.",
  "Three members means three addresses, not three independent people: whoever controls two seats in a round of three can work out the third amount, and on this site two house wallets are ours.",
  "A member can subtract what they know. In a round of three where two join and one leaves, a joiner who paid the leaver can guess what the leaver takes out, and then has the other joiner's amount exactly, from their own and the public net. With four or more members only the others' sum follows.",
  "Cashing out everything you were paid shows what you were paid. Cashing out in parts adds up.",
  "You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus.",
  "If Zama's network stops, your money cannot be read or cashed out until it returns; it can be stuck.",
  "Everyone needs a little BNB for fees, including the person being paid.",
  "Money in the pool is lent out through Venus; Venus's own risks apply.",
];

const CI_BADGE = `https://img.shields.io/github/actions/workflow/status/${new URL(REPO).pathname.slice(1)}/ci.yml?branch=main&label=CI`;

export function LimitsPanel() {
  const d = shownDeployment();
  return (
    <section className="panel limits" data-testid="limits-panel">
      <IfSomethingFails />
      <h2>Limits</h2>
      <ul>{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      <p className="proof" data-testid="proof-links">
        <a href={`${REPO}/actions/workflows/ci.yml`} target="_blank" rel="noreferrer">
          {/* shields.io, because GitHub's own badge is blocked on a cross-origin isolated page. */}
          <img src={CI_BADGE} crossOrigin="anonymous" alt="CI status on GitHub" height="20" />
        </a>
        {d?.verified ? (
          <a href={`https://repo.sourcify.dev/97/${d.pool}`} target="_blank" rel="noreferrer">Verified source on Sourcify</a>
        ) : (
          <span>Source verification: not done yet</span>
        )}
        {d && d.pool && <a href={addressUrl(d.pool)} target="_blank" rel="noreferrer">Pool contract</a>}
        {onRescueDemo() ? (
          <a href={MAIN_POOL_URL}>Main pool</a>
        ) : (
          rescueDemo() && <a data-testid="rescue-demo-link" href={RESCUE_DEMO_URL}>Try a rescue: the demo pool with a two-minute deadline</a>
        )}
        <a data-testid="privacy-link" href={`${REPO}/blob/main/docs/PRIVACY.md`} target="_blank" rel="noreferrer">Privacy: who can read what, and what can be worked out</a>
        <a href={`${REPO}#readme`} target="_blank" rel="noreferrer">README</a>
        <a href={REPO} target="_blank" rel="noreferrer">Source code</a>
      </p>
      <ReplayHint after="and check it against the chain yourself." />
    </section>
  );
}
