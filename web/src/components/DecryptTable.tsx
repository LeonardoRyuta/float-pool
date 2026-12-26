const ROWS = [
  ["Your pending join or exit, your balances, amounts you sent or received", "You (and the contract, to compute)"],
  ["A round's join total and exit total", "Nobody. The pool computes on them; they are never decrypted"],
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
