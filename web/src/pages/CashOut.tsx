import { shownDeployment } from "../app/env";
import { useSigner } from "../app/signer";
import { CashOutTask } from "../features/actions/cash-out";
import { Page } from "../ui";
import { WithWallet } from "./WithWallet";
import "./pay.css";
import "./out.css";

export function CashOutPage() {
  const { signer } = useSigner();
  const d = shownDeployment();
  if (!signer || !d) return <Page title="Cash out"><WithWallet>{null}</WithWallet></Page>;
  return <Page><CashOutTask key={signer.address} d={d} me={signer.address} /></Page>;
}
