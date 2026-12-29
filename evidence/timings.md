# Measured times

From `proof-01`, 2026-12-26T13:50:12.312Z, in Node on the team's machine.

| What | Median | All (ms) |
|---|---:|---|
| Encrypt an amount | 12290 ms | 9747, 12290, 13339, 7900 |
| Net decrypted after close | 11072 ms | 11072 |
| Settle, sent to mined | 5525 ms | 5525 |
| Claim, sent to mined | 5472 ms | 5449, 5489, 5472 |
| Read an own balance (user decryption) | 6051 ms | 7223, 6136, 6098, 10270, 2571, 6054, 6051, 2541, 2581, 2575, 2546, 116 |



## Two visits to the live site

2026-12-27, a browser test on https://leonardoryuta.github.io/float-pool/ with a guest wallet and nobody else acting; keeper and house ran in GitHub Actions. Two runs, so no median. Times between transactions are the chain's; the transactions are in [`runs/guest-01.json`](runs/guest-01.json) and [`runs/guest-02.json`](runs/guest-02.json).

| What | Visit 1, 01:04 UTC | Visit 2, 02:57 UTC |
|---|---:|---:|
| Page opened to the visitor's own balance after the round (opening the earlier balance, encrypting and joining included) | 98.0 s | 88.4 s |
| House in the open round when the visitor came | yes, no wait | yes, no wait |
| Join to closed / settled / everyone paid out | 7 s / 25 s / 34 s | 18 s / 35 s / 42 s |
| Who closed that round | the keeper | the visitor, by the button |
| Round closed to both house wallets in the next one | 65 s | 61 s |
| Leave to settled (the visitor pressed the button before the keeper did) | 34 s | 34 s |
| Cash-out, first transaction to second | 19 s | 13 s |
| First join to cash-out done | 2 min 42 s | 2 min 45 s |
| The browser test | failed on its last check | passed, whole |

Keeper job cancelled to the next one's loop started: about 40 s, measured once.

The table of browser runs counts two failed ones. In visit 1 every step worked, then the last check did not: it wants the visitor's line with "U public again" on the outsider panel, which listed only the members of the newest round, and the house had already taken its seats in the next one. The page now keeps that line. The second failed run is the test's own fault: a line added to take pictures waited for a sentence in a closed fold. It stopped before it sent anything.

## Four more payments, not in the table of browser runs

BSC testnet, from pressing "Pay" to "sent" on the page. The browser tests did not make these runs, so the table below leaves them out. All four took longer than the five runs in its row "Ana clicks Pay to payment sent" (worst 21.4 s). We do not know why.

| Run | Pay to sent | Source |
|---|---:|---|
| Recording, 26 December 2026, page served on our computer | 32.5 s | `capture-97/cuts.json`, recorded 2026-12-26T19:59:27Z |
| Recording, 27 December 2026, page served on our computer | 32.8 s | `capture-97-take1/cuts.json`, recorded 2026-12-27T02:38:40Z |
| Recording, 27 December 2026, page served on our computer | 37.7 s | `capture-97-final/cuts.json`, recorded 2026-12-27T03:17:51Z |
| Guest 1 pays Guest 2 on the live site, 29 December 2026 | 38.2 s | [`guest-pay-20261229.json`](guest-pay/guest-pay-20261229.json), `msFromClickToShown` |

The three `cuts.json` files are in our recording folders, not in this repository.

<!-- e2e: written by the browser tests -->
## Browser runs

Every measurement the browser tests wrote to `e2e-timings.jsonl` is counted, failures too; median and worst are over the runs that finished.

| What | Runs | Failed | Days | Median | Worst | Last run (UTC) |
|---|---:|---:|---:|---:|---:|---|
| Show my balance to the figures on screen | 27 | 0 | 2 | 14.7 s | 18.8 s | 2026-12-27T03:35:16.876Z |
| round closed to settled, by the chain's clock | 10 | 0 | 2 | 19.0 s | 23.0 s | 2026-12-27T03:33:41.690Z |
| click on Pay to payment sent, injected wallet | 2 | 0 | 1 | 18.5 s | 19.2 s | 2026-12-26T15:49:26.379Z |
| public exit, all three steps | 2 | 1 | 1 | 36.7 s | 36.7 s | 2026-12-26T15:45:10.000Z |
| cash-out, both steps | 6 | 0 | 2 | 34.5 s | 36.8 s | 2026-12-27T03:36:17.816Z |
| encrypt an amount in the browser | 12 | 0 | 2 | 15.9 s | 16.2 s | 2026-12-27T03:33:41.715Z |
| Zama's network opens a cash-out or public exit, and it is sent | 2 | 0 | 1 | 13.9 s | 14.0 s | 2026-12-26T15:52:22.415Z |
| beat A1, whole test | 6 | 0 | 2 | 4.8 s | 5.3 s | 2026-12-27T03:31:04.720Z |
| Ana clicks Pay to payment sent | 5 | 0 | 2 | 19.7 s | 21.4 s | 2026-12-27T03:31:50.328Z |
| payment sent to readable on Ben's phone | 5 | 0 | 2 | 15.7 s | 18.2 s | 2026-12-27T03:31:50.332Z |
| beat A2, whole test | 5 | 0 | 2 | 55.4 s | 56.0 s | 2026-12-27T03:31:50.338Z |
| Ben leaves to everyone in the netted round is paid out | 5 | 0 | 2 | 119.6 s | 135.6 s | 2026-12-27T03:33:40.437Z |
| beat A3, whole test | 5 | 0 | 2 | 140.1 s | 155.7 s | 2026-12-27T03:33:58.632Z |
| beat A4, whole test | 5 | 0 | 2 | 6.4 s | 6.9 s | 2026-12-27T03:34:05.473Z |
| beat A5, whole test | 5 | 0 | 2 | 50.5 s | 52.6 s | 2026-12-27T03:34:53.116Z |
| beat A6, whole test | 5 | 1 | 2 | 16.4 s | 20.2 s | 2026-12-27T03:35:06.622Z |
| beat A7, whole test | 5 | 2 | 2 | 20.8 s | 41.7 s | 2026-12-27T03:35:27.462Z |
| beat A8, whole test | 5 | 2 | 2 | 54.7 s | 62.5 s | 2026-12-27T03:36:22.209Z |
| beat A9, whole test | 12 | 0 | 2 | 0.3 s | 0.8 s | 2026-12-27T03:36:23.195Z |
| lone visitor, page load to own balance | 3 | 2 | 1 | 88.4 s | 88.4 s | 2026-12-27T03:00:16.576Z |
<!-- /e2e -->
