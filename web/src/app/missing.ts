// Private mode: which parts of the app page are not there yet, by the reads behind them. Pure, so that it can be tested.
type Read = { queryKey: readonly unknown[]; state: { data: unknown }; isActive(): boolean };

export const and = (parts: string[]) => (parts.length < 2 ? parts.join() : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

/** What is waited for, and never what is on the page already. `rest`: the last reads have been asked for (`useRest`). Empty: all there. */
export function missingParts(all: readonly Read[], rest: boolean): string[] {
  const current = all.map((q) => (q.queryKey[0] === "pool" ? (q.state.data as { currentRound: number } | undefined)?.currentRound : undefined)).find(Boolean);
  const waits = (key: string, only: (q: Read) => boolean = () => true) =>
    all.some((q) => key === q.queryKey[0] && q.state.data === undefined && q.isActive() && only(q));
  // The last two rounds have a panel of their own. The others are in the fold "Earlier rounds", and asked about there as well.
  const panels = current ? [current, current - 1] : [];
  const of = (id: number) => (q: Read) => q.queryKey[2] === id;
  const older = (q: Read) => !!current && !panels.includes(q.queryKey[2] as number);
  const some = all.some((q) => q.queryKey[0] === "round" && q.state.data !== undefined && panels.includes(q.queryKey[2] as number));
  return [
    // Once one of the two is there, only what the other lacks is named: a round's card says where it stands as soon as it is read.
    ...(some
      ? [
          ...panels.filter((id) => waits("round", of(id))).map((id) => `round ${id}`),
          ...(panels.every((id) => waits("member", of(id))) ? ["who joined or left"] : panels.filter((id) => waits("member", of(id))).map((id) => `who joined or left round ${id}`)),
          ...(waits("ready-since") || waits("chain-time") ? ["how long a round has waited"] : []),
          ...panels.filter((id) => waits("unpaid", of(id))).map((id) => `whether everyone in round ${id} is paid`),
        ]
      : waits("pool") || waits("round") ? ["the rounds", "who joined or left", "where each round stands"] : []),
    ...(waits("handles") ? ["what this wallet can do"] : []),
    ...(waits("facts") ? ["what each wallet made private"] : []),
    ...(!rest || waits("older") || ["round", "member", "unpaid"].some((key) => waits(key, older)) ? ["earlier rounds"] : []),
    ...(!rest || waits("public-amounts") ? ["the rest of what can be worked out"] : []),
    ...(!rest || waits("round-times") ? ["how long rounds take"] : []),
  ];
}
