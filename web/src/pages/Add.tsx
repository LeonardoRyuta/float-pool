// Put money in: test dollars first, for a wallet that has none, then one amount and one button.
import { shownDeployment } from "../app/env";
import { useSigner } from "../app/signer";
import { Rail } from "../components/Rail";
import { PutMoneyIn } from "../features/actions/add";
import { isZero, useHandles } from "../features/actions/figures";
import { usePublicFacts } from "../app/queries";
import { NoCompany } from "../features/round/company";
import { OutOfGas } from "../features/round/gas";
import { useLastRounds } from "../features/round/panels";
import { nothingToFinish } from "../features/round/status";
import { RescueDemoNote } from "../features/wallets/rescue-demo";
import { SignerLine } from "../features/wallets/signer-line";
import { StillReading } from "../features/wallets/still-reading";
import { Page } from "../ui";
import { WithForms, WithWallet } from "./WithWallet";

/** For a wallet of the visitor's own that holds nothing yet: the three steps ahead of it. */
function Beginner() {
  const d = shownDeployment();
  const { signer } = useSigner();
  const facts = usePublicFacts(d, signer?.address).data;
  const handles = useHandles(d, signer?.address);
  const { previous, inCurrent, inLast } = useLastRounds(d);
  // Not before the balance is read: a wallet that has money must not flash them. Someone who was paid needs no beginning.
  const empty = !!signer && !signer.paid && !!handles && isZero(handles.share);
  // A rescued round has nothing left to finish: its member is back at joining, and is told why.
  const inRound = inCurrent || (inLast && !previous?.rescued);
  const rescued = !inRound && inLast ? previous?.id : undefined;
  if (!empty) return null;
  return (
    <>
      {signer.kind !== "guest" && <Rail current={!facts ? 0 : inRound ? 3 : facts.publicDollars > 0n || facts.madePrivate > 0n ? 2 : 1} />}
      {rescued && <p className="hint" data-testid="nothing-to-finish">{nothingToFinish(rescued)}</p>}
    </>
  );
}

export function AddPage() {
  const d = shownDeployment();
  return (
    <Page title="Add to the pool">
      <WithWallet>
        <StillReading />
        <RescueDemoNote />
        {d && <><OutOfGas /><NoCompany d={d} /></>}
        <Beginner />
        <WithForms>{(forms) => <PutMoneyIn forms={forms} />}</WithForms>
        <SignerLine />
      </WithWallet>
    </Page>
  );
}
