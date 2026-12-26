# Measured times

From `proof-01`, 2026-12-26T13:50:12.312Z, in Node on the team's machine.

| What | Median | All (ms) |
|---|---:|---|
| Encrypt an amount | 12290 ms | 9747, 12290, 13339, 7900 |
| Net decrypted after close | 11072 ms | 11072 |
| Settle, sent to mined | 5525 ms | 5525 |
| Claim, sent to mined | 5472 ms | 5449, 5489, 5472 |
| Read an own balance (user decryption) | 6051 ms | 7223, 6136, 6098, 10270, 2571, 6054, 6051, 2541, 2581, 2575, 2546, 116 |

<!-- e2e: written by the browser tests -->
## Browser runs

Every run is counted, failures too; median and worst are over the runs that finished. Raw lines: `e2e-timings.jsonl`.

| What | Runs | Failed | Days | Median | Worst | Last run (UTC) |
|---|---:|---:|---:|---:|---:|---|
| Show my balance to the figures on screen | 15 | 0 | 1 | 14.7 s | 15.9 s | 2026-12-26T19:35:38.650Z |
| round closed to settled, by the chain's clock | 8 | 0 | 1 | 19.0 s | 23.0 s | 2026-12-26T19:33:45.008Z |
| click on Pay to payment sent, injected wallet | 2 | 0 | 1 | 18.5 s | 19.2 s | 2026-12-26T15:49:26.379Z |
| public exit, all three steps | 2 | 1 | 1 | 36.7 s | 36.7 s | 2026-12-26T15:45:10.000Z |
| cash-out, both steps | 4 | 0 | 1 | 33.0 s | 36.8 s | 2026-12-26T19:37:13.519Z |
| encrypt an amount in the browser | 10 | 0 | 1 | 15.8 s | 16.2 s | 2026-12-26T19:33:45.038Z |
| Zama's network opens a cash-out or public exit, and it is sent | 2 | 0 | 1 | 13.9 s | 14.0 s | 2026-12-26T15:52:22.415Z |
| beat A1, whole test | 4 | 0 | 1 | 4.8 s | 5.3 s | 2026-12-26T19:30:46.030Z |
| Ana clicks Pay to payment sent | 3 | 0 | 1 | 19.7 s | 21.4 s | 2026-12-26T19:31:41.781Z |
| payment sent to readable on Ben's phone | 3 | 0 | 1 | 17.5 s | 18.2 s | 2026-12-26T19:31:41.786Z |
| beat A2, whole test | 3 | 0 | 1 | 55.7 s | 56.0 s | 2026-12-26T19:31:41.790Z |
| Ben leaves to everyone in the netted round is paid out | 3 | 0 | 1 | 133.1 s | 135.6 s | 2026-12-26T19:33:43.870Z |
| beat A3, whole test | 3 | 0 | 1 | 153.0 s | 155.7 s | 2026-12-26T19:34:01.951Z |
| beat A4, whole test | 3 | 0 | 1 | 6.3 s | 6.9 s | 2026-12-26T19:34:08.877Z |
| beat A5, whole test | 3 | 0 | 1 | 50.5 s | 52.6 s | 2026-12-26T19:35:01.542Z |
| beat A6, whole test | 3 | 1 | 1 | 19.8 s | 20.2 s | 2026-12-26T19:35:21.799Z |
| beat A7, whole test | 3 | 2 | 1 | 41.7 s | 41.7 s | 2026-12-26T19:36:09.323Z |
| beat A8, whole test | 3 | 2 | 1 | 62.5 s | 62.5 s | 2026-12-26T19:37:16.956Z |
| beat A9, whole test | 8 | 0 | 1 | 0.3 s | 0.8 s | 2026-12-26T19:37:17.931Z |
<!-- /e2e -->
