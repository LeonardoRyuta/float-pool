// Said before anything is added: our keeper or the wallet in use has no test BNB left. Read from the chain (app/fuel.ts).
import { onRescueDemo } from "../../app/env";
import { useSigner } from "../../app/signer";
import { ReplayHint } from "../../components/ReplayLink";

export function OutOfGas() {
  const { signer, fuel } = useSigner();
  if (!fuel || onRescueDemo()) return null;
  const guestOut = signer?.kind === "guest" && fuel.guests[signer.address] === false;
  if (!guestOut && !fuel.keeperOut && !fuel.houseOut) return null;
  return (
    <section className="panel" data-testid="out-of-gas">
      <h2>{guestOut ? "This guest wallet is nearly out of test BNB" : fuel.keeperOut ? "Our keeper is out of test BNB right now" : "A house wallet of ours is out of test BNB right now"}</h2>
      <p>
        {guestOut && "Another visitor has used it up, and it may not be enough for a join. Disconnect and take another guest wallet, or use your own. "}
        {(fuel.keeperOut || fuel.houseOut) &&
          `${fuel.keeperOut ? "The keeper wallet cannot pay for one more round, so nobody of ours closes rounds or takes seats until we refill it" : "It cannot pay for one more round, so our house takes no new seats until we refill it. Our keeper, when it runs, still closes rounds and tries to finish them"}. With three members in a round any of them can close it and try to finish it. What you add can be taken back until the round closes.`}
      </p>
      <ReplayHint after="instead: it needs no test BNB." />
    </section>
  );
}
