import { shownDeployment } from "../app/env";
import { useSigner } from "../app/signer";
import { TakeOutTask } from "../features/actions/take-out";
import { Page } from "../ui";
import { WithWallet } from "./WithWallet";
import "./pay.css";
import "./out.css";

export function TakeOutPage() {
  const { signer } = useSigner();
  const d = shownDeployment();
  if (!signer || !d) return <Page title="Leave the pool"><WithWallet>{null}</WithWallet></Page>;
  return <Page><TakeOutTask key={signer.address} d={d} me={signer.address} /></Page>;
}
