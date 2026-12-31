import { useLocation, useParams } from "react-router-dom";
import { shownDeployment } from "../app/env";
import { useSigner } from "../app/signer";
import { FirstRound, RoundById } from "../features/round/page";
import { Page, Sentence } from "../ui";

/** The round in the address, or undefined for the one that comes first. */
export const useRoundId = () => {
  const { id } = useParams();
  return id && /^[1-9]\d{0,8}$/.test(id) ? Number(id) : undefined;
};

export function RoundPage() {
  const d = shownDeployment();
  const id = useRoundId();
  const { key } = useLocation(); // "Round" in the menu, pressed again, looks again which comes first
  const me = useSigner().signer?.address;
  return (
    <Page>
      {!d ? <Sentence>Round</Sentence> : id ? <RoundById d={d} id={id} /> : <FirstRound key={`${me} ${key}`} d={d} />}
    </Page>
  );
}
