import { useLiveRate } from "../app/queries";
import { Reading } from "./Reading";
import { UNANSWERED, useReadAge } from "./ReadAge";
import { LOCAL, shownDeployment } from "../app/env";

export function LiveRate() {
  const rate = useLiveRate(shownDeployment());
  const age = useReadAge(rate);
  return (
    <p className="live-rate" data-testid="live-rate">
      {LOCAL ? (
        "The local mock market has no rate model, so it shows no interest."
      ) : (
        <>
          Venus's supply rate{age && `, read ${age.ago}`}: <b>{rate.data === undefined ? <Reading inline /> : `${rate.data.toFixed(2)}% a year`}</b>. This test
          market is small; our own deposits lower its rate.{age?.unanswered && ` ${UNANSWERED}`}
        </>
      )}
    </p>
  );
}
