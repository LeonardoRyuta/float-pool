// "What the explorer shows": who, to whom, and an amount or a sealed pill, from the real receipt.
import { explainTx, type CardRow } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { getAddress } from "viem";
import { fixtureDeployment } from "../app/card";
import { GUEST_ROLE, useCast, useSeen } from "../app/cast";
import { LOCAL, shownDeployment, pc } from "../app/env";
import { Handle, Quiet, Sealed, Sentence, TxLine } from "../ui";
import { Pending } from "./Pending";
import { NoAnswer } from "./Reading";
import { SealedAmount } from "./SealedAmount";
import { WhoCanOpen } from "./WhoCanOpen";
import "./explorer-card.css";

function Row({ row }: { row: CardRow }) {
  const venus = row.role === "venus";
  const clear = row.amount.kind === "clear" ? row.amount.text : null;
  return (
    <li className={venus ? "row row-venus" : "row"} data-testid={venus ? "explorer-venus-row" : undefined}>
      {venus && clear ? (
        <p className="venus-line">
          Venus: {clear} {row.to === "Venus" ? "supplied" : "withdrawn"}
        </p>
      ) : null}
      <span className="route">
        {row.from} <span aria-label="to">→</span> {row.to}
      </span>
      {venus ? null : clear ? <SealedAmount state="open" text={clear} /> : <SealedAmount />}
    </li>
  );
}

/** Our label without the number of the cast, as on a cover. */
const plain = (name: string) => name.replace(/ \(test cast \d+\)$/, "");

/** `who`: with "Who can open this?" already open. */
export function ExplorerCard({ hash, who, onClose }: { hash: `0x${string}`; who?: boolean; onClose?(): void }) {
  const cast = useCast();
  const fixture = fixtureDeployment();
  const d = fixture ?? shownDeployment();
  const [open, setOpen] = useState(false);
  const labels = Object.fromEntries(Object.entries(cast.labels).map(([a, i]) => [a, i.label]));
  const card = useQuery({
    queryKey: ["card", d?.pool, hash, Object.keys(labels).length],
    queryFn: () => explainTx(pc, d!, hash, labels),
    enabled: !!d,
    placeholderData: (before) => (before?.hash === hash ? before : undefined), // names that load later do not empty the card
  });
  const rows = card.data?.rows ?? [];
  const main = rows.filter((r) => r.role !== "internal").sort((a, b) => Number(b.role === "venus") - Number(a.role === "venus"));
  const internal = rows.filter((r) => r.role === "internal");
  const names = rows.flatMap((r) => [r.from, r.to]);
  // Wallets without a label appear as a short address.
  useSeen(names.some((n) => n.startsWith("0x")) ? false : names.some((n) => Object.values(labels).includes(n)) || undefined);

  const payment = card.data?.payment;
  const paid = payment && rows.find((r) => r.role === "payment");
  const guests = payment ? [...new Set([payment.from, payment.to])].map((a) => cast.labels[getAddress(a)]).filter((i) => i?.role === GUEST_ROLE) : [];

  return (
    <section className="explorer" data-testid="explorer-card">
      {/* A payment's heading is its sentence, which fills the line: its "Close" stands below, beside the handle, where nothing can cover it. */}
      {!paid && (
        <div className="card-head">
          <h1>{card.data?.title ?? "What the explorer shows"}</h1>
          {onClose && <Quiet onClick={onClose}>Close</Quiet>}
        </div>
      )}
      {!d && <p>There is no Float pool on this chain to read the transaction against yet.</p>}
      {card.isFetching && !card.data && <Pending step="Reading the receipt from the chain" />}
      {card.isError && <p data-testid="explorer-no-answer"><NoAnswer who="The RPC" /> <button type="button" className="quiet" onClick={() => void card.refetch()}>Ask again</button></p>}
      {card.data === null && <p>This node no longer serves a receipt for that transaction.</p>}
      {card.data && (
        <>
          {paid ? (
            <div className="rows paid">
              <div className="row">
                {/* Who paid whom stays on one line: only "sealed" may go below it. Two addresses are set smaller, or they would not fit. */}
                <Sentence><span className={[paid.from, paid.to].some((n) => n.startsWith("0x")) ? "said said-long" : "said"}>{plain(paid.from)} paid {plain(paid.to)}</span> <Sealed size="figure" /></Sentence>
              </div>
            </div>
          ) : (
            <ul className="rows">{main.map((r, i) => <Row key={i} row={r} />)}</ul>
          )}
          <div className="facts">
            <Handle value={payment?.handle} label />
            {paid && onClose && <Quiet onClick={onClose}>Close</Quiet>}
            {!fixture && <TxLine hash={hash} block={card.data.block} linkTestId="explorer-open-bscscan" />}
          </div>
          {guests.length > 0 && <div className="guest-keys">{guests.map((g) => <p key={g!.label}>{plain(g!.label)}: its key is published.</p>)}</div>}
          {payment && !fixture && <WhoCanOpen start={who} hash={hash} payment={payment} block={card.data.block} />}
          {internal.length > 0 && (
            <>
              <button className="quiet" data-testid="explorer-internal" aria-expanded={open} onClick={() => setOpen(!open)}>
                {internal.length} internal {internal.length === 1 ? "move" : "moves"}
              </button>
              {open && <ul className="rows rows-internal">{internal.map((r, i) => <Row key={i} row={r} />)}</ul>}
            </>
          )}
          <p className="card-foot">
            {fixture
              ? `Test fixture: a simulated settlement supplied by the test harness, not a real transaction. Block ${card.data.block}.`
              : LOCAL
                ? "Built from the receipt on the local mock chain. There is no block explorer for it."
                : "Built from the real transaction's receipt."}
          </p>
        </>
      )}
    </section>
  );
}
