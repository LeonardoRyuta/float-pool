// What happens when something fails, each line with a test, a contract or a recorded run behind it.
import { Link } from "react-router-dom";
import { bundledRuns } from "../../app/cast";
import { LOCAL, onRescueDemo, REPO, rescueWait, shownDeployment } from "../../app/env";
import "./safety.css";

const code = (path: string) => `${REPO}/blob/main/${path}`;

export function IfSomethingFails() {
  const d = shownDeployment();
  const rescue = bundledRuns.find((r) => r.name.startsWith("rescue"));
  const out = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
  return (
    <div className="if-fails" data-testid="if-fails">
      <h3>If something fails</h3>
      <ul>
        <li>
          <b>Venus refuses the transfer.</b> The whole settlement fails and nothing moves; the round's net is public by then. After {rescueWait(d)} anyone can rescue the round. {out(code("test/safety/refusals.test.ts"), "The test")}
        </li>
        <li>
          <b>Zama's network never answers.</b> After {rescueWait(d)} anyone can rescue the round and every member gets their exact amount back, still sealed. Reading it or cashing it out waits for the network.{" "}
          {rescue ? <Link to={`/replay/${rescue.name}`}>Our staged run on {onRescueDemo() ? "the main" : "this"} pool</Link> : <>{out(code("test/unit/rounds.test.ts"), "The test")}{!LOCAL && " (a real run is not recorded yet)"}</>}
        </li>
        <li>
          <b>The rate moves.</b> It is fixed when the round closes. If it moves too far before the settlement, the settlement fails and the round can be rescued. Rounding favours the pool as a whole. {out(code("test/safety/holdings.test.ts"), "The test")}
        </li>
        <li>
          <b>We disappear.</b> No owner, no upgrade, and our keeper has no special rights: anyone can close, settle, pay out or rescue a round.{" "}
          {d?.verified ? out(`https://repo.sourcify.dev/97/${d.pool}`, "The verified source") : out(code("contracts/src/FloatPool.sol"), "The source")}
        </li>
      </ul>
    </div>
  );
}
