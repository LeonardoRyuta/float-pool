import { CHAIN_NAME, MAIN_POOL_URL, onRescueDemo, rescueWait, shownDeployment } from "../../app/env";

/** On the pages where money goes in or a wallet is chosen. */
export function RescueDemoNote() {
  if (!onRescueDemo()) return null;
  const d = shownDeployment();
  return (
    <section className="panel" data-testid="rescue-demo-note">
      <h2>This is the rescue demo pool</h2>
      {d ? (
        <p>
          The short-delay demo deployment: the same contracts as the main pool, with a rescue deadline of {rescueWait(d)} instead of one
          hour, so that a rescue can be tried out. When a round here is closed and nobody settles it in time, "Rescue this round" appears for
          anyone. Balances here are separate from the main pool, and our keeper and house wallets do not take part.
        </p>
      ) : (
        <p>It is not deployed on {CHAIN_NAME} yet.</p>
      )}
      <p><a href={MAIN_POOL_URL}>Go to the main pool</a></p>
    </section>
  );
}
