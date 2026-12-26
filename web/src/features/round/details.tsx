// What the round shows for our own recorded amounts, and the technical details: the live check that the two totals stay
// sealed, and what is new here.
import { abis, disclosedKey, formatDollars, movedVersusSeen, readSealProof, type Deployment, type RoundView, type TotalSeal } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useCast } from "../../app/cast";
import { pc, REPO } from "../../app/env";
import { useSigner } from "../../app/signer";
import { short } from "../../components/Who";
import { useRoundKinds } from "../actions/figures";

/** Only for a round whose amounts we disclosed, and only when they add up to the net on chain. */
export function MovedVersusSeen({ d, round }: { d: Deployment; round: RoundView }) {
  const cast = useCast();
  const seen = movedVersusSeen(cast, d, round);
  if (!seen?.matchesChain) return null;
  const key = disclosedKey(d.pool, round.id).toLowerCase();
  const amounts = Object.entries(cast.disclosed).find(([k]) => k.toLowerCase() === key)![1];
  const sum = (side: Record<string, string>) => formatDollars(Object.values(side).reduce((t, v) => t + BigInt(v), 0n));
  return (
    <p className="moved" data-testid="moved-vs-seen">
      <b>{sum(amounts.joins)}</b> in, <b>{sum(amounts.exits)}</b> out, both sealed{" "}
      <span className="disclosed" data-testid="disclosed-label">(amounts we chose (not readable on chain))</span>. Only{" "}
      <b>{formatDollars(seen.seenDollarUnits)}</b> was ever decrypted.
    </p>
  );
}

/** `alone`: one member is the whole side, so the total is their own amount and they are able to publish it (contracts/LIMITS.md, item 8). */
function Seal({ name, handle, seal, alone }: { name: string; handle: string; seal: TotalSeal; alone: boolean }) {
  if (seal.empty) return <li>{name}: nobody used this side, so there is no total to protect.</li>;
  const sealed = !seal.publiclyDecryptable && seal.allowedToPool && seal.allowedToOthers.length === 0;
  return (
    <li>
      {name} <code>{short(handle)}</code>:{" "}
      {sealed
        ? "not publicly decryptable, readable only by the pool contract."
        : `${seal.publiclyDecryptable ? "publicly decryptable" : "not publicly decryptable"}; also allowed to ${seal.allowedToOthers.map(short).join(", ") || "nobody else"}.`}
      {!sealed && alone && " Only one member is on this side, so this total is that member's own amount, and only they could have opened it. The pool never publishes a total."}
    </li>
  );
}

/** Links to the lines as they are in the source this site was built from. */
function useLines(open: boolean) {
  return useQuery({
    queryKey: ["source-lines"],
    enabled: open,
    staleTime: Infinity,
    queryFn: async () => {
      const { default: source } = await import("../../../../contracts/src/FloatPool.sol?raw");
      const line = (name: string) => source.split("\n").findIndex((l) => l.includes(`function ${name}(`)) + 1;
      return { close: line("close"), settle: line("settle") };
    },
  }).data;
}

export function TechnicalDetails({ d, round }: { d: Deployment; round: RoundView }) {
  const [open, setOpen] = useState(false);
  const { signer } = useSigner();
  const lines = useLines(open);
  const proof = useQuery({
    queryKey: ["seal-proof", d.pool, round.id, round.state, round.members.length, signer?.address],
    enabled: open,
    queryFn: async () => {
      const [joins, exits] = await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "totalsOf", args: [BigInt(round.id)] });
      const asked = [...round.members, ...(signer ? [signer.address] : [])];
      return { joins, exits, ...(await readSealProof(pc, d, round.id, asked)), at: new Date() };
    },
  });
  const p = proof.data;
  const [known] = useRoundKinds(d, [round]);
  const alone = (side: "joined" | "left") => !!known && Object.values(known.kinds).filter((k) => k[side]).length === 1;
  const source = `${REPO}/blob/main/contracts/src/FloatPool.sol`;
  return (
    <details className="technical" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Technical details</summary>
      {open && (
        <>
          <div data-testid="seal-proof">
            {p ? (
              <>
                <ul>
                  <Seal name="Join total" handle={p.joins} seal={p.joinTotal} alone={alone("joined")} />
                  <Seal name="Exit total" handle={p.exits} seal={p.exitTotal} alone={alone("left")} />
                  <li>
                    Net: {round.state === "open" ? "does not exist until the round closes." : p.net.publiclyDecryptable ? "publicly decryptable, on purpose." : "not publicly decryptable."}
                  </li>
                </ul>
                <p className="hint">Asked Zama's access control contract for the pool, every member and the public: checked on chain at {p.at.toLocaleTimeString("en-GB")}.</p>
              </>
            ) : (
              <p>{proof.isError ? "The chain did not answer." : "Asking Zama's access control contract…"}</p>
            )}
          </div>
          <table className="delta" data-testid="delta-table">
            <caption>What is new here</caption>
            <tbody>
              <tr>
                <th scope="row"><a href="https://www.zama.org/post/private-deposits-into-public-defi-zamas-first-confidential-vault-design" target="_blank" rel="noreferrer">Zama's confidential vault</a></th>
                <td>One-way batches: the batch total is decrypted. Its authors list netting deposits against withdrawals under "Where this goes next".</td>
              </tr>
              <tr>
                <th scope="row"><a href="https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/master/contracts/finance/BatcherConfidential.sol" target="_blank" rel="noreferrer">OpenZeppelin's batcher</a></th>
                <td>One-way batches between two tokens: the batch total is decrypted.</td>
              </tr>
              <tr>
                <th scope="row">Float</th>
                <td>Joins are netted against exits under encryption. Only the net and its direction are opened, and only the net goes to a Venus market. The pool share itself can be paid, sealed.</td>
              </tr>
            </tbody>
          </table>
          {lines && (
            <p>
              Read the source: <a href={`${source}#L${lines.close}`} target="_blank" rel="noreferrer">close()</a>,{" "}
              <a href={`${source}#L${lines.settle}`} target="_blank" rel="noreferrer">settle()</a>.
              {d.verified && <> <a href={`https://repo.sourcify.dev/97/${d.pool}`} target="_blank" rel="noreferrer">Verified on Sourcify</a>.</>}
            </p>
          )}
        </>
      )}
    </details>
  );
}
