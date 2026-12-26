import { useOpenCard } from "../app/card";
import { useSigner } from "../app/signer";
import { useActivity } from "../app/stores";

export function ActivityList() {
  const { signer } = useSigner();
  const openCard = useOpenCard();
  const list = useActivity(signer?.address);
  return (
    <section className="panel">
      <h2>Your activity</h2>
      {list.length === 0 ? (
        <p className="empty">{signer ? "Transactions you send from this browser appear here." : "Choose a wallet to keep a list of what you send."}</p>
      ) : (
        <ul className="activity">
          {list.map((a) => (
            <li key={a.hash} data-testid="activity-row">
              <span>{a.title}{a.detail && <b> {a.detail}</b>}</span>
              <time dateTime={a.at}>{new Date(a.at).toLocaleTimeString()}</time>
              <button className="quiet" onClick={() => openCard(a.hash)}>Receipt</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
