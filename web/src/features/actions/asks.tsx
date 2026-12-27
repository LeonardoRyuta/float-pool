// How often the member's own wallet is about to ask for something, said beside the button that starts it. Counted from what
// the action will send and from the signatures this browser already holds (docs/NUMBERS.md has the measured table).
import { abis, type Address, type Deployment, type RoundView } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { pc, shownDeployment } from "../../app/env";
import { useSigner } from "../../app/signer";
import { zamaFor } from "../../app/zama";
import { EVERY, isZero, useHandles } from "./figures";

/** Whose sealed values are opened. The first time the wallet signs once for all three, and the signature is kept in this browser. */
type Opens = "dollars" | "shares" | "pool";

const times = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** `upTo`: somebody else may do part of it first. Says nothing for wallets that sign by themselves. */
export function Asks({ tx = 0, opens = [], upTo }: { tx?: number; opens?: Opens[]; upTo?: boolean }) {
  const { signer } = useSigner();
  const d = shownDeployment();
  const own = signer?.kind === "injected";
  const held = useQuery({
    queryKey: ["permits", d?.pool, signer?.address],
    enabled: own && !!d && opens.length > 0,
    refetchInterval: EVERY,
    queryFn: async () => {
      const zama = await zamaFor(signer!.walletClient);
      return { dollars: await zama.hasPermit(d!.dollars), shares: await zama.hasPermit(d!.shares), pool: await zama.hasPermit(d!.pool) };
    },
  }).data;
  if (!own || (opens.length > 0 && !held)) return null;
  const signatures = opens.some((c) => !held![c]) ? 1 : 0;
  const total = tx + signatures;
  if (!total) return null;
  const parts = [tx && times(tx, "transaction"), signatures && `${times(signatures, "signature")} (free) to open your own amounts`].filter(Boolean).join(", ");
  return (
    <p className="hint" data-testid="asks">
      Your wallet will ask {upTo && "up to "}{total === 1 ? "once" : `${total} times`}: {parts}.
    </p>
  );
}

/** Adding: allow the contract once, make 1,000 private when there is too little, join. Then your own row is opened. */
export function AsksToAdd({ d, me, wraps }: { d: Deployment; me: Address; wraps: boolean | undefined }) {
  const own = useSigner().signer?.kind === "injected";
  const allowed = useQuery({
    queryKey: ["allowance", d.dollars, me],
    enabled: own,
    queryFn: async () => (await pc.readContract({ address: d.underlying, abi: abis.erc20, functionName: "allowance", args: [me, d.dollars] })) >= 1000n * 10n ** 18n,
  }).data;
  if (allowed === undefined) return null;
  return <Asks tx={wraps === false ? 1 : allowed ? 2 : 3} opens={["dollars", "pool"]} upTo={wraps === undefined} />;
}

/** Opening the two balances. A balance that never existed has nothing to open. */
export function AsksToShow() {
  const d = shownDeployment();
  const handles = useHandles(d, useSigner().signer?.address);
  if (!handles) return null;
  return <Asks opens={[...(isZero(handles.share) ? [] : ["shares" as const]), ...(isZero(handles.dollar) ? [] : ["dollars" as const])]} />;
}

export function AsksToFinish({ round, unpaid }: { round: RoundView; unpaid?: Address[] }) {
  const before = round.state === "open" ? 2 : round.state === "closed" && !round.rescueOpen ? 1 : 0;
  return <Asks tx={before + (round.state !== "open" && unpaid ? unpaid.length : round.members.length)} upTo />;
}
