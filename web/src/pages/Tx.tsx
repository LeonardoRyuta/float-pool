// One transaction as somebody without a wallet sees it. Whoever is signed in, the page is the same.
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { useCloseCard } from "../app/card";
import { isTxHash, paths } from "../app/paths";
import { ExplorerCard } from "../components/ExplorerCard";
import { Page } from "../ui";

export function TxPage() {
  const { hash } = useParams();
  const who = useSearchParams()[0].has("who");
  const close = useCloseCard();
  if (!isTxHash(hash)) return <Navigate replace to={paths.home} />;
  return <Page viewer="outsider"><ExplorerCard key={hash} hash={hash} who={who} onClose={close} /></Page>;
}
