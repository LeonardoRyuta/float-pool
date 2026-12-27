import { Link } from "react-router-dom";
import { useOursOnScreen } from "../app/cast";
import { LOCAL, onRescueDemo } from "../app/env";

/** web/public/mark.svg without its empty margin. The word beside it is the link's name. */
const Mark = () => (
  <svg viewBox="4 12 56 40" aria-hidden="true">
    <g transform="translate(4 12)"><clipPath id="float-mark"><rect width="56" height="40" rx="4"/></clipPath><g clipPath="url(#float-mark)"><rect width="56" height="40" fill="#2743c9"/><path d="M-40 40l40 -40M-40 0l40 40M-35 40l40 -40M-35 0l40 40M-30 40l40 -40M-30 0l40 40M-25 40l40 -40M-25 0l40 40M-20 40l40 -40M-20 0l40 40M-15 40l40 -40M-15 0l40 40M-10 40l40 -40M-10 0l40 40M-5 40l40 -40M-5 0l40 40M0 40l40 -40M0 0l40 40M5 40l40 -40M5 0l40 40M10 40l40 -40M10 0l40 40M15 40l40 -40M15 0l40 40M20 40l40 -40M20 0l40 40M25 40l40 -40M25 0l40 40M30 40l40 -40M30 0l40 40M35 40l40 -40M35 0l40 40M40 40l40 -40M40 0l40 40M45 40l40 -40M45 0l40 40M50 40l40 -40M50 0l40 40M55 40l40 -40M55 0l40 40" stroke="#fff" strokeOpacity=".34" strokeWidth="0.8" fill="none"/><path d="M-1 -1L28 18L57 -1" fill="#2743c9" stroke="#fff" strokeWidth="3" strokeLinejoin="round"/></g><rect x="6" y="22" width="26" height="12" rx="1.5" fill="#fff"/><path d="M10 28h14" stroke="#102a33" strokeWidth="3"/></g>
  </svg>
);

export function TopBar() {
  const ours = useOursOnScreen();
  return (
    <header className="topbar">
      <Link to="/" className="wordmark"><Mark />Float</Link>
      <span>{LOCAL ? "" : "BSC testnet. "}Test dollars (U). Not real money.</span>
      {LOCAL && (
        <span className="badge" data-testid="local-mock-badge">
          Local mock chain: nothing here is encrypted for real
        </span>
      )}
      {onRescueDemo() && <span className="badge" data-testid="rescue-demo-badge">Rescue demo pool, not the main pool</span>}
      {ours !== "none" && (
        <span className="ours" data-testid="ours-label">
          {ours === "all" ? "All wallets on this screen are ours (test wallets)." : "Wallets with a name are ours (test wallets)."}
        </span>
      )}
    </header>
  );
}
