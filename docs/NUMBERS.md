# Numbers

Every figure here names the file or command it comes from. Figures from real transactions on BSC testnet are marked as measured; the others come from the code, a simulation or the local mock chain, and say so.

## Settings

| Figure | Value | Source |
|---|---:|---|
| Members needed to close a round | 3 | `PARAMS` in [`test/lib/deploy.ts`](../test/lib/deploy.ts) |
| Time until anyone can rescue an unsettled round | 3,600 s | same |
| Margin on each pinned rate | 20 ppm (0.002%) | same |
| Made private by each of our wallets | 1,000 U | `makePrivate` in [`scripts/lib/run.ts`](../scripts/lib/run.ts) |
| House join, lowest and highest | 40 and 120 U | `HOUSE_RANGES` in [`packages/core/src/inference.ts`](../packages/core/src/inference.ts) |
| House exit, lowest and highest | 40 and 120 U | same |
| Shortest time the keeper leaves a round open | 45 s | `ROUND_MIN_SECONDS` in [`keeper/rules.ts`](../keeper/rules.ts) |
| Demo payment from a house wallet to a visitor | 2 to 6 U, at most one in 24 hours per address and 24 a day | `VISITOR_PAY` and `owesVisitor`, same file |
| Most test BNB that refills the keeper and the house in a day | 0.02 | `TOPUP_DAILY_CAP` in [`keeper/fuel.ts`](../keeper/fuel.ts). The hosted keeper is held to 0.005 by the repository variable `KEEPER_TOPUP_DAILY_CAP`, guests included; they get at most half of it |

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

## Gas, measured

From the receipts in [`evidence/runs/`](../evidence/runs) on BSC testnet, 2026-12-26, at 0.1 gwei.

| Transaction | Times | Lowest | Highest |
|---|---:|---:|---:|
| Make 1,000 private | 7 | 401,725 | 406,588 |
| Join | 12 | 1,144,860 | 1,223,583 |
| Leave with everything | 5 | 984,871 | 1,044,513 |
| Pay | 2 | 628,420 | 652,274 |
| Close | 5 | 543,083 | 567,355 |
| Settle, supplying | 3 | 1,274,112 | 1,393,966 |
| Settle, redeeming | 1 | 1,304,651 | 1,304,651 |
| Claim | 13 | 475,066 | 498,996 |
| Rescue, for each member | 3 | 409,450 | 409,450 |
| Cash out, second step | 1 | 424,615 | 424,615 |

These match the simulation except where Zama's signatures are checked on chain, which the simulation skips: settling, and the second step of a cash-out or a public exit, cost about 310,000 to 330,000 more than simulated.

## Transactions a new member sends

Counted by the browser test "judge path" on the local mock chain ([`e2e/specs/visitor.spec.ts`](../e2e/specs/visitor.spec.ts)). It prints the total. On BSC testnet the same test counted 9 as well.

| Step | Transactions |
|---|---:|
| Get test dollars | 1 |
| First join: approve, make 1,000 private, join | 3 |
| Finish a round of three alone: close, settle, three claims | 5, or fewer if someone else is faster |
| Read your own balance | 0, one signature, the first time |

## Confirmations a member's own wallet asks for

A connected wallet asks once for each transaction and once for each signature. Counted on the local mock chain by a wallet that counts what it is asked: `tsx scripts/signatures.ts --local`. The first six rows, a payment and a full leave were also counted in the browser, on the app of commit 9df3c27, with the same result. A new network prompt from the wallet itself is not included.

| Action | Transactions | Signatures |
|---|---:|---:|
| Connect | 0 | 0, one approval |
| Get test dollars | 1 | 0 |
| First add to the pool: approve, make 1,000 private, join | 3 | 1 |
| See your own amount in the round, first time | 0 | 0 after an add; 1 if nothing was signed before |
| Show my balance, first time | 0 | 0 after an add; 1 if nothing was signed before |
| Any of these again, also after a reload | 0 | 0 |
| Add again | 1 | 0 |
| Pay someone | 1 | 0 |
| Take it back | 1 | 0 |
| Leave with part or with everything | 1 | 0 |
| Cash out: request, then finish | 2 | 0 |
| Leave alone, in public | 3 | 0 |
| Finish a round of three alone, if nobody else does | 5 | 0 |
| Someone who was only paid sees the payment and the balance, first time | 0 | 1 |

So a new member's first visit, from connecting to seeing the balance, is one approval, four transactions and one signature when the keeper finishes the round. The signature costs no gas. It covers the three contracts whose values are opened: private dollars, pool and pool share. The Zama SDK keeps it for 30 days in the browser and forgets it when the account changes.

## Gas the keeper and the house use

Per visitor round, from the transactions counted in the keeper test (`KEEPER_ROUNDS=20`, [`scripts/test/stage.test.ts`](../scripts/test/stage.test.ts)) at the figures of [`scripts/lib/gas.ts`](../scripts/lib/gas.ts), at 0.1 gwei: the simulation above, with the settle figure measured. The keeper and the house have since run on BSC testnet for an afternoon (2026-12-26, rounds 6 to 13); their receipts have not been added up here.

| What | Gas | Test BNB |
|---|---:|---:|
| Keeper: close, settle, three claims | 3,524,000 | 0.000352 |
| House: one joins, one leaves | 2,269,000 | 0.000227 |
| House: the demo payment | 653,000 | 0.000065 |
| **A visitor round** | **6,446,000** | **0.000645** |
| Twenty visitor rounds in a day | 128,920,000 | 0.0129 |
| Once on a new pool: the keeper's and the house's own first round | 8,711,000 | 0.000871 |

Before, both house wallets joined and nobody was paid: 5,972,000 a round. The change adds 474,000 gas, 0.000047 test BNB, a round and about 0.00095 at twenty rounds a day. The daily cap of 0.02 is enough for about 30 rounds; after that the keeper stops with an error rather than spend more. Making another 1,000 private for a house wallet, about every thirteenth join, is not in the table.

## Waiting times

The browser tests write what they measure, failures included, to `evidence/timings.md` when they run against the deployed site. Runs on the mock chain go to `out/local-mock/timings.md`, which is not in the repository: a mock says nothing about Zama's or the testnet's real speed. [`evidence/timings.md`](../evidence/timings.md) holds the times of the first recorded round, measured in Node on the team's machine: the net was decrypted 11.1 s after `close`, and reading an own balance took 6.1 s (median). It is one round, not a statistic. The second half of that file is from the browser on BSC testnet, 2026-12-26: closed to settled 19.0 s (median of 8 rounds, worst 23.0 s), encrypting an amount 15.8 s (median of 10), Show my balance 14.7 s (median of 15), a cash-out 33.0 s (median of 4). All on one day and one machine.
