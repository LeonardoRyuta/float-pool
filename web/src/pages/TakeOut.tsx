import { Leave } from "../features/actions/take-out";
import { Page } from "../ui";
import { WithForms, WithWallet } from "./WithWallet";

export function TakeOutPage() {
  return (
    <Page title="Leave the pool">
      <WithWallet>
        <WithForms needs="hasPool">{({ worth, waiting }) => <Leave worth={worth} waiting={waiting} />}</WithForms>
      </WithWallet>
    </Page>
  );
}
