import type { ReactNode } from "react";
import { Link } from "react-router-dom";

const ROWS: [string, ReactNode][] = [
  ["Your pending join or exit, your balances, amounts you sent or received", "You, for a payment the other side of it, and whoever is let in (last row). The contract computes on them. The limits say what a round's net gives away"],
  ["A round's join total and exit total", "The pool computes on them and never publishes them. A member alone on a side can publish that side's total, which is their own amount. In a round with only joins, or only exits, the public net is that side's total"],
  ["A round's net and direction", "Everyone, after close, with the key network's signatures checked on chain"],
  ["Pool total, addresses, round membership, amounts made private or public", "Everyone, always"],
  ["A second reader, such as your accountant", <>A wallet you give a permission to and, for a payment, one that the other side gave a permission to. The permission is public. <Link to="/reader" data-testid="reader-page-link">Let somebody read</Link></>],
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
