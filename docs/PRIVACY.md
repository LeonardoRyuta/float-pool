# Privacy

Who can read which value, and what can be worked out without reading any. This is about the code in this repository on BSC testnet. Where people are in the way of a claim (three addresses are not three people), it says so.

What can go wrong with money is in [SAFETY.md](SAFETY.md). The limits in one list are in [LIMITS.md](LIMITS.md).

## Who can read what

The site shows the short form of this table under "Who can read what" ([`DecryptTable.tsx`](../web/src/components/DecryptTable.tsx)).

| Value | Where it is | Who can read it |
|---|---|---|
| A member's pending join or exit | `FloatPool.pendingOf` | That member. The pool contract computes on it |
| A member's balances: private dollars and pool share | `confidentialBalanceOf` on each `FloatWrapper` | That member. The contract computes on them |
| The amount of a payment | the transfer in the share wrapper | The two sides of the payment |
| A round's join total and exit total | `FloatPool.totalsOf` | The pool computes on them and never publishes them. A member alone on a side can publish that side's total, which is their own amount |
| A round's net and its direction | `FloatPool.rounds` | Everyone, once the round is closed. The key network's signatures are checked on chain in `settle` |
| Pool total, addresses, who joined or left which round, amounts made private or public, who paid whom and when | contract storage and events | Everyone, always |
| A second reader, such as your accountant | | Not built |

Opening your own balance takes one signature and no transaction. The amounts are decrypted by Zama's key network for the wallet that signed. The page asks for it again when the balance changes.

You can check the row about totals yourself: "Technical details" under each round asks Zama's access control contract, at that moment, who may read the two totals (`readSealProof` in [`acl.ts`](../packages/core/src/acl.ts)).

## What can be worked out

Encryption hides the numbers, not the arithmetic around them. The app computes these from public data and shows them in the outsider column, "What can be worked out" ([`inference.ts`](../packages/core/src/inference.ts)).

| Who | What they can work out |
|---|---|
| Anyone | A wallet that made nothing private and cashed out 30 was paid at least 30. Cashing out everything it was paid shows the payment |
| Anyone | The amount of someone who leaves alone, in public. It is paid out in clear |
| Any member of a round | What the others in it put in or took out together: the net less their own amount |
| Whoever holds all seats of a round but one | The last member's amount, exactly. Closing is open to anyone, so anyone can seat two wallets beside a target |
| Us, on the live site | A lone visitor's amount, because both house wallets are ours |
| Anyone, about a member seated with two house wallets | A range, from the net and the published house amounts: joins of 20 to 90, exits of 60 to 140 |

Three members means three addresses, not three independent people.

## What the app does about it

- It warns before a cash-out or a public exit that would give a payment, a join or an exit away, suggests a smaller amount and asks for a second click ([`reveal.ts`](../packages/core/src/reveal.ts)).
- It refuses to join with everything you made private, because that figure is public.
- It says which members of a round are house wallets of ours.
- It keeps your payment list and the amounts you opened in your browser only. There is no server.

## On the local mock chain

`pnpm local` uses Zama's cleartext mock. Nothing there is confidential, and the page says so at the top.
