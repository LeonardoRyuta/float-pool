// Everything Float does not do, in full. The app links here from the claims; warnings stay at the buttons they are about.
import { Link } from "react-router-dom";
import { DecryptTable } from "../components/DecryptTable";
import { LimitsPanel } from "../components/LimitsPanel";
import { onRescueDemo } from "../app/env";
import { Page } from "../ui";
import "./limits.css";

export function LimitsPage() {
  return (
    <Page cover="slim">
    <div className="limits-page">
      <h1>Limits, and what happens when something fails</h1>
      {onRescueDemo() && <p>These are the rescue demo pool's figures.</p>}
      <LimitsPanel />
      <section className="panel"><DecryptTable /></section>
      <p><Link className="button" to="/app">Back to the app</Link></p>
    </div>
    </Page>
  );
}
