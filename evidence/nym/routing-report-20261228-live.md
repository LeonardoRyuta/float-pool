# Routing report, 2026-12-28T06:01:05.436Z

- Site: https://leonardoryuta.github.io/float-pool/
- Commit the site was built from: 9e43c6c
- Served script: /float-pool/coi-serviceworker.min.js, /float-pool/assets/index-BLkU5Af9.js
- Measured by `e2e/specs/private-network.spec.ts`: Chromium without a window on one desktop computer, chain 97. Try 1 of the test in this run.
- Tunnel up after 4.3 s.

**Covered here:** the app page opened with private network mode on, a guest wallet chosen, its balance opened (a signature). Read only, no transaction.
**Not covered here:** join, take back, payment (encrypted upload and broadcast) and the opening of a round's net. No transaction was sent for this report. Join, take back and payment over the mixnet are in the runs of 27 December 2026 beside this file (`mixnet-20261227-*.json`), on earlier builds.

## 1. Flows

Counted by the page itself (its own `fetch` and Zama's worker). `site` is this site's own copy of a file.
The logs host (bsc-prebsc-dataseed.bnbchain.org) was not asked by the app in this visit: it asks it only when the first node refuses a block. Section 4 times it with requests the test makes through the page.

| Host | Way | Requests | What |
|---|---|---:|---|
| bsc-testnet-dataseed.bnbchain.org | mixnet | 39 | eth_blockNumber, eth_gasPrice, eth_getBlockByNumber, eth_call, eth_getBalance, eth_getTransactionReceipt, eth_chainId |
| relayer.testnet.zama.org | mixnet | 6 | /v2/user-decrypt, /v2/user-decrypt/{id} |

Hosts the browser itself contacted after the reload into private mode: leonardoryuta.github.io (5), validator.nymtech.net (7); WebSocket: nym-exit-patacon1.patacon-nym.xyz:9001

## 2. Address seen by api.ipify.org

| Way | Address |
|---|---|
| Direct | ours, not recorded |
| Mixnet | 185.246.188.217 |

PASS: they differ, and Nym's directory lists 185.246.188.217 as exit node 3128, nym-exit.nl-17.silentriver.foo.

## 3. Ways around it

| Tried in the page | Result |
|---|---|
| the browser's own fetch, to the BSC node | blocked by the browser |
| the browser's own fetch, to Zama's relayer | blocked by the browser |
| fetch in a worker of its own | blocked by the browser |
| XMLHttpRequest | refused by the page |
| WebSocket | refused by the page |
| sendBeacon | refused by the page |
| a worker from a file | refused by the page |
| an image | blocked by the browser |

PASS: none went out.

## 4. Time, median of 7, first request to each host left out

| Request | Mixnet | Direct |
|---|---:|---:|
| Read of the pool (`eth_call`) | 1422 ms | 120 ms |
| Fee price (`eth_gasPrice`) | 748 ms | 118 ms |
| Zama relayer, key list (`GET /v2/keyurl`) | 638 ms | 81 ms |
| Logs host (`eth_blockNumber`) | 775 ms | 234 ms |

---

Note added by hand, 28 December 2026. Everything above the line was written by the test. It comes from the second run of the whole spec file that day against this site (`pnpm e2e private-network --retries=1`: 10 passed, 1 skipped as it is about the mock build, none retried). In the first run this test failed on "one gateway": the page's first connection had not worked, it reloaded by itself and drew another one (its own state said try 2), so the test saw two gateways.

