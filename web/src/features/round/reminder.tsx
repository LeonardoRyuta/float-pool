// The line on every page that has no round on it: a round of your own waits for a press. Nothing while there is none to press.
import { Link } from "react-router-dom";
import { captureMode, shownDeployment } from "../../app/env";
import { roundPath } from "../../app/paths";
import { useSigner } from "../../app/signer";
import { useTask } from "../actions/session";
import { useNext } from "./next";

function Waiting() {
  const next = useNext(shownDeployment());
  const task = useTask();
  if (!next?.mine || task || !["finish", "retry", "rescue", "payout"].includes(next.status.action ?? "")) return null;
  // While we record, our keeper pays everyone out in those seconds.
  if (next.status.action === "payout" && captureMode()) return null;
  return <p className="frame-line" data-testid="round-reminder"><b>{next.status.headline}</b> <Link to={roundPath(next.round.id)}>See the round</Link></p>;
}

export function RoundReminder() {
  return useSigner().signer ? <Waiting /> : null;
}
