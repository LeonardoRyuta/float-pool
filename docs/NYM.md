# Private network mode: routing report

**The same join, take-back and payment, on 27 December 2026. Mode off: 2,428 network-log entries for four outside servers (BSC node 2,359, Zama's relayer 54, Zama's file host 2, an Ethereum Sepolia node 13). Mode on: 0 for those four, in each of two runs.** Each entry is one URL request the browser started, preflight checks included, as Chromium's own network log (`--log-net-log`) recorded it. With the mode on, the requests to the BSC node, the relayer and the Sepolia node went through the mixnet, and Zama's two public key files came from this site's own copy, over a direct connection. The page counted 315 and 163 requests through the mixnet: this mode merges and holds back reads. The runs with the mode on used another test wallet. The run with it off and the second run with it on loaded the same build (main script `index-ggZ7cJ5v.js`), the first run with it on an earlier one (`index-BiPT6mTu.js`); the script names are from our network logs, which are not in the repository. BSC testnet. The counts are in [`direct-20261227-1617.json`](../evidence/nym/direct-20261227-1617.json), [`mixnet-20261227-1558.json`](../evidence/nym/mixnet-20261227-1558.json) and [`mixnet-20261227-1611.json`](../evidence/nym/mixnet-20261227-1611.json); `node tools/nym-count.mjs` recounts them.

