import { Link } from "react-router-dom";
import { useOursOnScreen } from "../app/cast";
import { LOCAL, onRescueDemo } from "../app/env";

export function TopBar() {
  const ours = useOursOnScreen();
  return (
    <header className="topbar">
      <Link to="/" className="wordmark">Float</Link>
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
