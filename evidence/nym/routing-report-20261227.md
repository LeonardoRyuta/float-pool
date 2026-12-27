# Routing report, 2026-12-27T17:57:45.329Z

Site: http://localhost:4391/. Tunnel up after 5.8 s. Read only, no transaction.

## 1. Flows

| Host | Way | Requests | What |
|---|---|---:|---|
| bsc-testnet-dataseed.bnbchain.org | mixnet | 6 | eth_blockNumber, eth_gasPrice, eth_getBlockByNumber, eth_call, eth_getBalance |

Hosts the browser itself contacted: localhost:4391 (1), validator.nymtech.net (7); WebSocket: nym-exit.is-2.silentriver.foo:9001

## 2. Address seen by api.ipify.org

| Way | Address |
|---|---|
| Direct | 203.0.113.7 (ours, replaced) |
| Mixnet | 207.244.254.173 |

PASS: they differ.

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
| Read of the pool (`eth_call`) | 690 ms | 116 ms |
| Fee price (`eth_gasPrice`) | 694 ms | 119 ms |
| Zama relayer, key list (`GET /v2/keyurl`) | 880 ms | 106 ms |
| Logs host (`eth_blockNumber`) | 789 ms | 234 ms |
