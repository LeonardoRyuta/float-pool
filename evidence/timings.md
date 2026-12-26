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
| Show my balance to the figures on screen | 7 | 0 | 1 | 14.7 s | 15.9 s | 2026-12-26T16:24:41.651Z |
| round closed to settled, by the chain's clock | 6 | 0 | 1 | 18.5 s | 23.0 s | 2026-12-26T16:22:52.129Z |
| click on Pay to payment sent, injected wallet | 2 | 0 | 1 | 18.5 s | 19.2 s | 2026-12-26T15:49:26.379Z |
| public exit, all three steps | 2 | 1 | 1 | 36.7 s | 36.7 s | 2026-12-26T15:45:10.000Z |
| cash-out, both steps | 2 | 0 | 1 | 32.2 s | 32.2 s | 2026-12-26T16:26:10.784Z |
| encrypt an amount in the browser | 8 | 0 | 1 | 15.7 s | 16.1 s | 2026-12-26T16:22:52.146Z |
| Zama's network opens a cash-out or public exit, and it is sent | 2 | 0 | 1 | 13.9 s | 14.0 s | 2026-12-26T15:52:22.415Z |
| beat A1, whole test | 1 | 0 | 1 | 5.0 s | 5.0 s | 2026-12-26T16:19:40.360Z |
| Ana clicks Pay to payment sent | 1 | 0 | 1 | 19.6 s | 19.6 s | 2026-12-26T16:20:35.519Z |
| payment sent to readable on Ben's phone | 1 | 0 | 1 | 17.5 s | 17.5 s | 2026-12-26T16:20:35.521Z |
| beat A2, whole test | 1 | 0 | 1 | 55.1 s | 55.1 s | 2026-12-26T16:20:35.525Z |
| Ben leaves to everyone in the netted round is paid out | 1 | 0 | 1 | 133.1 s | 133.1 s | 2026-12-26T16:22:50.957Z |
| beat A3, whole test | 1 | 0 | 1 | 153.0 s | 153.0 s | 2026-12-26T16:23:08.633Z |
| beat A4, whole test | 1 | 0 | 1 | 6.1 s | 6.1 s | 2026-12-26T16:23:14.778Z |
| beat A5, whole test | 1 | 0 | 1 | 50.5 s | 50.5 s | 2026-12-26T16:24:05.320Z |
| beat A6, whole test | 1 | 0 | 1 | 19.4 s | 19.4 s | 2026-12-26T16:24:24.745Z |
| beat A7, whole test | 1 | 1 | 1 | none | none | 2026-12-26T16:25:11.956Z |
| beat A8, whole test | 1 | 1 | 1 | none | none | 2026-12-26T16:26:43.738Z |
| beat A9, whole test | 2 | 0 | 1 | 0.5 s | 0.8 s | 2026-12-26T16:26:49.767Z |
<!-- /e2e -->
