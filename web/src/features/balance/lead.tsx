// Your money: sealed until you ask, then opened with one signature and kept current. The figure on top is what earns, the
// pool balance; private dollars, which do not, and the sum of both are below it.
import { formatDollars, sharesToDollars } from "@float/core";
import { useEffect } from "react";
import { CHAIN_NAME, LOCAL, shownDeployment } from "../../app/env";
import { useChainDown, usePool } from "../../app/queries";
import { useSigner } from "../../app/signer";
import { Pending } from "../../components/Pending";
import { SealedAmount } from "../../components/SealedAmount";
import { Money, More, Sealed, Sentence } from "../../ui";
import { AsksToShow } from "../actions/asks";
import { askForFigures, isZero, useFigures } from "../actions/figures";
import { whyNotOpened } from "../actions/session";
import { useWaitingRounds } from "../round/next";
import { listRounds } from "../round/status";
import { Earning, Position } from "./position";
import { ReceivedLine, USUAL } from "./received";
import "./balance.css";

/** As the parts are shown, to the cent, so that the total is always their sum on screen. */
const cents = (units: bigint) => ((units + 5_000n) / 10_000n) * 10_000n;

/** What the pool balance is worth: undefined while it is sealed, and while a newer one is being opened. */
export function usePoolBalance(): { units?: bigint; opening: boolean } {
  const { figures, updating, wanted, failed } = useFigures();
  const rate = usePool(shownDeployment()).data?.exchangeRate;
  const units = figures && !updating && rate !== undefined ? sharesToDollars(figures.shareUnits, rate) : undefined;
  return { units, opening: wanted && !failed && units === undefined };
}

/** The sentence /pay begins with. */
export function YouHave() {
  const { units, opening } = usePoolBalance();
  return (
    <div className="task-said">
      <Sentence>
        You have {units === undefined ? <Sealed size="figure" state={opening ? "decrypting" : "sealed"} /> : <span data-testid="bal-pool"><Money units={units} size="figure" mine unit /></span>}{" "}
        {/* While it is sealed nobody here knows that it is not zero. */}
        {!units ? "in the pool." : LOCAL ? "on Venus." : "earning on Venus."}
      </Sentence>
    </div>
  );
}

/** The button that opens the balance, while nobody has pressed it or after it did not open, and then why not. */
export function ShowBalance({ main }: { main?: boolean }) {
  const { signer } = useSigner();
  const down = useChainDown(shownDeployment());
  const { wanted, failed, error, retry } = useFigures();
  if (!signer || (wanted && !failed)) return null;
  return (
    <>
      {failed && <p className="ui-wrong" role="alert" data-testid="not-opened">{down ? `Your balance cannot be opened while this page cannot reach ${CHAIN_NAME}.` : whyNotOpened(error, "your balance")} Nothing has moved.</p>}
      <p className="buttons"><button type="button" className={`button ${main ? "" : "secondary"}`} data-testid="show-balance" onClick={() => (failed ? retry() : askForFigures(signer.address))}>Show my balance</button></p>
    </>
  );
}

/** What else belongs to the balance: how the pool's part grows, what is outside it, and what waits in a round. */
export function MoreBalance() {
  const d = shownDeployment();
  const { signer } = useSigner();
  const { figures } = useFigures();
  const { units } = usePoolBalance();
  const waiting = useWaitingRounds(d, signer?.address);
  if (!d || !figures || units === undefined) return null;
  return (
    <More title="Private dollars and interest">
      {units > 0n && <Earning d={d} poolUnits={units} />}
      <p>Private dollars, not on Venus and not earning: <b data-testid="bal-private-dollars">{formatDollars(figures.privateDollarUnits)}</b></p>
      {waiting.length > 0 && <p data-testid="bal-waiting">Not counted here: what you have waiting in {listRounds(waiting)}.</p>}
    </More>
  );
}

/**
 * `second`: the form above it holds the first step, so its button is not the main one. `tucked`: what a balance is made of
 * (put in, earned, how fast it grows) stands behind a click.
 */
