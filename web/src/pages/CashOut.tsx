import { CashOut } from "../features/actions/cash-out";
import { BalanceCard } from "../features/balance/lead";
import { Page } from "../ui";
import { WithForms, WithWallet } from "./WithWallet";

export function CashOutPage() {
  return (
    <Page title="Cash out">
      <WithWallet>
        <BalanceCard />
        <WithForms needs="hasDollars">{({ d, me, balance }) => <CashOut d={d} me={me} balance={balance} />}</WithForms>
      </WithWallet>
    </Page>
  );
}
