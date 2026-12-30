import { Link } from "react-router-dom";
import { paths } from "../app/paths";
import { BalanceCard } from "../features/balance/lead";
import { Page } from "../ui";
import { WithWallet } from "./WithWallet";

export function ReceivedPage() {
  return (
    <Page title="Received">
      <WithWallet>
        <BalanceCard />
        <p className="buttons"><Link to={paths.pay}>Pay someone</Link> <Link to={paths.takeOut}>Leave the pool</Link> <Link to={paths.cashOut}>Cash out</Link></p>
      </WithWallet>
    </Page>
  );
}
