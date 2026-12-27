// What the round shows for our own recorded amounts, and the technical details: the live check that the two totals stay
// sealed, and what is new here.
import { abis, disclosedKey, formatDollars, movedVersusSeen, readSealProof, type Address, type Deployment, type RoundView, type TotalSeal } from "@float/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { GUEST_ROLE, useCast } from "../../app/cast";
import { LOCAL, pc, REPO } from "../../app/env";
import { useSigner } from "../../app/signer";
import { useOwnAmounts } from "../../app/stores";
import { short } from "../../components/Who";
import { useRoundKinds } from "../actions/figures";

/** Everyone's amount in a round, as far as this browser knows it: decrypted by a wallet used here, or disclosed by us. */
function useAmounts(d: Deployment, round: RoundView) {
  const cast = useCast();
  const own = useOwnAmounts(d.pool, round.id);
  const key = disclosedKey(d.pool, round.id);
  const chosen = Object.entries(cast.disclosed).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1];
  const of = (side: Record<string, string> | undefined, who: Address) => Object.entries(side ?? {}).find(([a]) => a.toLowerCase() === who.toLowerCase())?.[1];
  const joins: Record<Address, string> = {};
  const exits: Record<Address, string> = {};
  let read = 0;
  for (const who of round.members) {
    const mine = own[who.toLowerCase()];
    // An exit is a number of shares; the round's pinned rate, which is public, turns it into the dollars paid out.
    const out = mine && (BigInt(mine.exitShares) * (round.dollarsPerShare ?? 0n)) / 1_000_000_000n;
    const [join, exit] = mine ? [mine.join, String(out)] : [of(chosen?.joins, who), of(chosen?.exits, who)];
    if (mine) read++;
    if (join && join !== "0") joins[who] = join;
    if (exit && exit !== "0") exits[who] = exit;
  }
  const ours = round.members.every((m) => cast.labels[m] && cast.labels[m]!.role !== GUEST_ROLE);
  return { joins, exits, read, ours, cast: { labels: cast.labels, disclosed: { [key]: { joins, exits } } } };
}

/** "300", or "79.50" when there are cents. */
const plain = (units: bigint) => formatDollars(units).replace(/\.00$/, "");

/** Only when every member's amount is known here, they add up to the net on chain, and neither total was published. */
export function MovedVersusSeen({ d, round }: { d: Deployment; round: RoundView }) {
  const { joins, exits, read, ours, cast } = useAmounts(d, round);
  const seen = movedVersusSeen(cast, d, round);
  const seals = useQuery({
    queryKey: ["totals-sealed", d.pool, round.id],
    enabled: !!seen?.matchesChain,
    queryFn: () => readSealProof(pc, d, round.id, round.members),
  }).data;
  const opened = (t: TotalSeal) => t.publiclyDecryptable || t.allowedToOthers.length > 0;
  if (!seen?.matchesChain || !seals || opened(seals.joinTotal) || opened(seals.exitTotal)) return null;
  const sum = (side: Record<string, string>) => Object.values(side).reduce((t, v) => t + BigInt(v), 0n);
  const [came, went] = [sum(joins), sum(exits)];
  const sealed = "(not readable on chain)";
  const label = ours
    ? `amounts we chose ${sealed}${read ? `; ${read} of ${round.members.length} read by this browser's own wallets` : ""}`
    : `amounts read by this browser's own wallets${read < round.members.length ? ", the rest disclosed by us" : ""} ${sealed}`;
  // With one side empty the public net is the other side's total, so that total is not hidden: only the single amounts are.
  const netted = came > 0n && went > 0n;
  return (
    <p className="moved" data-testid="moved-vs-seen">
      <span className="moved-line">
        <b>{plain(came)}</b> in, <b>{plain(went)}</b> out, {netted ? "both sealed." : "each person's amount sealed."}
      </span>{" "}
      <span className="moved-line">
        Only <b className="moved-net">{plain(seen.seenDollarUnits)}</b>
        {netted ? " was ever decrypted." : came > 0n ? ", the sum, was ever decrypted." : ", what Venus paid out for all of them, was ever decrypted."}
      </span>{" "}
      <span className="disclosed" data-testid="disclosed-label">
        {netted
          ? `${plain(came)} and ${plain(went)} are ${label}. Neither total was opened; each member can open their own amount.`
          : `In a round with only ${came > 0n ? "joins" : "exits"} the net is that side's total, so it is public. Behind it are ${label}. Each member can open their own amount.`}
      </span>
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
        ? "not publicly decryptable, readable only by the pool contract among those asked."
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
                <p className="hint" data-testid="totals-note">
                  The pool never publishes the two totals. If only one member is on a side, that member can make that side's total public;
                  it shows their own amount and nobody else's. If a side is empty, the net is the other side's total.
                </p>
                <p className="hint">Asked {LOCAL ? "the mock chain's stand-in for Zama's" : "Zama's"} access control contract for the pool, every member and the public: checked on chain at {p.at.toLocaleTimeString("en-GB")}.</p>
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
