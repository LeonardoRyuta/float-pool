import { shownDeployment } from "../app/env";
import { PutMoneyIn } from "../features/actions/add";
import { NoCompany } from "../features/round/company";
import { OutOfGas } from "../features/round/gas";
import { Page } from "../ui";
import { WithForms, WithWallet } from "./WithWallet";

export function AddPage() {
  const d = shownDeployment();
  return (
    <Page title="Add to the pool">
      <WithWallet>
        {d && <><OutOfGas /><NoCompany d={d} /></>}
        <WithForms>{(forms) => <PutMoneyIn forms={forms} />}</WithForms>
      </WithWallet>
    </Page>
  );
}
