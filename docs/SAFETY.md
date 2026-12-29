# Safety

What can go wrong with money in Float, what the contracts do about it, and what they cannot do. Testnet only, unaudited.

Tests named here are in [`test/safety/`](../test/safety) and [`test/unit/`](../test/unit) (`pnpm test`, Zama's cleartext mock stack, run in [CI](../.github/workflows/ci.yml) on every push) and in [`sim/sim.ts`](../sim/sim.ts) (`pnpm sim`, live BSC testnet state through `eth_simulateV1`, nothing broadcast, Zama's KMS verifier stubbed, Venus's supply cap set to leave 20,000,000 U of room). None of those tests is a recorded transaction. Real runs on BSC testnet are in [`evidence/runs/`](../evidence/runs). Among them: a rescue on the main pool, 3,667 seconds after the close, where all three members got their exact amounts back ([`rescue-01.json`](../evidence/runs/rescue-01.json); we simulated the silent network by not submitting the decryption), a round refused with one member ([`held-01.json`](../evidence/runs/held-01.json)), someone leaving alone in public ([`publicexit-01.json`](../evidence/runs/publicexit-01.json)), and a round that redeemed from Venus ([`redeem-01.json`](../evidence/runs/redeem-01.json)).

## If something fails

| What fails | What happens | Backed by |
|---|---|---|
| **Venus refuses the supply or the redeem** after the net was decrypted | `settle` reverts as a whole and nothing moves. It can be tried again until the deadline. After it, `rescue` returns every member's exact amounts. The net is public by then and stays public. A full supply cap, whoever filled it, is one such refusal: no new money gets in until there is room, and rounds that redeem still work | safety tests "Venus refuses the supply…" and "Venus refuses the redeem…"; sim "a join above Venus's supply cap makes settle revert, and rescue returns everything" |
| **The decryption never arrives** | One hour after `close` anyone can call `rescue`, which needs no decryption. Each member gets back exactly what they put in. Reading a balance or cashing out still needs Zama's network, so until it returns the money is safe but stuck | unit tests "rescue only after the deadline…" and "settle happens only before the deadline…"; sim "settle after a rate jump…" |
| **The Venus rate moves between close and settle** | Everyone in a round is paid at the rates pinned at `close`, less 20 parts per million. If the rate has risen by more than that, `settle` reverts `RateMoved`; if Venus pays out less than the pinned rate promises, it reverts `VenusShortfall`. Both end in `rescue`. All rounding is down, in the pool's favour | safety tests "claims never exceed holdings" and "rounding favours the pool as a whole"; unit tests "RateMoved…" and "Venus paying less…"; sim "settle 59 minutes after close…" |
| **We disappear, or turn hostile** | The pool has no owner, no pause and no upgrade path. Closing, settling, claiming and rescuing are open to anyone and pay only the member concerned. The keeper has no right that another address lacks. The deployer had one: naming each wrapper's pool, once | safety test "no owner…"; [`FloatPool.sol`](../contracts/src/FloatPool.sol) |

Leaving never depends on the other members or on us: `publicExit` unwraps the pool share to Venus's own deposit token and redeems it there, in three transactions. The amount is public, the unwrap still needs Zama's network, and the redeem needs Venus to pay out. Test: "publicExit: a lone holder turns part of the share…" in [`packages/core/test/chain.test.ts`](../packages/core/test/chain.test.ts).

## The pinned rate and the rounding

`close` reads Venus's exchange rate once and stores two rates, shares per dollar and dollars per share. Each is rounded down and reduced by 20 ppm (0.002%). Every member of the round is paid at those two rates. The buffer covers about seven times the interest of the one hour in which a round can be settled: the simulation moved the rate 2.62 ppm in 59 minutes.

- Joining and leaving again costs a member about 0.004% at an unchanged rate. The difference stays in the pool; nobody can withdraw it.
- Splitting an amount over several addresses never pays more than sending it whole.
- "claims never exceed holdings" plays 200 random sequences of joins, exits, payments, take-backs, rate moves, refusals and rescues, with rounds overlapping. After every step both wrappers hold at least what they owe, and the pool holds at least what all members could claim. The sequences are seeded; `FLOAT_SEED=2 pnpm test -- --grep "claims never"` plays others.

## What others can work out

The arithmetic is encrypted, but the net is public and people can subtract. The app computes these statements from public data (`inferences` in [`packages/core/src/inference.ts`](../packages/core/src/inference.ts)).

- **Names, times and wrapped amounts are public.** Who joined, left, took back and was paid, who paid whom and in which block are all visible, and so are the exact dollars each address wrapped and cashed out. A new address that wraps 140 and joins right away has probably joined with 140, so do not join with the whole amount you wrapped.
- **Three members means three addresses, not three independent people.** An address can also take a seat with an encrypted zero, which the contract cannot see.
- **Any member** of a round knows what the others put in or took out together: the net less their own amount.
- **Two seats of three work out the third**, exactly. In general, whoever holds all seats but one knows the last amount. Safety test "two seats work out the third".
- **Closing is open to anyone**, so anyone can seat two wallets beside a target and close the round.
- **Both house wallets are ours.** In a round where our keeper has seated them, we can work out a lone visitor's amount. An outsider can place it in a range, from the net and the published house ranges (joins and exits of 40 to 120): with one house wallet joining and the other leaving, the amount of a visitor who joined is at most 80 above or below the net into Venus, and more likely near the middle ([why](PRIVACY.md#what-the-house-wallets-do)). A visitor who came first to a new pool may meet two house joins instead: 80 to 240 less than the net.
- **A refused round still shows its net.** If the same members join again with the same amounts and one more person joins, the difference of the two nets is the newcomer's amount.
- **Cashing out everything you were paid shows what you were paid.** The app warns first (`revealRisk`).

More limits, each tied to a simulation case: [`contracts/LIMITS.md`](../contracts/LIMITS.md).

## What stays sealed

`totalsOf(round)` returns the handles of the encrypted join total and exit total. The pool never allows either to anyone else and never marks one publicly decryptable; it does that only to the two net handles. `readSealProof` asks Zama's access control list live. Tests: "round totals are allowed to the pool only…" in `test/safety/` and, against Zama's real list on BSC testnet, in the simulation.

One exception is outside the pool's control. A member who is alone on a side can publish that total, or let others read it, by computing the same ciphertext in the same block; a member that is a contract can do it in the joining transaction. The value published is that member's own amount. The next join or leave on that side makes a new total, but if nobody else uses that side the mark stays through `close`, and a live check of that round then reports the total as public. Simulation case: "a contract that is a side's only member can publish that total, which is its own amount".

This holds for the ciphertext, not for the arithmetic: if only one person leaves in a round, the exit total is that person's amount, which that person knows.

## What `close()` costs

It does not depend on the number of members: the totals are kept up to date by each join and leave, and `close` never loops.

| Members | Compute units | Depth | Gas |
|---:|---:|---:|---:|
| 3 | 4,428,224 | 2,138,096 | 626,715 |
| 5 | 4,428,224 | 2,138,096 | 626,715 |
| 10 | 4,428,224 | 2,138,096 | 626,715 |
| Zama's limit per transaction | 20,000,000 | 5,000,000 | |

Everybody joins in these rounds. Compute units: Zama's own price table (Hardhat plugin 0.14.1) applied to the transaction's operations, test "close costs the same for 3, 5 and 10 members". Gas: simulated on live BSC testnet state, sim case "close costs the same gas for 3, 5 and 10 members"; not a receipt. All other costs: [`contracts/GAS.md`](../contracts/GAS.md).

## Keys that are public or hosted

All of them belong to test wallets on BSC testnet. None has ever held real money, and none has a right in the contracts that another address lacks.

- **The guest wallets' keys are published on purpose**, in [`web/public/guest-wallets.json`](../web/public/guest-wallets.json) and so on the site: three wallets made for this and used for nothing else. Anyone can open their amounts, spend them, or empty them. While our keeper runs, and [only then](OPERATIONS.md#what-is-running-and-when-it-stops), it refills them within the daily limit below: at most half of its test BNB, twelve refills of private dollars a day, and 24 pool balances a day, paid by the house. Never send real funds to them. An amount joined from a guest wallet is not private from anyone.
- **The keeper's and the two house wallets' keys are GitHub Actions secrets** of this repository, read only by [`keeper.yml`](../.github/workflows/keeper.yml). Whoever can change workflows here, or GitHub itself, could use them: to spend what those three wallets hold, and to open the house's amounts, which gives a lone visitor's amount away. They cannot touch another member's money. The job deletes the key files when it ends. A second job in that workflow may start workflows (`actions: write`), so that one keeper follows the other; it has no keys and runs none of our code. A pull request or a fork can start neither.
- **The deployer's key is on one machine and not hosted.** The hosted keeper can lose no more than the balances of its own three wallets. It hands on at most `KEEPER_TOPUP_DAILY_CAP` test BNB a day; what it spends on its own transactions is not capped, so a visitor who makes many rounds can use it up. Then the site says so and rounds can still be finished by their members.
- The hosted keeper's log is public. It names addresses, rounds and transactions, and not what the house joined, left or paid with.
- Before every deploy [`check-dist.mjs`](../tools/check-dist.mjs) looks through the built site for any other key of ours and for e-mail addresses.

## What we rely on

- **Zama:** the key network decrypts correctly and only what the access control list allows, and its contracts on BSC testnet, which Zama can upgrade, keep working. If it stops, nothing can be read or cashed out until it returns.
- **Venus:** money in the pool is lent out through Venus. A loss there is a loss for every member. Nothing here protects against it.
- **An unchecked burn.** `FloatWrapper.release`, which only the pool can call, burns the pool's own sealed balance and pays out the public token behind it. It does not check that the balance covered the burn: a sealed burn that is too large takes nothing and does not fail. So the payout rests on the pool holding what it releases. The test "claims never exceed holdings" checks after every step of its sequences, on the mock chain, that the pool holds at least what its members could claim and each wrapper what it owes.
- **Nobody has audited this code.** An AI review found two serious issues before the freeze: one was fixed, one is a documented limit ([review notes](../contracts/LIMITS.md)).
