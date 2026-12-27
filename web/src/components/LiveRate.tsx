import { useLiveRate } from "../app/queries";
import { Reading } from "./Reading";
import { LOCAL, shownDeployment } from "../app/env";

export function LiveRate() {
  const rate = useLiveRate(shownDeployment());
  return (
    <p className="live-rate" data-testid="live-rate">
      {LOCAL ? (
        "The local mock market has no rate model, so it shows no interest."
      ) : (
        <>
          The live Venus rate: <b>{rate.data === undefined ? <Reading inline /> : `${rate.data.toFixed(2)}% a year`}</b>. This test
          market is small; our own deposits lower its rate.
        </>
      )}
    </p>
  );
}
