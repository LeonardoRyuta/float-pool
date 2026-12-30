import { Link } from "react-router-dom";
import { shownDeployment } from "../app/env";
import { paths } from "../app/paths";
import { WhatIsNew } from "../components/WhatIsNew";
import { RoundPanels } from "../features/round/panels";
import { Page } from "../ui";
import { OneRound, useRoundId } from "./Round";
import "./app.css";

export function RoundDetailsPage() {
  const d = shownDeployment();
  const id = useRoundId();
  return (
    <Page cover="slim" title="Round">
      <div className="you">
        {id ? <OneRound id={id} /> : d && <RoundPanels d={d} />}
        <WhatIsNew className="delta" />
        <p><Link to={paths.outside}>What an outsider sees</Link></p>
      </div>
    </Page>
  );
}
