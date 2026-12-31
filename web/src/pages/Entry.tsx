// The way in. Without a wallet: the ways to choose one. With one: on to the page for its first task, which is what arrived for
// somebody who came to see a payment, paying for a wallet with money in the pool, and putting money in for any other.
import { Link, Navigate, useLocation } from "react-router-dom";
import { LiveRate } from "../components/LiveRate";
import { Reading } from "../components/Reading";
import { LOCAL, onRescueDemo, shownDeployment } from "../app/env";
import { paths } from "../app/paths";
import { useSigner } from "../app/signer";
import { isZero, useHandles } from "../features/actions/figures";
import { NoCompany } from "../features/round/company";
import { OutOfGas } from "../features/round/gas";
import { WalletChooser } from "../features/wallets";
import { RescueDemoNote } from "../features/wallets/rescue-demo";
import { SignerLine } from "../features/wallets/signer-line";
import { StillReading } from "../features/wallets/still-reading";
import { Page } from "../ui";
import "./app.css";

export function Entry() {
  const d = shownDeployment();
  const { signer, elsewhere, error } = useSigner();
  const handles = useHandles(d, signer?.address);
  const { search } = useLocation();
  if (signer && d && handles) {
    const to = signer.paid ? paths.received : !isZero(handles.share) ? paths.pay : paths.add;
    return <Navigate replace to={{ pathname: to, search }} />;
  }
  return (
    <Page>
      <div className="you">
        <StillReading />
        <RescueDemoNote />
        {!elsewhere && d && <><OutOfGas /><NoCompany d={d} /></>}
        {signer ? (
          <>
            <SignerLine />
            {d && <p><Reading /></p>}
          </>
        ) : (
          <>
            <WalletChooser lead />
            {error && <p className="warn" role="alert">{error}</p>}
          </>
        )}
        {!d && !onRescueDemo() && (
          <section className="panel">
            <h2>{LOCAL ? "There is no pool on this local chain yet" : "The pool is not on the testnet yet"}</h2>
            <p className="empty">
              {LOCAL
                ? "Start `pnpm local`, then build the app again."
                : "The contracts are waiting for deployment. Until then this page reads only the live Venus market and shows no rounds."}
            </p>
          </section>
        )}
        {!elsewhere && (
          <>
            <LiveRate />
            <p><Link to={paths.outside} data-testid="outside-link">What an outsider sees</Link></p>
            <p className="limits-line" data-testid="limits-line">
              Testnet only, not audited. Addresses, each round's net, and what you make private or public are
              public. Two seats of three can work out the third. If Zama's network stops, your money waits for it.{" "}
              <Link to={paths.limits} data-testid="limits-link">All limits, and what happens when something fails</Link>
            </p>
          </>
        )}
      </div>
    </Page>
  );
}
