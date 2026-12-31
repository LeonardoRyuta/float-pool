# Float

**Pay from money still earning on Venus. BscScan can't read the payment amount.**

A team pools test dollars in a Venus lending market on BSC testnet and pays people out of that pool. Inside it, what each person holds or pays is sealed with the Zama Protocol; addresses, each round's net and cash-outs are public.

**Who it is for:** someone paid in stablecoins from a team wallet, and whoever pays them.

**BSC testnet, test dollars, unaudited.**

- **Try it:** https://leonardoryuta.github.io/float-pool/ lends you a test wallet ([two-minute path](#try-it-in-two-minutes)).
- **Check a payment:** open [Ana's payment to Ben](https://leonardoryuta.github.io/float-pool/#/?tx=0x6d86922fdf85513963c7685c18b5df9c950e01050c9206b0602abb95bca1ab3e), press "Who can open this?" and type your own address. It asks Zama's access list on the chain.

| What Ana sees | What everybody else sees |
|---|---|
| [![Ana's page after a payment: You paid Ben 80.00 U. What BscScan shows: sealed. She has 160.00 left.](docs/img/pay-sent.png)](docs/img/pay-sent.png) | [![The same payment without a wallet: Ana paid Ben, sealed. Who can open this? Ana yes, Ben yes, anyone no.](docs/img/payment-from-outside.png)](docs/img/payment-from-outside.png) |
| **What Ben sees** | **A round, once it is settled** |
| [![Ben's page: Received from Ana, worth now 80.00 U.](docs/img/received.png)](docs/img/received.png) | [![Ben's page of a settled round: 300.00 in, 80.00 out, Venus saw 220.00.](docs/img/round-settled.png)](docs/img/round-settled.png) |

The pictures are the app's own pages at 1920x1080, taken on 31 December 2026 on the local mock chain, where nothing is encrypted for real. Ana, Ben and the others are test wallets of ours, and we chose the amounts. The page of the round did not read the 300 from the chain: we gave it that figure, and it says so.

**300 in, 80 out, Venus saw 220, on BSC testnet too.** In one recorded round, three members put in 300 U and one took out 80 U, each amount encrypted with the Zama Protocol. The Venus market got one deposit of 220 U: [the transaction](https://testnet.bscscan.com/tx/0xb0f85c9e6091cb916aafaada2e238a17c986626a248c3a2f0674becf76f86ee0), [the whole run](evidence/runs/netted-07.json). All four wallets are ours and we chose the amounts, so that anyone can check the sum.

## The problem

> "I get paid in crypto. My colleagues don't know how much I earn. If any of them discovered the address I'm paid into, they'd know my salary by looking up my address."
> [nevi-me on Hacker News, 12 September 2022](https://news.ycombinator.com/item?id=32816517)

Say Ana runs a studio and Ben is her freelancer: on a public chain, anyone who has his address can read what she pays him. In Float the explorer shows that she paid him, and when, but not how much. Cashing out is still public: whoever cashes out all of their pay shows it. The studio is an example, and both wallets are ours. We know of no outside user yet.

**Why a round?** Paying needs none. Going into Venus does, if you want to hide the amount: Venus is public, so whoever goes in or out alone shows theirs. In a round, outsiders see only the net; what you make private before and cash out after stays public. You could also supply alone, wrap the Venus token and pay with it sealed; what you supply and withdraw is then public (tested on the mock chain only, [compared](docs/PRIVACY.md#can-you-do-without-a-round)).

**What a round does not do:** protect you from someone who fills the other seats or knows those amounts. Two seats of three give away the third, for about 0.0003 test BNB ([how we got that](docs/PRIVACY.md#what-it-costs-to-single-out-one-member)).

## How it works

```mermaid
flowchart LR
  joins["Joins, each amount encrypted"] --> pool["FloatPool: one round, three members or more"]
  exits["Exits, each amount encrypted"] --> pool
  pool -->|"only the net is decrypted"| zama["Zama key network"]
  zama -->|"signed net, checked on chain"| pool
  pool -->|"one supply or one redeem"| venus["Venus vU market"]
  pool -->|"encrypted pool shares or private dollars"| members["Members, who can pay each other in shares"]
```

1. You make test dollars private, then join a round with a sealed amount. Leaving works the same way.
2. Anyone can close a round that has three members. The pool subtracts exits from joins under encryption and asks Zama's network to decrypt only the difference.
3. Anyone can then settle it: the pool sends that difference to Venus, or takes it out, and pays every member at the rate fixed at close.
4. You pay someone by sending them pool shares, sealed. That needs no round.
5. If a round is not settled within an hour of closing, anyone can call `rescue`, which gives every member their exact amount back ([a run where we held the decryption back](evidence/runs/rescue-01.json)).

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## What is sealed and what is public

| What | On the chain | Who can read it |
|---|---|---|
| What a member holds: pool balance and private dollars | sealed | That member. The pool balance also whoever they [let read](docs/PRIVACY.md#a-second-reader) |
| The amount of a payment | sealed | Its two sides, and whoever either of them lets read |
| What a member puts into or takes out of a round | sealed | That member, and for an exit whoever they let read |
| A round's total in and total out | sealed | The pool computes on them and never publishes them. With only joins, or only exits, the net is that total |
| A round's net | public once the round is closed | Everyone |
| Addresses, who is in which round, who paid whom and when, the pool total | public | Everyone |
| What you make private, cash out, or take out alone | public | Everyone |
| Anything a guest wallet of the site holds or pays | sealed, but its key is published | Everyone |

"Sealed" is about reading, not about arithmetic: from public figures and what they know, people can [work some amounts out](docs/PRIVACY.md#what-can-be-worked-out).

**What our own wallets can work out.** We hold the keys of the keeper, of two house wallets, of the guest wallets and of every named test wallet, so we can open whatever those hold, send or receive. Where every other seat of a round is ours, as when both house wallets sit beside one visitor, we can work out that visitor's amount from the net.

<a id="what-is-new"></a>

## What other projects do, and what Float does

Netting under encryption is not our invention, and neither is a confidential vault share. Hiding Venus deposits in batches is not ours either. In [Antiphase](https://github.com/yuzuru99/antiphase), which nets buy and sell orders, anyone can also call off a batch that is stuck for an hour. What Float does: it nets joins against exits, so only the difference reaches a Venus market that is not ours, and it has a page for paying people from that position.

| As of 29 December 2026 | What it does |
|---|---|
| [Zama App](https://www.zama.org/post/the-zama-app-shield-send-earn-and-swap-confidential-tokens-all-in-one-place) and [its vaults](https://www.zama.org/post/private-deposits-into-public-defi-zamas-first-confidential-vault-design) | Shield, send, swap and earn. The vault docs cover Ethereum [mainnet](https://docs.zama.org/protocol/confidential-vault/use-the-app/app.md) and [Sepolia](https://docs.zama.org/protocol/confidential-vault/build/getting-started.md). Each batch goes [one way](https://docs.zama.org/protocol/confidential-vault/understand/architecture.md) and its total is public. Netting is on the authors' list of next steps |
| [OpenZeppelin's batcher](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/master/contracts/finance/BatcherConfidential.sol) | One-way batches between two tokens; the total is public |
| [GhostLend](https://github.com/Himess/ghostlend/blob/main/contracts/market2/GhostGate.sol) (Ethereum Sepolia) | Already nets both directions and opens only the net and its direction, into a mock vault of its own. If the rate has moved meanwhile, the batch is cancelled and its members can take their amounts back |
| [Lattice](https://github.com/kaizen-builds/lattice) (BSC testnet) | Hides the amounts of deposits to and withdrawals from the Venus market that Float uses, in batches. Each direction goes separately, and each batch's total is public. Its contracts let a member send the vault share with a sealed amount (read in the code, not tried); we found no page for that in its app |
| Float | Nets into a Venus market that is not ours, whose rate moves between closing and settling: the rate is fixed at close with a small margin. Anyone can rescue a stuck round after an hour. The pool share is what people pay with |

## For judges

**Testnet, test dollars, unaudited, and no outside user that we know of.** The questions are the tracks' own words.

| Question | Answer | Check it |
|---|---|---|
| **Status** | BSC testnet only. On 28 December 2026 every member of rounds 1 to 47 was a test wallet of ours. The guest wallets' keys are public, so the chain cannot show who used one | [LIMITS.md](docs/LIMITS.md#not-there-yet) |
| **Zama** | | |
| "Use case: Does confidentiality unlock something that wasn't possible before?" | It lets people pay from a position in a public lending market without showing the amount or withdrawing first. Lattice's contracts allow that too; we found no page for it in its app. In a round, outsiders see only the net of joins and exits | [What other projects do](#what-other-projects-do-and-what-float-does) |
| "Would the application break if the data were public?" | Yes: anyone could read each amount, as in this payment of 80 U that we made in public for comparison | [the transaction](https://testnet.bscscan.com/tx/0xd7e94340e53e6fa4c4bb94b192b9838a732967ad3a5de3f9aba8f4e89f9baf8e) |
| "Confidentiality design: What stays encrypted, and who can decrypt it?" | Balances, joins, exits and payments. Members open their own, payment sides that payment, and a reader you let in opens every sealed amount of your pool balance, and it cannot be narrowed. The pool never publishes a round's two totals; everyone can read its net. Addresses and times are public. To check a payment, press "Who can open this?" on its page: it asks Zama's access list, on the chain, about both sides and any address you type. A contract on the list can compute with the amount but has no key to open it. The list does not say what can be worked out from public figures | [A recorded payment's page](https://leonardoryuta.github.io/float-pool/#/?tx=0x8eb8f0a4c40e3553d3b37db0f138d0b88e1ebbce32fd06e6d694100e4f0c58cf), [PRIVACY.md](docs/PRIVACY.md#who-can-read-what) |
| "Functionality: Does it work end-to-end on BNB Smart Chain testnet?" | Yes, in recorded runs. In this one a guest wallet joined, paid, left and cashed out on the live site, before its pages were redesigned. The visitor was our browser test, and our keeper was running | [guest-02.json](evidence/runs/guest-02.json) |
| "UX: Does it make working with encrypted state feel simple?" | A new member's first visit is one approval, four transactions and one signature when the keeper finishes the round. The waits, measured in the browser: about 16 s to encrypt an amount, about 15 s to open a balance (medians) | [NUMBERS.md](docs/NUMBERS.md), "Confirmations" and "Waiting times" |
| "Mainnet readiness: Is the code clean, well-tested, and documented?" | Not ready for real money: unaudited. The pool has no owner, no pause and no upgrade path. Failure cases are listed with the tests and simulations behind them; the contract tests run in CI on every push to `main` | [SAFETY.md](docs/SAFETY.md#if-something-fails) |
| **Nym** | | |
| "network-flow coverage" (30%) | With the private network on (off by default; [open with it on](https://leonardoryuta.github.io/float-pool/?route=nym#/app)), every request of this app to a BSC node or Zama's relayer goes through the mixnet or fails. What stays direct is listed with its reason. If you type that address over a page that is already open, requests of the old page can still end directly for under a second ([figures](docs/NYM.md#if-you-type-the-address-over-an-open-page)). MetaMask is not covered and cannot be connected in this mode | [NYM.md, section 1](docs/NYM.md#1-every-outbound-flow) |
| "routing report" (25%) | Flows, the exit address an echo service sees (it differs from ours, which we leave out), eight ways around the mixnet tried and stopped (others, open to code put into the page, are in [NYM.md, section 5](docs/NYM.md#5-ways-around-it-tried-in-the-page)), and times with and without it. Taken on the live site on 28 December 2026, before the redesign, for opening the app and a balance only | [the report](evidence/nym/routing-report-20261228-live.md) |
| "end-to-end functionality on BNB Chain" (25%) | Three joins, two take-backs and three payments went through the mixnet, each with its transaction, from guest wallets of ours on earlier builds. No round has been closed or settled that way yet | [NYM.md, section 7](docs/NYM.md#7-real-transactions-through-the-mixnet) |
| "use of the BNB stack" (20%) | BSC testnet (chain 97), BNB Chain's own public nodes, a Venus market and its BEP-20 test dollar | [OPERATIONS.md](docs/OPERATIONS.md#contracts) |

### Try it in two minutes

1. **Watch:** [the replay](https://leonardoryuta.github.io/float-pool/#/replay) compares our recorded transactions on the chain with this repository's files. No wallet needed.
2. **Pay someone:** open [the app](https://leonardoryuta.github.io/float-pool/#/app) and press "Use a guest wallet", a test wallet of ours. If it has a pool balance, the page Pay opens, with another guest wallet and 10 U filled in; if it has none, "Add to the pool" opens, and you go on at step 3 there. Press "Pay", then "Who can open this?": it opens the payment as an outsider sees it, without the menu. Our script ran this once on the live site, on 29 December 2026, on the pages before the redesign, between two guest wallets of ours: Guest 1 sent 10 U ([transaction](https://testnet.bscscan.com/tx/0xc9e4a8c8a1c777b6eaaea805aaecd3b9c073501e2d9d7508f39bcac6407bbf26)) and Guest 2 opened it ([record](evidence/guest-pay/guest-pay-20261229.json)).
3. **Join, and try to finish the round.** Press "Close" to go back to your page, choose Round in the menu and press "Put money in" (the page `#/add`). If the page offers "Get test dollars", press that first. Enter 100, press "Add" and choose Round in the menu again. A round can close with three members, our house wallets included. "Close the round" sends the close from your wallet, and the page then asks for the settlement and the payouts too. Whether it settles depends on Zama's network, on Venus and on the wallet's test BNB; a guest wallet may hold too little. By our [recorded gas](evidence/runs/guest-01.json), paying takes 0.65 million, joining 1.16, closing 0.54, settling 1.25 and each of three payouts 0.48: about 0.0005 test BNB at 0.1 gwei (a sum from receipts, not a run). If unsettled, see step 5 of [How it works](#how-it-works).
4. **Look at it as you, and as an outsider.** Choose Pay in the menu and press "Show my balance". Cash out is in the menu too. Last, "How this works", at the foot of the page, has the link "What an outsider sees". That page has no menu: press "Float" to come back to yours.

**Our keeper is not always on.** It closes and settles rounds and seats the two house wallets. We switched it off on 27 December 2026; it is planned to run from 13 January 2027 through judging, to about 22 January, and otherwise only in test sessions. While it is off, nobody of ours seats the house in a new round. [Its Actions page](https://github.com/LeonardoRyuta/float-pool/actions/workflows/keeper.yml) shows whether it runs now, and [docs/OPERATIONS.md](docs/OPERATIONS.md#what-is-running-and-when-it-stops) what it does.

**The guest wallets are public on purpose.** Their three keys are in [`guest-wallets.json`](web/public/guest-wallets.json). They hold test funds only; anyone can empty them and read what they hold. Never send them real funds. You can connect your own wallet with a little test BNB.

## The pages

Every address is a hash route: `/pay` is `https://leonardoryuta.github.io/float-pool/#/pay`.

| Address | Page |
|---|---|
| `/` | Home: a recorded payment as an outsider reads it |
| `/app` | The way in. Without a wallet: choose one. With one it goes on to Pay, or to "Add to the pool" when the pool balance is empty |
| `/pay`, `/pay?to=0x…` | Pay somebody. An address in the link only fills the field; nothing is sent for it |
| `/received` | The last payment you received |
| `/tx/0x…`, `/tx/0x…?who=1` | A transaction as an outsider sees it; for a payment also "Who can open this?", with `who=1` already open |
| `/round`, `/round/47`, `/round/47/details` | A round, one by its number, and its receipts and sealed totals |
| `/add`, `/take-out`, `/cash-out` | Put money in; leave the pool, in a round or alone in public; make private dollars public |
| `/wallet` | Address, balances, position and interest, your payments, disconnect |
| `/network`, `/network/details` | Private network: on or off, and how many answers came through it; what it hides, what it does not, where the requests went |
| `/outside` | What an outsider sees of the whole pool |
| `/how`, `/limits` | How this works, and every limit |
| `/replay`, `/replay/netted-07` | Recorded runs, compared with the chain |
| `/reader` | Let somebody read your pool balance |
| `/selftest` | Technical check: reads the Venus market and encrypts the number 42 in the browser. No transaction |

Addresses from before the redesign still work: `#/?tx=0x…` and `#/app?tx=0x…` lead to `/tx/0x…`, and with `&who=1` the answers are open. `?route=nym` before the `#` starts with the private network on.

## How it uses Zama

| What | Where |
|---|---|
| Encrypted balances (ERC-7984) for a dollar and for Venus's deposit token | [`FloatWrapper.sol`](contracts/src/FloatWrapper.sol) |
| Encrypted join and exit totals; `FHE.sub` and `FHE.select` give the net and its direction | [`FloatPool.sol`](contracts/src/FloatPool.sol), `_net` |
| Only the net is made publicly decryptable; its signatures are verified with `FHE.checkSignatures` | `FloatPool.sol`, `close` and `settle` |
| Encrypting in the browser, and opening your own balance with a free signature | [`packages/core/src/zama.ts`](packages/core/src/zama.ts) |
| The live check that the two totals stay sealed | [`packages/core/src/acl.ts`](packages/core/src/acl.ts) |

**What we found in the Zama BNB stack,** each with a command that reproduces it ([docs/FINDINGS.md](docs/FINDINGS.md)):

1. With a computer clock a few seconds fast, opening your own balance fails in `@zama-fhe/sdk` 3.10.0 as a `NoCiphertextError`, although the ciphertext is there.
2. The same FHE operation on the same operands in the same block gives the same handle, so an encrypted total can be readable by its first contributor. Ours was, until we swapped two operands.
3. `BatcherConfidential.sol` in `@openzeppelin/confidential-contracts` 0.6.0-rc.0, made for `@fhevm/solidity` 0.11.1, does not compile against 0.14.9, the version that lists BSC testnet.

## Private network (Nym mixnet)

**The same join, take-back and payment: with the private network off, the browser's network log has 2,428 entries for the BSC node, Zama's relayer and file host, and an Ethereum Sepolia node. With it on, 0 for those four, in each of two runs** ([how it was counted](docs/NYM.md)).

Zama's encryption seals the amounts. It does not stop a BSC node or Zama's relayer from seeing a member's IP address next to the wallet address. The page Private network (`#/network`) turns on a mode in which every request of this app to them goes through the Nym mixnet, with Nym's own browser package, or not at all. This site, Nym's directory and one Nym gateway are still reached directly, and Zama's two public key files come from this site's own copy.

**Start with it on, or use its button.** Open the site at [`?route=nym`](https://leonardoryuta.github.io/float-pool/?route=nym#/app) from the start, in a new tab, or press "Turn it on and reload". If you type `?route=nym` over a page that is already open, up to 56 requests of that old page still ended directly in our tests, for under a second, and some of them carried the address of the wallet in use ([figures](docs/NYM.md#if-you-type-the-address-over-an-open-page)).

It protects network-level metadata only and is slower: before the redesign the whole app page took 83 to 123 seconds in [five loads](evidence/nym/app-loads-20261228.json), its figures about 3 directly, and a join took 257, 145 and 85 seconds in three runs, 39 directly in one ([all times](docs/NYM.md#7-real-transactions-through-the-mixnet)).

## Limits

- **Testnet only.** The dollars are test dollars and worth nothing. Float is not deployed on BNB Chain's mainnet.
- **Unaudited.** Nobody outside the team has audited the contracts.
- **Guest wallets are public.** Their keys are published: anyone can read what they hold, and empty them.
- **Amounts are hidden from outsiders, not from everyone and not from arithmetic.** The net of each round is public, and two seats of three can work out the third. Where our two house wallets hold them, that is us.
- **Leaving alone is public.** You can leave without the other members or us, but then your amount is public, and leaving still needs Zama's network and Venus. If Zama's network stops, the money waits until it returns.
- **A loss on Venus is a loss for every member.**
- **A second reader sees a lot.** An accountant's wallet can be [let in](docs/PRIVACY.md#a-second-reader): all pool amounts, not one figure.

More:

- [docs/LIMITS.md](docs/LIMITS.md): every limit.
- [docs/PRIVACY.md](docs/PRIVACY.md): who can read what, and what can be worked out.
- [docs/SAFETY.md](docs/SAFETY.md): what can fail, what happens then, and what we rely on.
- [docs/STATES.md](docs/STATES.md): what the app says about a round in every state.
- [docs/NUMBERS.md](docs/NUMBERS.md) and [evidence/timings.md](evidence/timings.md): settings, gas, costs and measured times, failed runs included.

## Run the site yourself

From a clone of this repository, against BSC testnet, with no key (Node 22.12 or newer, pnpm 10):

```bash
git clone https://github.com/LeonardoRyuta/float-pool.git && cd float-pool
pnpm install --frozen-lockfile
pnpm build && pnpm preview
```

It opens on http://localhost:4173/. We followed these lines from a new clone on 31 December 2026, on Windows with Node 22.17 and pnpm 10.21: the install took 3 min 52 s with the packages already in pnpm's local store, the build 37 s, and the site read BSC testnet. With an empty store, another install that day took 14 min 57 s. The build prints warnings about "use client"; they do not stop it.

Contract addresses, tests, a local chain: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## How it was made

All code was written since 25 December 2026, inside the event window. The first spike and simulation came before this repository and were imported into it. AI agents wrote the code, tests and text and committed them, under the direction of a human, who chose the idea, and with that human's GitHub identity. Agents also decided on wording and on merges. [AI_USAGE.md](AI_USAGE.md) lists each import and the work by package.

[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists third-party licenses; [the copy on the site](https://leonardoryuta.github.io/float-pool/THIRD_PARTY_NOTICES.md) adds their full texts. Float is MIT licensed, see [LICENSE](LICENSE).
