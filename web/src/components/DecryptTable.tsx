const ROWS = [
  ["Your pending join or exit, your balances, amounts you sent or received", "You, and for a payment the other side of it. The contract computes on them. See above for what a round's net gives away"],
  ["A round's join total and exit total", "The pool computes on them and never publishes them. A member alone on a side can publish that side's total, which is their own amount. In a round with only joins, or only exits, the public net is that side's total"],
  ["A round's net and direction", "Everyone, after close, with the key network's signatures checked on chain"],
  ["Pool total, addresses, round membership, amounts made private or public", "Everyone, always"],
  ["A second reader, such as your accountant", "Not built."],
];

export function DecryptTable() {
  return (
    <table className="decrypt" data-testid="decrypt-table">
      <caption>Who can read what</caption>
      <tbody>
        {ROWS.map(([what, who]) => (
          <tr key={what}>
            <th scope="row">{what}</th>
            <td>{who}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
