# Measured times

From `proof-01`, 2026-12-26T13:50:12.312Z, in Node on the team's machine.

| What | Median | All (ms) |
|---|---:|---|
| Encrypt an amount | 12290 ms | 9747, 12290, 13339, 7900 |
| Net decrypted after close | 11072 ms | 11072 |
| Settle, sent to mined | 5525 ms | 5525 |
| Claim, sent to mined | 5472 ms | 5449, 5489, 5472 |
| Read an own balance (user decryption) | 6051 ms | 7223, 6136, 6098, 10270, 2571, 6054, 6051, 2541, 2581, 2575, 2546, 116 |



## One visit to the live site

2026-12-27, a browser test on https://leonardoryuta.github.io/float-pool/ with a guest wallet and nobody else acting; keeper and house ran in GitHub Actions. One run, so no median. Times between transactions are the chain's; the transactions are in [`runs/guest-01.json`](runs/guest-01.json).

| What | Time |
|---|---:|
| Page opened to the visitor's own balance after the round (opening the earlier balance, encrypting and joining included) | 98.0 s |
| House in the open round when the visitor came | yes, no wait |
| Join to closed by the keeper / settled / everyone paid out | 7 s / 25 s / 34 s |
| Round closed to both house wallets in the next one | 65 s |
| Leave to settled (the visitor pressed the button before the keeper did) | 34 s |
| Cash-out, first transaction to second | 19 s |
| First join to cash-out done | 2 min 42 s |
| Keeper job cancelled to the next one's loop started | about 40 s |

The test itself is counted as failed in the table above, with no time: every step of the visit worked, then its last check did not. It wants the visitor's line with "U public again" on the outsider panel, which lists only the members of the newest round, and the house had already taken its seats in the next one.

<!-- e2e: written by the browser tests -->
## Browser runs

Every run is counted, failures too; median and worst are over the runs that finished. Raw lines: `e2e-timings.jsonl`.

| What | Runs | Failed | Days | Median | Worst | Last run (UTC) |
|---|---:|---:|---:|---:|---:|---|
| Show my balance to the figures on screen | 20 | 0 | 2 | 14.7 s | 18.8 s | 2026-12-27T02:19:19.669Z |
| round closed to settled, by the chain's clock | 9 | 0 | 2 | 19.0 s | 23.0 s | 2026-12-27T02:17:42.715Z |
| click on Pay to payment sent, injected wallet | 2 | 0 | 1 | 18.5 s | 19.2 s | 2026-12-26T15:49:26.379Z |
| public exit, all three steps | 2 | 1 | 1 | 36.7 s | 36.7 s | 2026-12-26T15:45:10.000Z |
| cash-out, both steps | 5 | 0 | 2 | 33.7 s | 36.8 s | 2026-12-27T02:20:19.947Z |
| encrypt an amount in the browser | 11 | 0 | 2 | 15.9 s | 16.2 s | 2026-12-27T02:17:42.722Z |
| Zama's network opens a cash-out or public exit, and it is sent | 2 | 0 | 1 | 13.9 s | 14.0 s | 2026-12-26T15:52:22.415Z |
| beat A1, whole test | 5 | 0 | 2 | 5.0 s | 5.3 s | 2026-12-27T02:14:54.537Z |
| Ana clicks Pay to payment sent | 4 | 0 | 2 | 20.5 s | 21.4 s | 2026-12-27T02:15:49.925Z |
| payment sent to readable on Ben's phone | 4 | 0 | 2 | 16.6 s | 18.2 s | 2026-12-27T02:15:49.929Z |
| beat A2, whole test | 4 | 0 | 2 | 55.5 s | 56.0 s | 2026-12-27T02:15:49.935Z |
| Ben leaves to everyone in the netted round is paid out | 4 | 0 | 2 | 126.3 s | 135.6 s | 2026-12-27T02:17:41.458Z |
| beat A3, whole test | 4 | 0 | 2 | 146.6 s | 155.7 s | 2026-12-27T02:17:59.592Z |
| beat A4, whole test | 4 | 0 | 2 | 6.3 s | 6.9 s | 2026-12-27T02:18:06.056Z |
| beat A5, whole test | 4 | 0 | 2 | 51.2 s | 52.6 s | 2026-12-27T02:18:58.020Z |
| beat A6, whole test | 4 | 1 | 2 | 19.4 s | 20.2 s | 2026-12-27T02:19:09.323Z |
| beat A7, whole test | 4 | 2 | 2 | 31.1 s | 41.7 s | 2026-12-27T02:19:29.888Z |
| beat A8, whole test | 4 | 2 | 2 | 58.3 s | 62.5 s | 2026-12-27T02:20:24.063Z |
| beat A9, whole test | 10 | 0 | 2 | 0.3 s | 0.8 s | 2026-12-27T02:20:25.066Z |
| lone visitor, page load to own balance | 1 | 1 | 1 | none | none | 2026-12-27T01:13:05.014Z |
<!-- /e2e -->
