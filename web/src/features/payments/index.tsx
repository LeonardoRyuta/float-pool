// The signer's own payments, from this browser's memory. The amounts are theirs: nobody can read them from the chain.
import { formatDollars, txUrl } from "@float/core";
import { useOpenCard } from "../../app/card";
import { useCast } from "../../app/cast";
import { LOCAL, shownDeployment } from "../../app/env";
import { useSigner } from "../../app/signer";
import { Who } from "../../components/Who";
import { useRecord, type Payment } from "../actions/member";
import "./payments.css";

function csv(payments: Payment[], nameOf: (p: Payment) => string) {
  const quote = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const rows = payments.map((p) => [p.at, nameOf(p), p.to, formatDollars(BigInt(p.dollarUnits)), p.hash, LOCAL ? "" : txUrl(p.hash)]);
  return [["date", "name", "to", "amount (test U)", "transaction", "link"], ...rows].map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n";
}

export function MyPayments() {
  const { signer } = useSigner();
  const d = shownDeployment();
  const cast = useCast();
  const openCard = useOpenCard();
  const { payments } = useRecord(d?.pool, signer?.address);
  if (!signer || !payments.length) return null;

  const download = () => {
    const url = URL.createObjectURL(new Blob([csv(payments, (p) => cast.labels[p.to]?.label ?? "")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "float-payments.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <section className="panel" data-testid="my-payments">
      <h2>My payments</h2>
      <ul className="payments">
        {payments.map((p) => (
          <li key={p.hash}>
            <time dateTime={p.at}>{new Date(p.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
            <Who address={p.to} />
            <b>Sent {formatDollars(BigInt(p.dollarUnits))}</b>
            <button className="quiet" onClick={() => openCard(p.hash)}>Transaction</button>
          </li>
        ))}
      </ul>
      <p className="hint">Kept in this browser only. Outsiders see that you paid, whom and when, but not how much.</p>
      <p><button className="button secondary" data-testid="download-csv" onClick={download}>Download for your accountant</button></p>
    </section>
  );
}
