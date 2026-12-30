// What the short pages leave out, in one place, with a link to everything that is told in full elsewhere.
import { Link } from "react-router-dom";
import { SUBHEAD, TRUST_LINE } from "../app/copy";
import { REPO } from "../app/env";
import { paths } from "../app/paths";
import { AloneOrRound } from "../components/AloneOrRound";
import { Demand } from "../components/Demand";
import { EarnedLine } from "../components/EarnedLine";
import { NetLine } from "../components/NetLine";
import { ReplayHint } from "../components/ReplayLink";
import { Page } from "../ui";
import "./home.css";

export function HowPage() {
  return (
    <Page cover="slim" title="How this works">
      <div className="home">
        <p className="subhead" data-testid="subhead">{SUBHEAD}</p>
        <p><Link to={paths.outside}>What an outsider sees</Link></p>
        <AloneOrRound id="why-rounds" heading="h2" more={<a href={`${REPO}/blob/main/contracts/src/FloatPool.sol`} target="_blank" rel="noreferrer">Read the contract</a>} />
        <NetLine />
        <EarnedLine />
        <p className="trust" data-testid="trust-line">{TRUST_LINE}</p>
        <p><Link to={paths.limits}>All limits, and what happens when something fails</Link></p>
        <p><Link to={paths.networkDetails}>Private network</Link></p>
        <ReplayHint after="and check it against the chain yourself." />
        <Demand />
      </div>
    </Page>
  );
}
