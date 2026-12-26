// The technical panel: the live check that a round's two totals cannot be publicly decrypted, and what is new here.
import { readSealProof, type Address, type TotalSeal } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { pc } from "../../app/env";
import { Pending } from "../../components/Pending";
import { FIXTURE_LABEL, roundIds, type Replay } from "./data";

function says(total: TotalSeal, nobody: string) {
  if (total.empty) return `${nobody}, so there is no ciphertext.`;
  const reader = total.allowedToPool ? "readable by the pool contract" : "NOT readable by the pool contract";
  const others = total.allowedToOthers.length ? `ALSO readable by ${total.allowedToOthers.join(", ")}` : "and by none of this run's wallets";
  return `${total.publiclyDecryptable ? "PUBLICLY DECRYPTABLE" : "not publicly decryptable"}, ${reader}, ${others}.`;
}

function Seal({ replay: { run, fixture }, id }: { replay: Replay; id: number }) {
  const others = run.wallets.map((w) => w.address as Address);
  const proof = useQuery({
    queryKey: ["replay-seal", fixture, run.name, id],
    queryFn: async () => ({ ...(await readSealProof(pc, run.deployment, id, others)), at: new Date().toLocaleTimeString() }),
  });
  if (proof.isError) return <p>Round {id}: the access list could not be read. Not re-checked.</p>;
  if (!proof.data) return <Pending step={`Asking Zama's access control list about round ${id}`} />;
  return (
    <div data-testid="seal-proof">
      <p><b>Round {id} join total:</b> {says(proof.data.joinTotal, "Nobody joined")}</p>
      <p><b>Round {id} exit total:</b> {says(proof.data.exitTotal, "Nobody left")}</p>
      <p><b>Net:</b> {proof.data.net.publiclyDecryptable ? "publicly decryptable." : "not decryptable yet."}</p>
      <p className="empty">
        {fixture ? `${FIXTURE_LABEL}: these answers came from the test harness.` : `Checked on chain at ${proof.data.at}.`}
      </p>
    </div>
  );
}

export function Technical({ replay }: { replay: Replay }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel">
      <h2>Technical details</h2>
      <p>In a round, Zama's key network decrypts only the difference for everyone to read.</p>
      <table className="decrypt" data-testid="delta-table">
        <caption>What is new</caption>
        <tbody>
          <tr><th scope="row">Zama's vault and OpenZeppelin's batcher</th><td>A sum in one direction.</td></tr>
          <tr><th scope="row">Float</th><td>Joins are netted against exits under encryption; only the net and its direction are opened.</td></tr>
          <tr><th scope="row">Float</th><td>The net goes into, or comes out of, a live Venus market, and the pool share is paid on with sealed amounts.</td></tr>
        </tbody>
      </table>
      <button className="quiet" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide the sealed-totals check" : "Check that the totals are sealed"}
      </button>
      {open && roundIds(replay.run).map((id) => <Seal key={id} replay={replay} id={id} />)}
    </section>
  );
}
