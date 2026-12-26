// What each transaction is expected to cost, for the check before anything is broadcast. Highest simulated figures of
// contracts/GAS.md (settle and cashOutFinalize are measured: the simulation skips the key network's signatures, about 320,000); the spike's come from
// its own simulation, the rest from runs on the local mock chain.
export const GAS = {
  transfer: 21_000,
  faucet: 51_000,
  approve: 47_000,
  wrap: 407_000,
  join: 1_224_000,
  leave: 1_045_000,
  takeBack: 486_000,
  close: 627_000,
  refusedClose: 200_000,
  settle: 1_400_000, // measured on chain 97: 1,346,000 and 1,394,000
  claim: 499_000,
  rescue: 410_000,
  pay: 653_000,
  cashOutRequest: 582_000,
  cashOutFinalize: 550_000, // measured: 425,000 for a cash-out, 546,000 for a public exit
  venusMint: 300_000,
  venusRedeem: 350_000,
  tokenTransfer: 60_000,
  deployWrapper: 2_898_000,
  deployPool: 2_940_000,
  setPool: 46_000,
  deploySpikeWrapper: 2_588_000,
  deploySpikePool: 2_296_000,
  deployTally: 700_000,
  tallyAdd: 400_000,
  tallyReveal: 100_000,
  delegate: 150_000,
} as const;
export type GasKind = keyof typeof GAS;
/** wallet name (key file) -> the transactions it sends */
export type Plan = Record<string, GasKind[]>;

export const gasOf = (kinds: GasKind[]): bigint => kinds.reduce((sum, k) => sum + BigInt(GAS[k]), 0n);

export type Need = { name: string; have: bigint; expected: bigint; topUp: bigint };
export type Budget = { needs: Need[]; expected: bigint; topUps: bigint; deployerHas: bigint; deployerNeeds: bigint; ok: boolean };

/**
 * A wallet must hold half as much again as it is expected to spend: the gas limit is a quarter above the estimate and
 * the price can move. The deployer tops the others up, to at least `floor` each, and must cover that plus its own gas.
 */
export function budget(plan: Plan, balances: Record<string, bigint>, gasPrice: bigint, floor: bigint): Budget {
  const spare = (x: bigint) => (x * 3n) / 2n;
  const needs = Object.entries(plan).map(([name, kinds]): Need => {
    const expected = gasOf(kinds) * gasPrice;
    const have = balances[name] ?? 0n;
    if (name === "deployer") return { name, have, expected, topUp: 0n };
    const target = spare(expected) > floor ? spare(expected) : floor;
    return { name, have, expected, topUp: have < spare(expected) ? target - have : 0n };
  });
  const sends = needs.filter((n) => n.topUp > 0n);
  const topUps = sends.reduce((sum, n) => sum + n.topUp, 0n);
  const own = needs.find((n) => n.name === "deployer")?.expected ?? 0n;
  const sending = BigInt(sends.length * GAS.transfer) * gasPrice;
  const deployerNeeds = spare(own + sending) + topUps;
  const deployerHas = balances.deployer ?? 0n;
  return { needs, expected: needs.reduce((s, n) => s + n.expected, sending), topUps, deployerHas, deployerNeeds, ok: deployerHas >= deployerNeeds };
}
