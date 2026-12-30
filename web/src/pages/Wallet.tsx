import { Link } from "react-router-dom";
import { paths } from "../app/paths";
import { useSigner } from "../app/signer";
import { useCast } from "../app/cast";
import { ActivityList } from "../components/ActivityList";
import { PositionCard } from "../components/PositionCard";
import { BalanceCard } from "../features/balance/lead";
import { MyPayments } from "../features/payments";
import { SignerLine } from "../features/wallets/signer-line";
import { Page } from "../ui";
import { WithWallet } from "./WithWallet";

export function WalletPage() {
  const { signer } = useSigner();
  const { labels } = useCast();
  return (
    <Page cover="slim" title={(signer && labels[signer.address]?.label) ?? "Wallet"}>
      <WithWallet>
        <SignerLine />
        <BalanceCard />
        <PositionCard />
        <ActivityList />
        <MyPayments />
        <p><Link to={paths.reader}>Let somebody read</Link></p>
      </WithWallet>
    </Page>
  );
}
