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
| Show my balance to the figures on screen | 3 | 0 | 1 | 15.3 s | 15.9 s | 2026-12-26T16:05:01.178Z |
| round closed to settled, by the chain's clock | 5 | 0 | 1 | 18.0 s | 23.0 s | 2026-12-26T16:04:50.771Z |
| click on Pay to payment sent, injected wallet | 2 | 0 | 1 | 18.5 s | 19.2 s | 2026-12-26T15:49:26.379Z |
| public exit, all three steps | 2 | 1 | 1 | 36.7 s | 36.7 s | 2026-12-26T15:45:10.000Z |
| cash-out, both steps | 1 | 0 | 1 | 32.1 s | 32.1 s | 2026-12-26T15:52:22.078Z |
| encrypt an amount in the browser | 7 | 0 | 1 | 15.7 s | 16.1 s | 2026-12-26T16:07:02.108Z |
| Zama's network opens a cash-out or public exit, and it is sent | 2 | 0 | 1 | 13.9 s | 14.0 s | 2026-12-26T15:52:22.415Z |
<!-- /e2e -->
