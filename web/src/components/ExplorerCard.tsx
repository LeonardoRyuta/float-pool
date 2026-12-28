// "What the explorer shows": who, to whom, and an amount or a sealed pill, from the real receipt.
import { explainTx, type CardRow } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fixtureDeployment } from "../app/card";
import { useCast, useSeen } from "../app/cast";
import { LOCAL, shownDeployment, pc } from "../app/env";
import { Pending } from "./Pending";
import { NoAnswer } from "./Reading";
import { SealedAmount } from "./SealedAmount";
import { WhoCanOpen } from "./WhoCanOpen";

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

/** `who`: with "Who can open this?" already open. */
export function ExplorerCard({ hash, who, onClose }: { hash: `0x${string}`; who?: boolean; onClose(): void }) {
  const cast = useCast();
  const fixture = fixtureDeployment();
  const d = fixture ?? shownDeployment();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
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

  return (
    <dialog ref={ref} className="card-dialog" data-testid="explorer-card" onClose={onClose}>
      <div className="card-head">
        <h2>{card.data?.title ?? "What the explorer shows"}</h2>
        <button className="quiet" onClick={onClose}>Close</button>
      </div>
      {!d && <p>There is no Float pool on this chain to read the transaction against yet.</p>}
      {card.isFetching && !card.data && <Pending step="Reading the receipt from the chain" />}
      {card.isError && <p><NoAnswer who="The RPC" /> Close the card and open it again.</p>}
      {card.data === null && <p>This node no longer serves a receipt for that transaction.</p>}
      {card.data && (
        <>
          <ul className="rows">{main.map((r, i) => <Row key={i} row={r} />)}</ul>
          {card.data.payment && !fixture && <WhoCanOpen start={who} hash={hash} payment={card.data.payment} block={card.data.block} />}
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
              ? "Test fixture: a simulated settlement supplied by the test harness, not a real transaction."
              : LOCAL
                ? "Built from the receipt on the local mock chain. There is no block explorer for it."
                : "Built from the real transaction's receipt."}{" "}
            <span>Block {card.data.block}.</span>
          </p>
          {!LOCAL && !fixture && (
            <a className="button secondary" data-testid="explorer-open-bscscan" href={card.data.url} target="_blank" rel="noreferrer">
              Open on BscScan
            </a>
          )}
        </>
      )}
    </dialog>
  );
}
