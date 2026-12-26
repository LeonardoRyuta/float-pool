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

## Waiting times

The browser tests write what they measure, failures included, to `evidence/timings.md` when they run against the deployed site. Runs on the mock chain go to `out/local-mock/timings.md`, which is not in the repository: a mock says nothing about Zama's or the testnet's real speed. The file `evidence/timings.md` does not exist yet.
