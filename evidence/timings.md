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
| Show my balance to the figures on screen | 11 | 0 | 1 | 14.7 s | 15.9 s | 2026-12-26T16:45:32.455Z |
| round closed to settled, by the chain's clock | 7 | 0 | 1 | 19.0 s | 23.0 s | 2026-12-26T16:43:36.692Z |
| click on Pay to payment sent, injected wallet | 2 | 0 | 1 | 18.5 s | 19.2 s | 2026-12-26T15:49:26.379Z |
| public exit, all three steps | 2 | 1 | 1 | 36.7 s | 36.7 s | 2026-12-26T15:45:10.000Z |
| cash-out, both steps | 3 | 0 | 1 | 32.2 s | 33.7 s | 2026-12-26T16:46:51.641Z |
| encrypt an amount in the browser | 9 | 0 | 1 | 15.7 s | 16.1 s | 2026-12-26T16:43:36.704Z |
| Zama's network opens a cash-out or public exit, and it is sent | 2 | 0 | 1 | 13.9 s | 14.0 s | 2026-12-26T15:52:22.415Z |
| beat A1, whole test | 2 | 0 | 1 | 5.2 s | 5.3 s | 2026-12-26T16:40:21.848Z |
| Ana clicks Pay to payment sent | 2 | 0 | 1 | 19.6 s | 19.7 s | 2026-12-26T16:41:17.815Z |
| payment sent to readable on Ben's phone | 2 | 0 | 1 | 17.9 s | 18.2 s | 2026-12-26T16:41:17.818Z |
| beat A2, whole test | 2 | 0 | 1 | 55.5 s | 56.0 s | 2026-12-26T16:41:17.821Z |
| Ben leaves to everyone in the netted round is paid out | 2 | 0 | 1 | 134.3 s | 135.6 s | 2026-12-26T16:43:35.436Z |
| beat A3, whole test | 2 | 0 | 1 | 154.3 s | 155.7 s | 2026-12-26T16:43:53.552Z |
| beat A4, whole test | 2 | 0 | 1 | 6.2 s | 6.3 s | 2026-12-26T16:43:59.929Z |
| beat A5, whole test | 2 | 0 | 1 | 50.5 s | 50.5 s | 2026-12-26T16:44:50.353Z |
| beat A6, whole test | 2 | 1 | 1 | 19.4 s | 19.4 s | 2026-12-26T16:45:09.819Z |
| beat A7, whole test | 2 | 1 | 1 | 41.7 s | 41.7 s | 2026-12-26T16:45:56.577Z |
| beat A8, whole test | 2 | 2 | 1 | none | none | 2026-12-26T16:46:54.369Z |
| beat A9, whole test | 4 | 0 | 1 | 0.5 s | 0.8 s | 2026-12-26T16:47:00.461Z |
<!-- /e2e -->
