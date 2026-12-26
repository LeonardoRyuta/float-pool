# Numbers

Every figure here names the file or command it comes from. **None of them is from a Float transaction on BSC testnet: there is none yet.** Waiting times on the real network are not known until then, and are not estimated here.

## Settings

| Figure | Value | Source |
|---|---:|---|
| Members needed to close a round | 3 | `PARAMS` in [`test/lib/deploy.ts`](../test/lib/deploy.ts) |
| Time until anyone can rescue an unsettled round | 3,600 s | same |
| Margin on each pinned rate | 20 ppm (0.002%) | same |
| Made private by each of our wallets | 1,000 U | `makePrivate` in [`scripts/lib/run.ts`](../scripts/lib/run.ts) |
| House join, lowest and highest | 20 and 90 U | `HOUSE_RANGES` in [`packages/core/src/inference.ts`](../packages/core/src/inference.ts) |
| House exit, lowest and highest | 60 and 140 U | same |
| Shortest time the keeper leaves a round open | 45 s | `ROUND_MIN_SECONDS` in [`keeper/rules.ts`](../keeper/rules.ts) |
| Demo payment from a house wallet to a visitor | 2 to 6 U, at most one in 24 hours per address and 24 a day | `VISITOR_PAY` and `owesVisitor`, same file |
| Most test BNB that refills the keeper and the house in a day | 0.02 | `TOPUP_DAILY_CAP` in [`keeper/fuel.ts`](../keeper/fuel.ts) |

## Read from the live Venus market

One reading, on 2026-12-26 at 05:53 UTC, before any deposit of ours ([`evidence/rate-log.jsonl`](../evidence/rate-log.jsonl)). It is a small test market and the rate moves.

| Figure | Value |
|---|---:|
| Supply rate | 2.56% a year |
| Cash in the market | 3,868.51 U |
| Borrowed from it | 8,019.89 U |

## Gas, simulated

From `pnpm sim --gas` on live testnet state, block 150648921. These are not receipts. The full table and what the simulation leaves out are in [`contracts/GAS.md`](../contracts/GAS.md).

| Transaction | Highest gas | Test BNB at 0.1 gwei |
|---|---:|---:|
| Join | 1,223,583 | 0.000122 |
| Leave with everything | 1,044,513 | 0.000104 |
| Pay | 652,250 | 0.000065 |
| Close | 626,715 | 0.000063 |
| Settle, supplying | 1,081,255 | 0.000108 |
| Claim, for each member | 498,992 | 0.000050 |

`close` costs the same with 3, 5 and 10 members: 4,428,224 of the 20,000,000 compute units Zama allows in one transaction. Source and method: [SAFETY.md](SAFETY.md#what-close-costs).

## Transactions a new member sends

Counted by the browser test "judge path" on the local mock chain ([`e2e/specs/visitor.spec.ts`](../e2e/specs/visitor.spec.ts)). It prints the total.

| Step | Transactions |
|---|---:|
| Get test dollars | 1 |
| First join: approve, make 1,000 private, join | 3 |
| Finish a round of three alone: close, settle, three claims | 5, or fewer if someone else is faster |
| Read your own balance | 0, one signature |

## Confirmations a member's own wallet asks for

A connected wallet asks once for each transaction and once for each signature. Counted on the local mock chain by a wallet that counts what it is asked: `tsx scripts/signatures.ts --local`. The first six rows, a payment and a full leave were also counted in the browser, on the app of commit 9df3c27, with the same result. A new network prompt from the wallet itself is not included.

| Action | Transactions | Signatures |
|---|---:|---:|
| Connect | 0 | 0, one approval |
| Get test dollars | 1 | 0 |
| First add to the pool: approve, make 1,000 private, join | 3 | 1 |
| See your own amount in the round, first time | 0 | 1 |
| Show my balance, first time | 0 | 1 |
| Any of these again, also after a reload | 0 | 0 |
| Add again | 1 | 0 |
| Pay someone | 1 | 0 |
| Take it back | 1 | 0 |
| Leave with part or with everything | 1 | 0 |
| Cash out: request, then finish | 2 | 0 |
| Leave alone, in public | 3 | 0 |
| Finish a round of three alone, if nobody else does | 5 | 0 |
| Someone who was only paid sees the payment and the balance, first time | 0 | 1 |

So a new member's first visit, from connecting to seeing the balance, is one approval, four transactions and three signatures when the keeper finishes the round. The signatures cost no gas. There are three because there is one for each contract whose values are opened: private dollars, pool and pool share. The Zama SDK keeps each for 30 days in the browser and forgets them when the account changes.

## Gas the keeper and the house use

Per visitor round, from the transactions counted in the keeper test (`KEEPER_ROUNDS=20`, [`scripts/test/stage.test.ts`](../scripts/test/stage.test.ts)) at the figures of [`scripts/lib/gas.ts`](../scripts/lib/gas.ts), which come from the simulation above, at 0.1 gwei. Not receipts.

| What | Gas | Test BNB |
|---|---:|---:|
| Keeper: close, settle, three claims | 3,374,000 | 0.000337 |
| House: one joins, one leaves | 2,269,000 | 0.000227 |
| House: the demo payment | 653,000 | 0.000065 |
| **A visitor round** | **6,296,000** | **0.000630** |
| Twenty visitor rounds in a day | 125,920,000 | 0.0126 |
| Once on a new pool: the keeper's and the house's own first round | 8,561,000 | 0.000856 |

Before, both house wallets joined and nobody was paid: 5,822,000 a round. The change adds 474,000 gas, 0.000047 test BNB, a round and about 0.00095 at twenty rounds a day. The daily cap of 0.02 is enough for about 30 rounds; after that the keeper stops with an error rather than spend more. Making another 1,000 private for a house wallet, about every thirteenth join, is not in the table.

## Waiting times

The browser tests write what they measure, failures included, to `evidence/timings.md` when they run against the deployed site. Runs on the mock chain go to `out/local-mock/timings.md`, which is not in the repository: a mock says nothing about Zama's or the testnet's real speed. The file `evidence/timings.md` does not exist yet.
