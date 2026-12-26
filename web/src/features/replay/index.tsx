import { bundledRuns } from "../../app/cast";

/** Placeholder until WP-22. */
export const ReplayPage = () => (
  <main className="replay">
    <h1>Replay a real round</h1>
    <p>{bundledRuns.length === 0 ? "No run has been recorded on the testnet yet, so there is nothing to replay." : "The replay view is not built yet."}</p>
  </main>
);
