import { Link } from "react-router-dom";
import { useOursOnScreen } from "../app/cast";
import { LOCAL } from "../app/env";

export function TopBar() {
  const ours = useOursOnScreen();
  return (
    <header className="topbar">
      <Link to="/" className="wordmark">Float</Link>
      <span>BSC testnet. Test dollars (U). Not real money.</span>
      {LOCAL && (
        <span className="badge" data-testid="local-mock-badge">
          Local mock chain: nothing here is encrypted for real
        </span>
      )}
      {ours && <span className="ours" data-testid="ours-label">All wallets on this screen are ours (test wallets).</span>}
    </header>
  );
}
