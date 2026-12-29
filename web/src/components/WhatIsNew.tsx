// What other projects do, and what Float does, on the date in the caption. One table for the round panel, the replay and the README's readers.
const ROWS: { name: string; href?: string; says: string }[] = [
  {
    name: "Zama's confidential vault", href: "https://www.zama.org/post/private-deposits-into-public-defi-zamas-first-confidential-vault-design",
    says: "One-way batches: the batch total is decrypted. Its authors list netting deposits against withdrawals under \"Where this goes next\".",
  },
  {
    name: "OpenZeppelin's batcher", href: "https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/master/contracts/finance/BatcherConfidential.sol",
    says: "One-way batches between two tokens: the batch total is decrypted.",
  },
  {
    name: "GhostLend", href: "https://github.com/Himess/ghostlend/blob/main/contracts/market2/GhostGate.sol",
    says: "Already nets encrypted deposits against withdrawals and opens only the net and its direction, on Sepolia, into a mock vault of its own. If the vault's rate has moved, the batch is cancelled and its members can take their amounts back.",
  },
  {
    name: "Lattice", href: "https://github.com/kaizen-builds/lattice",
    says: "Hides the amounts of deposits to and withdrawals from the Venus market that Float uses, in batches. Each direction goes separately, and each batch's total is public. Its contracts let a member send the vault share with a sealed amount (read in the code, not tried); we found no page for that in its app.",
  },
  {
    name: "Float",
    says: "Nets joins against exits, so only the difference reaches a Venus market that is not ours, whose rate moves between closing and settling. A round needs three members, and anyone can rescue a stuck one after an hour. The pool share itself is what people pay with, sealed.",
  },
];

export function WhatIsNew({ className }: { className: string }) {
  return (
    <table className={className} data-testid="delta-table">
      <caption>What other projects do, and what Float does, as of 29 December 2026</caption>
      <tbody>
        {ROWS.map((r) => (
          <tr key={r.name}>
            <th scope="row">{r.href ? <a href={r.href} target="_blank" rel="noreferrer">{r.name}</a> : r.name}</th>
            <td>{r.says}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
