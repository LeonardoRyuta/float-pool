# Routing report, 2026-12-27T19:51:22.376Z

Site: http://localhost:4391/. Tunnel up after 3.7 s. Read only, no transaction.

## 1. Flows

| Host | Way | Requests | What |
|---|---|---:|---|
| bsc-testnet-dataseed.bnbchain.org | mixnet | 4 | eth_blockNumber, eth_gasPrice, eth_getBlockByNumber, eth_call, eth_getBalance |

Hosts the browser itself contacted: localhost:4391 (1), validator.nymtech.net (7); WebSocket: nym-exit.nl-1.silentriver.foo:9001

## 2. Address seen by api.ipify.org

| Way | Address |
|---|---|
| Direct | 203.0.113.7 (ours, replaced) |
| Mixnet | 91.226.227.44 |

PASS: they differ, and Nym's directory lists 91.226.227.44 as exit node 3268, node-10.privacymeow.fyi.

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
| Read of the pool (`eth_call`) | 749 ms | 122 ms |
| Fee price (`eth_gasPrice`) | 835 ms | 119 ms |
| Zama relayer, key list (`GET /v2/keyurl`) | 638 ms | 92 ms |
| Logs host (`eth_blockNumber`) | 817 ms | 235 ms |
