// What this wallet was paid last, once it is opened.
import { useEffect } from "react";
import { useSigner } from "../app/signer";
import { askForFigures } from "../features/actions/figures";
import { ShowBalance, usePoolBalance } from "../features/balance/lead";
import { Received } from "../features/balance/received";
import { Page } from "../ui";
import { WithWallet } from "./WithWallet";
import "./pay.css";

export function ReceivedPage() {
  const { signer } = useSigner();
  const { units } = usePoolBalance();
  // Whoever comes to see what they were paid should not have to ask for it. Only a guest wallet arrives so, and it signs by itself.
  const paid = signer?.paid ? signer.address : undefined;
  useEffect(() => {
    if (paid) askForFigures(paid);
  }, [paid]);
  if (!signer) return <Page title="Received"><WithWallet>{null}</WithWallet></Page>;
  return <Page><Received key={signer.address} inPool={units}><ShowBalance main /></Received></Page>;
}
