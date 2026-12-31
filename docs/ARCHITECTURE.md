# Architecture

Float pools test dollars (U) into a Venus market. Members join, leave and pay each other with encrypted amounts. Each round sends only the difference between joins and exits to Venus.

## The parts

```mermaid
flowchart LR
  member["Member's browser (web/)"] -->|"encrypted amount"| cu["FloatWrapper cU: private dollars"]
  member -->|"encrypted amount"| cvu["FloatWrapper cvU: pool share"]
  cu -->|"join"| pool["FloatPool: rounds"]
  cvu -->|"leave"| pool
  pool -->|"supply or redeem the net"| venus["Venus vU market"]
  zama["Zama key network"] -->|"signed net"| pool
  zama -->|"your own balance"| member
  keeper["Keeper (keeper/)"] -->|"close, settle, claim, rescue"| pool
```

| Part | What it does |
|---|---|
| [`contracts/`](../contracts/src) | `FloatWrapper` holds a token and gives an encrypted balance for it (ERC-7984). It is deployed twice: `cU` over the test dollar, `cvU` over Venus's deposit token. `FloatPool` runs the rounds |
| [`packages/core/`](../packages/core/src) | Reads, actions, the explorer card, warnings and inferences, run files. Used by the site, the scripts and the keeper |
| [`web/`](../web/src) | The site. Static files, no server. Reads the chain through a public RPC |
| [`keeper/`](../keeper) | Closes, settles and claims rounds, and seats two house wallets. Every call it makes is open to anyone |
| [`scripts/`](../scripts) | Deployment, staging, recorded runs and their checks |
| [`sim/`](../sim) | The whole flow simulated on live BSC testnet state. Sends nothing; Zama's signature check is stubbed |
| [`test/`](../test), [`e2e/`](../e2e) | Contract tests on Zama's mock stack, the local chain (`pnpm local`), browser tests |

## One round

```mermaid
sequenceDiagram
  actor M as Members
  participant P as FloatPool
  participant Z as Zama key network
  participant V as Venus vU
  M->>P: join or leave, amount encrypted
  Note over P: adds it to an encrypted join total or exit total
  M->>P: close (anyone, from three members)
  Note over P: pins Venus's rate, computes the net under encryption
  P-->>Z: marks only the two net handles as public
  Z-->>M: net and signatures
  M->>P: settle(net, signatures) (anyone, within one hour)
  P->>V: supply the net, or redeem it
  M->>P: claim, once per member (anyone, pays only the member)
  Note over M,P: not settled after one hour: rescue returns each exact amount
```

1. **Join and leave** are encrypted token transfers to the pool (`confidentialTransferAndCall`). Until the round closes, `withdrawPending` takes everything back.
2. **`close`** needs three members, otherwise it reverts `RoundHeld`. It pins two rates, each less 20 parts per million, and opens the next round.
3. **The net** has two handles, one for supply and one for redeem. `FHE.select` in `_net` makes sure at most one is not zero.
4. **`settle`** checks the key network's signatures with `FHE.checkSignatures` and moves the net. It reverts if Venus's rate rose by more than the margin or if Venus refuses.
5. **`claim`** pays each member at the pinned rate. **`rescue`** works only after the deadline and needs no decryption.

Paying someone is an encrypted transfer of `cvU` and needs no round. Cashing out unwraps `cU` in two steps. Leaving alone unwraps `cvU` and redeems it at Venus; its amount is public.

The pool has no owner, no pause and no upgrade path. What the contracts do when something fails: [SAFETY.md](SAFETY.md).

## Who can decrypt what

| Value | Who can read it |
|---|---|
| Your pending join or exit, your balances, amounts you sent or received | You, for a payment the other side of it, and whoever is let in (last row). The contract computes on them |
| A round's join total and exit total | The pool computes on them and never publishes them. A member alone on a side can publish that side's total, which is their own amount |
| A round's net and direction | Everyone, after close, with the key network's signatures checked on chain |
| Pool total, addresses, round membership, amounts made private or public | Everyone, always |
| A second reader, such as your accountant | A wallet you give a permission to on Zama's access list and, for a payment, one that the other side gave a permission to ([PRIVACY.md](PRIVACY.md#a-second-reader)) |

The longer form is in [PRIVACY.md](PRIVACY.md).

## Which pool the site shows

The newest `main` deployment in `packages/core/deployments/`. With `?pool=rescue-demo` before the `#` it shows the newest `rescue-demo` deployment instead: the same contracts with a rescue deadline of two minutes, so that a rescue can be tried out. The site says so under the cover of each page ([`env.ts`](../web/src/app/env.ts)).

## How the site finds transactions it did not send

There is no indexer, and the public RPC has no dependable log search. The contracts store the block numbers of each round's close and settlement, of each member's last action and claim, and of each wallet's incoming transfers. The site reads the number, fetches that one block and picks the transaction ([`find.ts`](../packages/core/src/find.ts)).

Names and the amounts we chose for our own wallets are not chain data. They come from run files bundled with the site, or from a staging file during a recording, and are labelled "amounts we chose (not readable on chain)".
