// The wallet in use: whose it is, its whole address, what it holds. The rest is behind a click.
import { Link } from "react-router-dom";
import { useCast } from "../app/cast";
import { paths } from "../app/paths";
import { useSigner } from "../app/signer";
import { useActivity } from "../app/stores";
import { ActivityList } from "../components/ActivityList";
import { Fold } from "../components/Fold";
import { PositionCard } from "../components/PositionCard";
import { BalanceCard } from "../features/balance/lead";
import { MyPayments } from "../features/payments";
import { RescueDemoNote } from "../features/wallets/rescue-demo";
import { SignerLine } from "../features/wallets/signer-line";
import { StillReading } from "../features/wallets/still-reading";
import { Page } from "../ui";
import { WithWallet } from "./WithWallet";

export function WalletPage() {
  const { signer } = useSigner();
  const { labels } = useCast();
  const sent = useActivity(signer?.address).length;
  return (
    <Page cover="slim" title={(signer && labels[signer.address]?.label) ?? "Wallet"}>
      <WithWallet>
        <StillReading />
        <RescueDemoNote />
        <SignerLine />
        <BalanceCard tucked />
        <PositionCard />
        {sent > 0 && (
          <Fold title={`Your activity and payments (${sent})`} id="history">
            <ActivityList />
            <MyPayments />
          </Fold>
        )}
        <p><Link to={paths.reader}>Let somebody read</Link></p>
      </WithWallet>
    </Page>
  );
}