export function BalanceCard({ second, tucked }: { second?: boolean; tucked?: boolean }) {
  const d = shownDeployment();
  const { signer } = useSigner();
  const rate = usePool(d).data?.exchangeRate;
  const down = useChainDown(d);
  const own = useFigures();
  const { wanted, handles, figures, updating, failed, error, retry } = own;
  const waiting = useWaitingRounds(d, signer?.address);
  // Whoever comes to see what they were paid should not have to ask for it. Only a guest wallet arrives so, and it signs by itself.
  const paid = signer?.paid ? signer.address : undefined;
  useEffect(() => {
    if (paid) askForFigures(paid);
  }, [paid]);
  if (!d || !signer || !handles || (isZero(handles.share) && isZero(handles.dollar))) return null;
  const open = figures && rate !== undefined;
  const state = wanted && !failed ? "decrypting" : "sealed";
  const stale = !!open && updating && !failed;
  const inPool = open ? sharesToDollars(figures.shareUnits, rate) : 0n;
  const pool = <b data-testid="bal-pool">{formatDollars(inPool)} U</b>;
  const dollars = open && <b data-testid="bal-private-dollars">{formatDollars(figures.privateDollarUnits)}</b>;
  const [inPoolSays, dollarsSay] = [LOCAL ? "In the pool, on Venus" : "In the pool, earning on Venus", "Private dollars, not on Venus and not earning"];
  // What earns comes first. Someone with nothing in the pool sees their private dollars there.
  const poolLeads = inPool > 0n;
  // Sealed, it is one row, so that the next step below it is on the first screen as well. Opened, it has more to say.
  const row = !open && !signer.paid;

  return (
    <section className={`panel balance ${signer.paid ? "was-paid" : ""} ${row ? "balance-row" : ""}`} id="balance">
      <h2>{signer.paid ? "You were paid" : "Your hidden money"}</h2>
      <ReceivedLine figures={own} />
      {open && <p className="lead-label">{poolLeads ? inPoolSays : dollarsSay}</p>}
      <div className="balance-line">
        <span className={`figure ${stale ? "stale" : ""}`} data-testid="bal-lead">
          {open ? (poolLeads ? pool : dollars) : <SealedAmount state={state} size={row ? undefined : "large"} />}
        </span>
        {stale && <span className="updating" data-testid="bal-updating"><Pending step="Updating" usual={USUAL} /></span>}
        {!wanted && <button className={`button ${second ? "secondary" : ""}`} data-testid="show-balance" onClick={() => askForFigures(signer.address)}>Show my balance</button>}
      </div>
      {!wanted && <AsksToShow />}
      {!tucked && open && !stale && figures.shareUnits > 0n && <Earning d={d} poolUnits={inPool} />}
      {open && (
        <ul className={`split ${stale ? "stale" : ""}`}>
          <li className="private-line">{poolLeads ? <>{dollarsSay}: {dollars}</> : <>{inPoolSays}: {pool}</>}</li>
          <li>Together: <b data-testid="bal-total">{formatDollars(cents(inPool) + cents(figures.privateDollarUnits))} U</b></li>
        </ul>
      )}
      {waiting.length > 0 && !stale && (
        <p className="hint" data-testid="bal-waiting">Not counted here: what you have waiting in {listRounds(waiting)}.</p>
      )}
      {open && !updating && !tucked && <Position d={d} me={signer.address} shareUnits={figures.shareUnits} handle={handles.share} rate={rate} />}
      {tucked && open && !updating && (
        <More title="Position and interest">
          {figures.shareUnits > 0n && <Earning d={d} poolUnits={inPool} />}
          <Position d={d} me={signer.address} shareUnits={figures.shareUnits} handle={handles.share} rate={rate} />
        </More>
      )}
      {stale && <p className="hint">These are the figures from before the last change. The new ones are being opened.</p>}
      {wanted && updating && !failed && !open && <Pending step={`${LOCAL ? "The mock" : "Zama's network"} is opening your balance for you`} usual={USUAL} />}
      {failed && (
        <p className="warn" role="alert">
          {down ? `Your balance cannot be opened while this page cannot reach ${CHAIN_NAME}.` : whyNotOpened(error, "your balance")} Nothing has moved. <button className="quiet" onClick={retry}>Try again</button>
        </p>
      )}
    </section>
  );
}
