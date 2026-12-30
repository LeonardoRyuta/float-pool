// A cash-out or public exit that stopped half way: the box with its button, and the line that leads there from other pages.
import { formatDollars, type Address, type Deployment } from "@float/core";
import { Link } from "react-router-dom";
import { shownDeployment } from "../../app/env";
import { paths } from "../../app/paths";
import { useSigner } from "../../app/signer";
import { Asks } from "./asks";
import { useRecord, type Unfinished as Kept } from "./member";
import { finishUnfinished } from "./money";
import { Progress } from "./parts";
import { useRun, useTask } from "./session";

/** What is unfinished, and that it is not lost. */
const Says = ({ of }: { of: Kept }) => (
  <>
    Your {of.kind === "cashOut" ? "cash-out" : "exit in public"} is not finished: you asked for{" "}
    {formatDollars(BigInt(of.dollarUnits))} U. The money is yours; the last step is missing.
  </>
);

/** A cash-out or public exit that stopped half way: closed tab, slow network, refused signature. */
export function Unfinished({ d, me }: { d: Deployment; me: Address }) {
  const run = useRun();
  const task = useTask();
  const { unfinished } = useRecord(d.pool, me);
  if (!unfinished || (task && task.key !== "unfinished")) return null;
  return (
    <div className="unfinished" data-testid="unfinished">
      <p><Says of={unfinished} /></p>
      <Asks tx={unfinished.kind === "cashOut" ? 1 : 2} upTo={unfinished.kind !== "cashOut"} />
      <button className="button" data-testid="finish-exit" disabled={!!task} onClick={() => run("unfinished", "Picking it up", finishUnfinished)}>Finish it</button>
      <Progress of="unfinished" />
    </div>
  );
}

/** For the frame of a page that has not the box. */
export function UnfinishedReminder() {
  const { signer } = useSigner();
  const task = useTask();
  const { unfinished } = useRecord(shownDeployment()?.pool, signer?.address);
  if (!unfinished || task) return null; // while something runs, its own step is said
  return <p className="frame-line" data-testid="unfinished-reminder"><Says of={unfinished} /> <Link to={paths.cashOut}>Finish it</Link></p>;
}
