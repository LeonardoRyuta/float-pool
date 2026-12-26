// A position of one of our wallets, from a bundled run file. The value itself needs that wallet's decryption.
import { formatDollars } from "@float/core";
import { useOpenCard } from "../app/card";
import { recordedPosition } from "../app/cast";
import { useSigner } from "../app/signer";

export function PositionCard() {
  const { signer } = useSigner();
  const openCard = useOpenCard();
  const position = signer && recordedPosition(signer.address);
  if (!position) return null;
  const days = Math.floor((Date.now() - Date.parse(position.joinedAt)) / 86_400_000);
  return (
    <section className="panel" data-testid="position-card">
      <h2>Earning since {new Date(position.joinedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</h2>
      <p className="figure">{formatDollars(position.principalDollarUnits)} U</p>
      <p>put in, an amount we chose (not readable on chain). Real position, {days} days old, our wallet.</p>
      <button className="quiet" onClick={() => openCard(position.joinTx)}>See the join</button>
    </section>
  );
}