Off by default. When it is on, every request this web app makes to a BSC node or to Zama goes through the [Nym mixnet](https://nym.com/docs), or it fails. The one exception is Zama's two public key files: they come from this site's own copy, over a direct connection. The package is Nym's own [`@nymproject/mix-fetch`](https://www.npmjs.com/package/@nymproject/mix-fetch) 3.1.2.

It protects network-level metadata only. It does not make Float or its users private in general. Amounts are sealed by Zama's encryption with it or without it.

**Why Float has a use for it.** Without it, a BSC node and Zama's relayer get three things in one request: the member's internet (IP) address, the wallet address, and what is being opened or sent. The chain never shows who is behind a wallet address, but these two servers get a strong hint. With the mode on they see the address of a mixnet exit.

| | Sees the member's IP address, mode off | Mode on |
|---|---|---|
| BSC nodes | yes, with the wallet address and every read and transaction | no: an exit's address. Still the wallet address and the reads |
| Zama's relayer | yes, with the wallet address and which values are opened | no: an exit's address. Still the rest |
| Zama's file host (public key files) | yes | not contacted: this site has a copy |
| GitHub Pages, which serves the site | yes | yes |
| Nym's directory and entry gateway | not contacted | yes. They can tell that Nym is used |
| The mixnet exit, run by an independent operator | not contacted | no. It sees which servers are asked, when and how much, and can link the requests of one page load to each other. It does not see who asks, nor the content as long as HTTPS holds |
| DNS resolvers (Quad9, Cloudflare or Google) | those of the member's own computer | no: they get an exit's address with the names of the servers asked |
| Anyone reading the chain | no | no. Wallet addresses, who pays whom and each round's net stay public |

## 1. Every outbound flow

| What | Host | Way in this mode |
|---|---|---|
| Reads of the pool, balances, blocks, receipts, this wallet's count of transactions | `bsc-testnet-dataseed.bnbchain.org`; on failure the next node in the list | mixnet |
| Broadcast of a signed transaction (`eth_sendRawTransaction`) | same | mixnet |
| Event logs. The web app asks for them only when the first node refuses a block | `bsc-prebsc-dataseed.bnbchain.org` | mixnet |
| Upload of an encrypted amount with its proof (`/v2/input-proof`) | `relayer.testnet.zama.org` | mixnet |
| Opening a balance (`/v2/user-decrypt`) and polling for it | same | mixnet |
| Opening a round's net (`/v2/public-decrypt`) | same | mixnet: routed by the same code, not yet exercised |
| Key list (`/v2/keyurl`) | same | mixnet |
| The read Zama's SDK makes on Ethereum Sepolia | `ethereum-sepolia-rpc.publicnode.com` | mixnet |
| Names of the hosts above, looked up over HTTPS by Nym's client | Quad9, then Cloudflare, then Google: the package's defaults, read in its documentation, not measured by us | mixnet |
| Zama's two public key files, 4.6 MB, the same for everybody | this site's own copy | **direct**, to the host that already served the page. `node tools/zama-keys.mjs --check` compares the copies with Zama's, byte for byte |
| The page itself, fonts, code | GitHub Pages | **direct**: the page has to come from somewhere before it can run Nym's client |
| List of Nym's nodes | `validator.nymtech.net` | **direct**: needed before there is a tunnel |
| Entry into the mixnet | one Nym gateway, a WebSocket on port 9001 in our runs; drawn anew at every load of the page | **direct**: this is the tunnel |
| A link the visitor opens (BscScan, faucet, this file) | that site | **direct**: an ordinary visit in a new tab. BscScan sees the IP address with what is looked at. **The faucet gets the IP address together with the wallet address** typed into it, which matters for a throwaway wallet |

MetaMask and other browser wallets send through servers of their own, which a page cannot change. So they cannot be connected while the mode is on, and the pages where a wallet is chosen and where the mode is turned on say so. It covers the guest and the throwaway wallet, which sign inside the page.

## 2. How it is enforced

One function carries every request, [`mixnetFetch`](../packages/core/src/route.ts). Around it are three independent stops:

1. **The code.** `fetch` is replaced in the page and in Zama's encryption worker before any request. `XMLHttpRequest`, `WebSocket`, `EventSource`, `WebTransport`, `RTCPeerConnection`, `SharedWorker`, `sendBeacon` and workers started from a file throw `DirectConnectionRefused`.
2. **The browser.** An inline script in [`index.html`](../web/index.html) sets a Content-Security-Policy before anything loads. It allows the page's requests only to this site, `validator.nymtech.net` and WebSockets on port 9001 (`wss://*:9001`), and runs no inline script after it. Section 5 says what it leaves open.
3. **No way back by itself.** If the tunnel fails, requests fail. The page says so and offers two buttons: connect again, or turn it off. It never switches to a direct connection alone.
4. **The choice belongs to the tab.** A private tab stays private through reloads, Back and links, also when another tab of the same browser turns the mode off. Only the button in that tab ends it: it says what becomes visible to whom, asks again, and signs the wallet out before the page reloads. An address can turn the mode on (`?route=nym`), never off. Back, Forward and a reload cannot: in a tab whose mode was turned off, an older entry of its history with `?route=nym` in the address stays direct, and the parameter is removed. Typing or clicking such an address does turn it on. A new tab starts private if the last choice in this browser was private. Two things are such a choice: the button, and opening an address with `?route=nym` in a tab that was not private yet. A reload of a tab that is already private is not one, so it does not undo what was turned off in another tab. Nor is the link "See it as the person you paid": its tab is private because the tab it was opened from is, and nothing is remembered for later tabs.

Limits of these stops:

- The policy cannot name one gateway, because it is another one at every load. It allows a WebSocket to **any** host on port 9001. In Nym's directory all 575 entry gateways that offered a `wss` port offered 9001 (29 December 2026). The two BSC WebSocket nodes we tried listen on port 443, which is refused. In the page itself the code stops every WebSocket; an empty frame or window and a worker started from a blob, Nym's own included, are held by the policy alone. A new window with a plain file of this site is held by neither.
- The site installs a service worker, the package [`coi-serviceworker`](https://github.com/gzuidhof/coi-serviceworker), which adds two headers that isolate the page from other sites. By its code it passes on what the page requests and starts no request of its own. We read that; we did not measure it: our browser tests run with service workers switched off, except the one for the switch below.
- **The moment of turning it on.** The page that is left asked the nodes directly, and the service worker finishes such a request even when its page is gone. So after the press on "Turn it on and reload" that page asks nothing more and waits until nothing is under way, for at most five seconds, and only then loads the private page. In 36 rounds on 30 December 2026 no direct request ended after the private page was asked for. One that has been running for longer than five seconds still can: with a node slowed by 7 s it did in 3 rounds of 3. **Typing `?route=nym` over an open direct page has no such wait.** Up to 56 requests of that page still ended then in our runs, for under a second, and some began just after the private page was asked for. They can carry the address of a wallet in use. They belong to the direct page and go to the node it was already using, not to a new one. **So use the button, or start with `?route=nym` in a new tab.** The figures are [below](#if-you-type-the-address-over-an-open-page). If the private page has not begun to arrive twenty-five seconds after it was asked for, the old page gives that load up, says that the private page did not load, and goes on directly.
- A Content-Security-Policy in a page does not cover browser extensions or the browser's own services.
- **What was sent before counts.** The mode is off on a first visit, so the page has asked the nodes directly before anyone can turn it on. To start with it on, open the site with `?route=nym`. A wallet used over the direct connection before has already been seen with that IP address.
- **So does what is sent after.** A wallet used privately and chosen again over the direct connection is then seen with the IP address, and what it did privately can be connected with it.

### If you type the address over an open page

Measured on 30 December 2026 on a local copy of the testnet site in Chromium. A round is one change from a direct page to the private one. Counted are requests to a BSC node that ended after the private page was asked for.

| How | Wallet | Node slowed by | Rounds | Rounds with a late request |
|---|---|---:|---:|---|
| The button | none | | 12 | 0 |
| The button | signed in | | 12 | 0 |
| The button | signed in | 0.4 s | 12 | 0 |
| The button | none | 7 s | 3 | 3; the last 1.9 s after |
| Typed, page still loading | none | | 12 | 7; up to 16 requests, the last 0.17 s after |
| Typed, page still loading | signed in | | 10 | 10; up to 56 requests, the last 0.30 s after |
| Typed, page still loading | signed in | 0.4 s | 10 | 10 |
| Typed, page open for 9 s | signed in | | 8 | 7; up to 3 requests, the last 0.24 s after |
| Typed, page open for 9 s | none | 0.4 s | 8 | 8; one request each, the last 0.76 s after |

In some of the typed rounds up to 20 requests also began after the private page was asked for, at most 0.06 s later. Some of the late requests carried the wallet's address. How often this happens on other computers and connections, in Firefox or in Safari: not measured.

**To avoid it,** open the site with `?route=nym` from the start, in a new tab, or press "Turn it on and reload" on the page Private network.

## 3. Check it yourself

1. Open <https://leonardoryuta.github.io/float-pool/?route=nym#/app> with the browser's developer tools on the Network tab. (Deployed; QA opened it there on 27 December 2026.)
2. Press "Use a guest wallet", then "Show my balance" on the page Pay. If the page "Add to the pool" opened instead, choose Pay in the menu.
3. Expected hosts in the Network tab: `leonardoryuta.github.io`, `validator.nymtech.net`, one `wss://` gateway. There must be no line for `bnbchain.org`, `zama.org`, `publicnode.com` or `amazonaws.com`.
4. In the console, `await fetch("https://api.ipify.org").then(r => r.text())` gives the address other servers see. Compare it with the one in an ordinary tab.
5. In the page, choose "Private network" in the menu. It shows how many answers have come through the mixnet since this page was loaded, and "Ask again" asks the BSC node once more. The link "What this hides, what it does not, and where this page's requests went" leads to the count per host (`#/network/details`). Step 3 is the stronger check: these counts are the page's own.

The same as a test, against the public site, read only: it chooses a guest wallet, presses "Show my balance" and writes the flows, the address seen, the ways around it and the times to `test-results/routing-report.md`.

```bash
FLOAT_SITE_URL=https://leonardoryuta.github.io/float-pool/ FLOAT_SITE_COMMIT=<commit the site was built from> pnpm e2e private-network --retries=1
```

Without `FLOAT_SITE_URL` it builds the site and runs against a local server. Leave `FLOAT_KEYS_DIR` unset.

The full path (pay, join, close, open the net, settle, pay out) is `e2e/specs/private-send.spec.ts`. It sends transactions, so it is skipped unless `FLOAT_NYM_SEND=1` is set; `FLOAT_NYM_DRY=1` fills in the forms and sends nothing, also when the other is set. Against the public site it first checks `FLOAT_SITE_COMMIT` against GitHub's deployment of it, and it fails if it cannot show which way the requests went. It has not been run for real yet.

The next three sections are from [`routing-report-20261228-live.md`](../evidence/nym/routing-report-20261228-live.md): 28 December 2026, the public site, built from commit `9e43c6c` (served script `index-BLkU5Af9.js`), Chromium without a window on one desktop computer. **It covers opening the app page with the mode on, choosing a guest wallet and opening its balance.** It does not cover joining, taking back, paying or opening a round's net: no transaction was sent for it. Join, take back and payment over the mixnet are in section 7, on earlier builds.

In the first run of the tests that day this one failed because it saw two gateways: the page's first connection had not worked and it had reloaded for another. The report is from the next run, in which all passed without a retry.

The [report of 27 December](../evidence/nym/routing-report-20261227.md) is older: a local server, no balance opened, only the BSC node in its flows.

| Flow in the page | Way | Requests |
|---|---|---:|
| `bsc-testnet-dataseed.bnbchain.org` | mixnet | 39 |
| `relayer.testnet.zama.org` (`/v2/user-decrypt`) | mixnet | 6 |

The logs host was not asked by the app in this visit. The hosts the browser itself contacted were this site, `validator.nymtech.net` and one WebSocket to a gateway.

### The new pages, 30 and 31 December 2026

The site's pages were rebuilt after that report. We looked again on a local copy of the testnet site, in Chromium, with a guest wallet and the browser's own network log on, in two visits. From turning the mode on until turning it off, more than five minutes that included the pages Private network, Round, "What an outsider sees", "How this works" and Home and opening one balance, the log of each visit holds these and no others:

| Host | Requests the browser started |
|---|---:|
| This site | 12 |
| `validator.nymtech.net`, Nym's directory | 20, half of them preflight checks |
| One Nym gateway, port 9001 | 2 WebSockets |
| A BSC node, Zama's relayer | 0 |

Not measured on the new pages: joining, paying, taking back, closing or settling a round through the mixnet, how long they take to load through it, the public site, Firefox, Safari and phones. The transactions and load times in section 7 are from the pages before.

## 4. Address seen from outside

| Way | Address |
|---|---|
| Direct | ours, not recorded |
| Mixnet | 185.246.188.217 |

PASS: they differ, and Nym's directory lists 185.246.188.217 as exit node 3128, nym-exit.nl-17.silentriver.foo. The page asked the echo service api.ipify.org through the tunnel, the test asked it directly. The test looks the address up in Nym's directory and fails if no exit node has it.

## 5. Ways around it, tried in the page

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

"Blocked by the browser" is the Content-Security-Policy, "refused by the page" our code. The test also counts every host the browser contacted, workers included, while this went on. A second test cuts off Nym's directory: the page then sends nothing to anybody else and asks before it goes back to a direct connection. A third switches the mode off in one tab while another reloads by itself. A fourth runs two private tabs at once.

### Frames, windows, workers and the rest, 29 December 2026

Until 29 December the policy allowed `wss:` to every host and inline scripts. Code running in the page could take a fresh `WebSocket` from an empty frame, an empty window or a worker of its own and reach a BSC node directly: on the live site `wss://bsc-testnet.drpc.org` answered with chain id 0x61. The browser could also be told to load an address of another host ahead (speculation rules). **No code of this app or of Nym's client was seen doing either; it takes code put into the page.** Now both are refused, and `e2e/specs/private-network.spec.ts` tries them ("a frame, a window or a worker brings no direct WebSocket to a BSC node").

A worker started through a frame from this site's own file of Zama's encryption code had no policy either. It takes commands by message, and it reached a BSC node over HTTPS and WebSocket and Zama's relayer over HTTPS. The policy now allows a worker only from a blob, which it holds, and from the file of the service worker. The same test tries that too.

Tried in Chromium by hand, on a local build with this policy, with the browser's network log on:

| Tried by code put into the page | Result |
|---|---|
| `WebSocket` to a BSC node from an empty or written (`srcdoc`) frame, an empty window, a worker from a blob, a frame's worker or shared worker | blocked by the browser |
| `WebSocket` to any host on port 9001 from such a frame, window or worker | **not blocked** |
| `fetch`, `XMLHttpRequest`, `EventSource`, `WebTransport` from an empty frame; `fetch`, `EventSource`, `WebTransport` from a worker | blocked by the browser |
| A frame with a file of this site, another site, a `blob:` or a `data:` address; a frame that moves itself to another site | blocked by the browser |
| A worker from this site's file of Zama's encryption code, started through a frame | blocked by the browser |
| A worker from a `data:` address | refused by the page |
| Form sent to another site, `ping` of a link, `prefetch`, `modulepreload`, style sheet or script of another site, speculation rules | blocked by the browser |
| A service worker from a `blob:` address | refused by the browser |
| WebRTC from an empty frame or window | **not blocked**: UDP packets reached a listener and, with a relay (TURN) server named by that code, a TCP connection too. The policy has no working rule for it (`webrtc 'block'` changed nothing). WebRTC does not speak a BSC node's protocol, but a server chosen by that code would see the IP address |
| Moving the page to another site, or opening one in a new window | **not blocked**: this is an ordinary visit, and the address can carry data |
| `WebSocket` or `fetch` from a new window with a plain file of this site (`favicon.svg`) | **not blocked**: the policy is written into the page, and that window has none |
| `<link rel="prerender">` | **not blocked**: in a full Chromium and in Edge the request goes out. The code cannot read the answer, but that server sees the IP address and the address asked for. We know of no policy rule for it. The browser our tests use ignores this tag |
| `preconnect`, `dns-prefetch` | not shown: our test browser did neither, even without the policy. The policy has no rule for them |

So these stops hold for the requests we saw the app and its libraries make. They do not hold against hostile code running in the page, which could read a throwaway or guest wallet's key anyway. Our QA also ran the attempts in Playwright's Firefox 162 and WebKit 27.2 on 29 December 2026, before the rule for workers from a file was added: the WebSocket ways that the first change closes were blocked in both, port 9001 and the window with a plain file were open in both, and WebRTC got out in Firefox and could not be tested in WebKit. The rows about tags were not verified there.

The tests block the service worker of section 2. The attempts from frames, windows and workers were first made on the live site with it running, and `fetch` was blocked there too.

## 6. Time per request

Median of 7 requests in one visit, the first request to each host left out. The times were taken by the test, which sends these four itself, through the page and directly from the same computer.

| Request | Mixnet, 28 December | Direct, 28 December | Mixnet, 27 December (older report) | Direct, 27 December |
|---|---:|---:|---:|---:|
| Read of the pool (`eth_call`) | 1422 ms | 120 ms | 749 ms | 122 ms |
| Fee price (`eth_gasPrice`) | 748 ms | 118 ms | 835 ms | 119 ms |
| Zama relayer, key list (`GET /v2/keyurl`) | 638 ms | 81 ms | 638 ms | 92 ms |
| Logs host (`eth_blockNumber`) | 775 ms | 234 ms | 817 ms | 235 ms |

The first request to a host opens a connection inside the tunnel and takes several seconds. The table on the page's details (`#/network/details`) can show a longer median: it counts everything since the page was loaded, so that first request too, many reads sent together, and large answers such as blocks and receipts.

## 7. Real transactions through the mixnet

BSC testnet, 27 December 2026, one desktop computer, Chromium without a window, guest test wallets of ours that sign in the page. Seconds from the click until the page showed the result. Each column is **one run**, not an average.

| Step | Mixnet, first run | Mixnet, second run | Mixnet, third run, after the review | Direct |
|---|---:|---:|---:|---:|
| Page to first pool figure | 38.8 | 67.8 | 28.2 | 2.0 |
| Show my balance (Zama user decryption) | 92.6 | 47.0 | 36.4 | 8.5 |
| Join the open round with 25 (encrypt, upload, send) | 257.0 | 145.0 | 84.7 | 39.2 |
| Take it back | 82.2 | 38.3 | not done | 3.9 |
| Pay 1.00 (encrypt, upload, send) | 124.5 | 58.2 | 53.1 | 29.6 |

| Run | Join | Take back | Payment |
|---|---|---|---|
| Mixnet, first | [`0xc73a9e3e`](https://testnet.bscscan.com/tx/0xc73a9e3e125c06710b89e96384150c03a36cec45197678d1e0e537abddca985e) | [`0xdeb2ce08`](https://testnet.bscscan.com/tx/0xdeb2ce0821f46bbb8edc55b30b65f3f21cc6259279a5e18c1662f1c6c95f5b7d) | [`0xcfa222b8`](https://testnet.bscscan.com/tx/0xcfa222b8f885e9b4ca48d710f335d91fe7029c96e0f842bbe2d01c54ec1f79cb) |
| Mixnet, second | [`0x9ed8f864`](https://testnet.bscscan.com/tx/0x9ed8f8642e4ac9787ae167271b400bdf50f37df5cd0a5df7e267c9bf12b0f3b9) | [`0x1797aa6c`](https://testnet.bscscan.com/tx/0x1797aa6ceb5d8e53ee6e0cb436a61e1a81d725a3275e760c26b664af9b9a6aad) | [`0x4f099cc5`](https://testnet.bscscan.com/tx/0x4f099cc556db1366780483aa53e9e4d8dce559c85b0bfe58258369e17e940dc0) |
| Mixnet, third | [`0xa911dbf4`](https://testnet.bscscan.com/tx/0xa911dbf4c798ce23ac7ab7898b472ab09c30536ae110ab4f52e2cee8fb36f4a6) | not done | [`0x2e7da25c`](https://testnet.bscscan.com/tx/0x2e7da25cb4ecb5a3697e28842625ffbda11f96a45982e7742c1881637e633b96) |
| Direct | [`0x998cf17e`](https://testnet.bscscan.com/tx/0x998cf17e68cb07b4b36f09899ef68011e6df650e03c222e3c3f5f2990c0e3def) | [`0xbe08f5b1`](https://testnet.bscscan.com/tx/0xbe08f5b1479de8b58ff1e5c37d39cddb841c1779d95d5c3f14314ad995b88efe) | [`0x7550872f`](https://testnet.bscscan.com/tx/0x7550872f32439791e078ef4295042a18449b11ca1285f22d4d55fa777d0b6af4) |

The chain does not show which way a transaction came, so the proof is in the browser's own network log (Chromium's `--log-net-log`, below the page, where no page code can hide anything). Besides this site it holds in the mixnet runs only `validator.nymtech.net` and one gateway for each tab. In the direct run it holds the BSC node, Zama's relayer, Zama's file host and the Sepolia node. The hosts, and for the mixnet runs every request with its time and size, are in [`evidence/nym/`](../evidence/nym). Request parameters and our IP address are not recorded there.

The second run was faster because of changes made after the first: reads to one host leave in few requests, equal ones once; large answers go apart from small ones; the page's regular reads wait while a member's own action runs. After the second run receipts and blocks were kept, fewer round times read, and the connection check, the tab's own choice and the new Nym client at every load were added.

The third run used the build with all of that (commit `ee8a753`), in a browser profile with two private visits before it. During the join the button that turns the mode off was disabled. After the payment "See it as the person you paid" opened a second private tab, which was connected after 9.8 seconds while the first went on. There was no take back: the wallet stayed in round 47. After this run only the sentence with these times in the app and changes to what is said about rounds (FIX-11) came in; the way requests take did not change. Three runs show a range, not a typical time.

| Later visits, median (fastest to slowest) | Mixnet | Direct |
|---|---:|---:|
| Page to first pool figure, 8 and 5 visits | 22.9 s (20.9 to 52.4) | 2.0 s (1.7 to 2.3) |
| Show my balance, the same visits | 31.2 s (24.2 to 36.1) | 8.5 s (8.5 to 8.6) |
| Page to first pool figure with the 4 KB connection check, 25 visits, 3 of them on the second try | 20.5 s (13.7 to 54.8) | |
| Tunnel set-up in those 25 visits | 5.6 s (3.3 to 13.8) | none |
| Upload of one encrypted amount with its proof, 38 KB, 16 uploads | 12.2 s (7.3 to 19.5) | not measured alone |

Raw figures: [`visits-20261227.json`](../evidence/nym/visits-20261227.json).

**The whole app page, before the redesign.** The first figure is not the page. `#/app` was then one page with both rounds, the balance and the forms; they are separate pages now, whose loading times through the mixnet are not measured. On 28 December 2026 we loaded `#/app` five times with the build before this change (28f214a) and five times with the one after it, in turn, without a wallet, a new browser each time. Seconds from the start of the load, median (fastest to slowest):

| Shown on the page | Before | After | Direct, after, 5 loads |
|---|---:|---:|---:|
| Both rounds and their state | 50.6 (36.9 to 78.7) | 35.7 (25.4 to 40.8) | 2.0 (1.7 to 2.4) |
| Who joined or left, for every member | 108.7 (88.3 to 151.5) | 43.2 (30.6 to 49.4) | 2.9 (2.5 to 3.4) |
| How long the open round has been ready | 102.5 (76.5 to 139.6) | 50.6 (32.7 to 54.2) | 2.6 (2.2 to 2.9) |
| The line "Still reading through the mixnet" is gone | 139.0 (106.3 to 169.2) | 85.6 (63.4 to 94.2) | |
| Everything, and nothing more on its way | 141.0 (108.4 to 171.3) | 117.7 (82.7 to 123.2) | |

No load failed. One of the five before the change needed a second try to connect; none of the five after it did, so part of the difference in the slowest load is chance. The site was served by the same computer, so the download of its files, 6.5 MB for Nym's client, is not in these times. Raw figures: [`app-loads-20261228.json`](../evidence/nym/app-loads-20261228.json).

What changed in this mode: who joined or left is shown as soon as it is read, and a receipt's transaction is looked up when "Receipt" is pressed (now on a round's details page). The large question about old rounds (about 100 KB) no longer travels together with the small ones. Rounds before the last three, usual times and the exact payout of a round that took money out of Venus are read last. The times of recent rounds therefore come later than before.

## 8. Known limits

- **It is slow**, and it varies from visit to visit. The whole app page, as it was before the redesign, took 83 to 123 seconds in five loads (section 7). The figures above are from one computer on two days.
- **Gateways and exits are picked by chance, and some do not work.** We met three kinds: a gateway that was down, an exit that passed nothing on, and an exit that answered small requests while everything larger than about one network packet was lost. So the page counts the tunnel as ready only once a node has answered a 4 KB request through it. Otherwise it reloads and draws again, up to four tries, and then asks the member. In 25 visits, each in a fresh browser profile, 3 needed a second try, and all 25 got their figures. The draw can hit the same gateway twice.
- **A new Nym client at every load.** Nym's package keeps one client under a fixed name unless told otherwise. A second tab then could not connect, a reload kept its gateway, and that gateway could recognise a returning browser. A review found this. Each load now makes a client with a random name, and the stored keys of closed pages are deleted at the next load, where the browser supports it. Two private tabs at once are tested.
- **A page crash we could not explain.** In our first visit the browser tab crashed 44 seconds after the first figure, while a balance was being opened. We do not know the cause and could not make it happen again: not in more than 60 later visits on the same computer, with the browser's error output kept for most of them. Nothing had been sent. If it happens, reload the page.
- **A long wait can leave a transaction uncertain.** If the answer to a broadcast is lost, the page looks the transaction up by its hash before it says that it failed. If the mixnet has stopped answering altogether, the page asks the member to look at their activity first.
- An idle tunnel is dropped after about a minute ([nymtech/nym#7558](https://github.com/nymtech/nym/issues/7558)), so the page sends one small request when nothing has been answered for 20 seconds.
- Another exit needs a reload ([nymtech/nym#7548](https://github.com/nymtech/nym/issues/7548)).
- Not checked by us: how well the mixnet withstands somebody who watches both ends of it. That is Nym's claim, not ours. An exit cannot read the requests as long as HTTPS holds, but it sees which hosts are asked.
- The mode is for the web app. The keeper and the scripts connect directly.
- Not tried: phones, Firefox and Safari.
- GitHub Pages compresses Nym's client. Measured on the live site on 27 December 2026: `dist-CTiKjvMp.js`, `Content-Encoding: gzip`, 6,554,042 bytes instead of 18 MB. To check: `curl -sI -H "accept-encoding: gzip"` on that file under `/float-pool/assets/`.

## 9. Size

`pnpm build`, bytes, and compressed with gzip. Nym's client is loaded only when the mode is on.

| | `main` at 2dea094 | With this mode |
|---|---:|---:|
| Main script, loaded by everybody | 1,489,220 (414,543) | 1,506,779 (421,074) |
| Nym's client, only in this mode | | 18,447,243 (6,430,512) |
| Zama's encryption worker, wrapped, only in this mode instead of the usual one | | 4,870,155 (2,850,712) |
| Copy of Zama's key files, only in this mode | | 4.6 MB |
| All files of the site | 11,755,625 | 39,723,326 |

Licence of Nym's packages: Apache-2.0, see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
