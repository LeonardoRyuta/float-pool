// What an outsider can work out from public reads alone.
import {
  abis, formatDollars, HOUSE_RANGES, inferences, RAW_PER_SHARE_UNIT, readPublicFacts, sharesToDollars, type Address, type Deployment, type Inference,
} from "@float/core";
import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { castOnCamera, GUEST_ROLE, useCast, useLabel } from "../../app/cast";
import { LOCAL, pc, shownDeployment } from "../../app/env";
import { usePool, useRecentRounds } from "../../app/queries";
import { PRIVATE } from "../../app/route";
import { useSigner } from "../../app/signer";
import { SealedAmount } from "../../components/SealedAmount";
import { Fold } from "../../components/Fold";
import { short, Who } from "../../components/Who";
import { EVERY, houseOf, useRoundKinds } from "../actions/figures";
import { useOlder } from "../round/facts";
import "./safety.css";

/**
 * A wallet on the outsider's page. In private mode no address leads to BscScan, which would see it beside the internet
 * address the mode hides: any of them may be the visitor's own, whether or not that wallet is signed in now.
 */
export function OutsideWho({ address, you, member = true }: { address: Address; you?: boolean; member?: boolean }) {
  const info = useLabel(address);
  return (
    <span className="who">
      {PRIVATE ? (
        <>
          {info && <strong>{info.label}</strong>}
          <code>{short(address)}</code>
          {you && <span className="tag tag-you">you</span>}
          {(info || member) && <span className="tag">{info?.team ?? (info ? "ours" : "member")}</span>}
        </>
      ) : (
        <Who address={address} you={you} member={member} />
      )}
      {info?.role === GUEST_ROLE && <span className="tag">its key is published</span>}
    </span>
  );
}

/**
 * Everything these wallets turned public: cashed-out private dollars, and pool balance taken out alone. The second is
 * on the share wrapper, in Venus deposit tokens; it is valued at today's Venus rate.
 */
function usePublicAmounts(d: Deployment | null, wallets: Address[], rate: bigint | undefined) {
  const queries = useQueries({
    queries: wallets.map((who) => ({
      queryKey: ["public-amounts", d?.pool, who],
      enabled: !!d,
      refetchInterval: EVERY * 2,
      queryFn: async () => {
        const [facts, out] = await Promise.all([
          readPublicFacts(pc, d!, who),
          pc.readContract({ address: d!.shares, abi: abis.wrapper, functionName: "publicOut", args: [who] }) as Promise<bigint>,
        ]);
        return { ...facts, shareUnitsOut: out / RAW_PER_SHARE_UNIT };
      },
    })),
  });
  const found: { who: Address; madePrivate: bigint; madePublic: bigint; leftInPublic: bigint }[] = [];
  wallets.forEach((who, i) => {
    const f = queries[i]?.data;
    if (!f || rate === undefined) return;
    const leftInPublic = sharesToDollars(f.shareUnitsOut, rate);
    found.push({ who, madePrivate: f.madePrivate, madePublic: f.madePublic + leftInPublic, leftInPublic });
  });
  return found;
}

export function WorkedOut() {
  const d = shownDeployment();
  const cast = useCast();
  const { signer } = useSigner();
  const pool = usePool(d).data;
  const rounds = useRecentRounds(d, pool?.currentRound);
  const known = useRoundKinds(d, rounds);
  const seen = new Set<Address>([...(signer ? [signer.address] : []), ...rounds.flatMap((r) => r.members)]);
  const house = houseOf(cast);
  const camera = castOnCamera();
  const wallets = [...seen].filter((w) => !house.includes(w) && (!camera || camera.has(w.toLowerCase()) || w === signer?.address));
  const amounts = usePublicAmounts(d, wallets, pool?.exchangeRate);
  const waiting = useOlder(d) ?? [];
  if (!d) return <div data-testid="worked-out"><p>Nothing yet: there is no pool on {LOCAL ? "this local chain" : "the testnet"}.</p></div>;

  const facts = Object.fromEntries(amounts.map((a) => [a.who, a]));
  const all = inferences({ rounds: known, facts, house });
  // The general statements are the same for every round: say them once, for the newest closed one.
  const newest = Math.max(0, ...all.filter((i) => i.who !== "outsider").map((i) => i.round ?? 0));
  const general = all.filter((i) => i.who !== "outsider" && i.round === newest);
  const open = (id: number) => rounds.some((r) => r.id === id && r.state === "open");
  const about = (who: Address) => all.filter((i): i is Inference & { subject: Address } => i.who === "outsider" && i.subject === who);

  // The rounds with a panel of their own on the page: the last two, and older ones that still hold somebody's money.
  const onPage = [...rounds.filter((r) => r.id >= (pool?.currentRound ?? 0) - 1), ...waiting.map((r) => r.round)];
  const isIn = (who: Address, r: { members: readonly Address[] }) => r.members.some((m) => m.toLowerCase() === who.toLowerCase());

  const rows = amounts.map(({ who, leftInPublic }) => {
    const lines: ReactNode[] = about(who).map((i) =>
      i.round === undefined ? (
        <span key="paid">was paid at least {formatDollars(i.lowDollarUnits!)}. How much more: <SealedAmount /></span>
      ) : i.lowDollarUnits !== undefined ? (
        <span key={i.round}>round {i.round}: an amount from {formatDollars(i.lowDollarUnits)} to {formatDollars(i.highDollarUnits!)}.</span>
      ) : (
        <span key={i.round}>round {i.round}{open(i.round!) && ", once it closes"}: an amount {i.rule}.</span>
      ),
    );
    if (leftInPublic > 0n) lines.push(<span key="alone">left alone, in public, with {formatDollars(leftInPublic)}.</span>);
    const you = who === signer?.address;
    return {
      first: you || (lines.length > 0 && onPage.some((r) => isIn(who, r))),
      known: lines.length > 0,
      row: <li key={who}><OutsideWho address={who} you={you} member={rounds.some((r) => isIn(who, r))} />{lines.length ? lines : <span>nothing yet.</span>}</li>,
    };
  });
  const rest = camera ? [] : rows.filter((r) => !r.first); // on camera "nothing yet" is said in full

  return (
    <div className="worked-out" data-testid="worked-out">
      <ul>
        {general.length === 0 && (
          <>
            <li>A member of a three-person round will know the other two combined. If they know one of the two, say because they paid that member, they will know the last one's amount exactly.</li>
            <li>Whoever controls two of three seats will know the third exactly.</li>
          </>
        )}
        {general.map((i) => <li key={i.text}>{i.text}</li>)}
      </ul>
      <ul className="about">{rows.filter((r) => camera || r.first).map((r) => r.row)}</ul>
      {all.some((i) => i.who === "outsider" && i.round !== undefined) && (
        <p data-testid="house-rule">Such a range holds if each house wallet moved {formatDollars(HOUSE_RANGES.joinMin)} to {formatDollars(HOUSE_RANGES.joinMax)} U, as our published rule says.</p>
      )}
      {camera && <p data-testid="camera-note">Listed here: only the wallets of this recording.</p>}
      {rest.length > 0 && (
        <Fold title={`${rest.length} other ${rest.length === 1 ? "wallet" : "wallets"}${rest.some((r) => r.known) ? "" : ": nothing yet"}`} id="nothing-yet">
          <ul className="about">{[...rest.filter((r) => r.known), ...rest.filter((r) => !r.known)].map((r) => r.row)}</ul>
        </Fold>
      )}
    </div>
  );
}
