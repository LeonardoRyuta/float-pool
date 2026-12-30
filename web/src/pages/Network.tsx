import { Link } from "react-router-dom";
import { paths } from "../app/paths";
import { NetworkChoice } from "../components/PrivateNetwork";
import { Page } from "../ui";
import "./app.css";

/** While it is on, the strip in the frame says how it stands. */
export function NetworkPage() {
  return (
    <Page title="Private network">
      <div className="you">
        <NetworkChoice />
        <p><Link to={paths.networkDetails}>What this hides, what it does not, and where this page's requests went</Link></p>
      </div>
    </Page>
  );
}
