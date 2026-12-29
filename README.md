# Float

**Pay from money still earning on Venus. BscScan can't read the payment amount.**

![Two payments side by side. In public: 80.00 U, which anyone can read. In Float: Ana paid Ben, amount sealed.](web/public/cover.png)

Inside the pool, what each person holds or pays is sealed. Addresses, each round's net and cash-outs are public. BSC testnet, test dollars, unaudited.

- **Try it:** https://leonardoryuta.github.io/float-pool/ lends you a test wallet ([two-minute path](#try-it-in-two-minutes)).
- **Check a payment:** open [Ana's payment to Ben](https://leonardoryuta.github.io/float-pool/#/?tx=0x6d86922fdf85513963c7685c18b5df9c950e01050c9206b0602abb95bca1ab3e), press "Who can open this?" and type your own address. It asks Zama's access list on the chain.

**300 in, 80 out, Venus saw 220.** In one recorded round, three members put in 300 U and one took out 80 U, each amount encrypted with the Zama Protocol. The Venus market got one deposit of 220 U: [the transaction](https://testnet.bscscan.com/tx/0xb0f85c9e6091cb916aafaada2e238a17c986626a248c3a2f0674becf76f86ee0), [the whole run](evidence/runs/netted-07.json). All four wallets are ours and we chose the amounts, so that anyone can check the sum.

## The problem

> "I get paid in crypto. My colleagues don't know how much I earn. If any of them discovered the address I'm paid into, they'd know my salary by looking up my address."
> [nevi-me on Hacker News, 12 September 2022](https://news.ycombinator.com/item?id=32816517)

Float is built for paying a colleague from dollars that sit on Venus. The explorer still shows which address paid which, but not how much. Cashing out is public: whoever cashes out all of their pay shows it. We know of no outside user yet.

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
| "Confidentiality design: What stays encrypted, and who can decrypt it?" | Balances, joins, exits and payments. Members open their own, payment sides that payment, and a reader you let in opens every sealed amount of your pool balance, and it cannot be narrowed. The pool never publishes a round's two totals; everyone can read its net. Addresses and times are public. To check a payment, press "Who can open this?" on its card: it asks Zama's access list, on the chain, about both sides and any address you type. A contract on the list can compute with the amount but has no key to open it. The list does not say what can be worked out from public figures | [A recorded payment's card](https://leonardoryuta.github.io/float-pool/#/?tx=0x8eb8f0a4c40e3553d3b37db0f138d0b88e1ebbce32fd06e6d694100e4f0c58cf), [PRIVACY.md](docs/PRIVACY.md#who-can-read-what) |
| "Functionality: Does it work end-to-end on BNB Smart Chain testnet?" | Yes, in recorded runs. In this one a guest wallet joined, paid, left and cashed out on the live site. The visitor was our browser test, and our keeper was running | [guest-02.json](evidence/runs/guest-02.json) |
| "UX: Does it make working with encrypted state feel simple?" | A new member's first visit is one approval, four transactions and one signature when the keeper finishes the round. The waits, measured in the browser: about 16 s to encrypt an amount, about 15 s to open a balance (medians) | [NUMBERS.md](docs/NUMBERS.md), "Confirmations" and "Waiting times" |
| "Mainnet readiness: Is the code clean, well-tested, and documented?" | Not ready for real money: unaudited. The pool has no owner, no pause and no upgrade path. Failure cases are listed with the tests and simulations behind them; the contract tests run in CI on every push to `main` | [SAFETY.md](docs/SAFETY.md#if-something-fails) |
| **Nym** | | |
| "network-flow coverage" (30%) | With the private network on (off by default; [open with it on](https://leonardoryuta.github.io/float-pool/?route=nym#/app)), every request of this app to a BSC node or Zama's relayer goes through the mixnet or fails. What stays direct is listed with its reason. MetaMask is not covered and cannot be connected in this mode | [NYM.md, section 1](docs/NYM.md#1-every-outbound-flow) |
| "routing report" (25%) | Flows, the exit address an echo service sees (it differs from ours, which we leave out), eight ways around the mixnet tried and stopped (others, open to code put into the page, are in [NYM.md, section 5](docs/NYM.md#5-ways-around-it-tried-in-the-page)), and times with and without it. Taken on the live site, for opening the app and a balance only | [the report](evidence/nym/routing-report-20261228-live.md) |
| "end-to-end functionality on BNB Chain" (25%) | Three joins, two take-backs and three payments went through the mixnet, each with its transaction, from guest wallets of ours on earlier builds. No round has been closed or settled that way yet | [NYM.md, section 7](docs/NYM.md#7-real-transactions-through-the-mixnet) |
| "use of the BNB stack" (20%) | BSC testnet (chain 97), BNB Chain's own public nodes, a Venus market and its BEP-20 test dollar | [OPERATIONS.md](docs/OPERATIONS.md#contracts) |

### Try it in two minutes

1. **Watch:** [the replay](https://leonardoryuta.github.io/float-pool/#/replay) compares our recorded transactions on the chain with this repository's files.
2. **Pay someone:** open [the app](https://leonardoryuta.github.io/float-pool/#/app) and press "Use a guest wallet", a test wallet of ours. If it has a pool balance, the page opens on "Pay someone" with another guest wallet and 10 U filled in. Press "Pay", then "Who can open this?". Our script ran this once on the live site, on 29 December 2026, between two guest wallets of ours: Guest 1 sent 10 U ([transaction](https://testnet.bscscan.com/tx/0xc9e4a8c8a1c777b6eaaea805aaecd3b9c073501e2d9d7508f39bcac6407bbf26)) and Guest 2 opened it ([record](evidence/guest-pay/guest-pay-20261229.json)).
3. **Join, and try to finish the round.** Under "Add to the pool", join with 100. A round can close with three members, our house wallets included. "Finish this round" sends the steps from your wallet. Whether it settles depends on Zama's network, on Venus and on the wallet's test BNB; a guest wallet may hold too little. By our [recorded gas](evidence/runs/guest-01.json), paying takes 0.65 million, joining 1.16, closing 0.54, settling 1.25 and each of three payouts 0.48: about 0.0005 test BNB at 0.1 gwei (a sum from receipts, not a run). If unsettled, see step 5 of [How it works](#how-it-works).
4. Open your balance or cash out. "What an outsider sees" is beside it.

**Our keeper is not always on.** It closes and settles rounds and seats the two house wallets. We switched it off on 27 December 2026; it is planned to run from 13 January 2027 through judging, to about 22 January, and otherwise only in test sessions. While it is off, nobody of ours seats the house in a new round. [Its Actions page](https://github.com/LeonardoRyuta/float-pool/actions/workflows/keeper.yml) shows whether it runs now, and [docs/OPERATIONS.md](docs/OPERATIONS.md#what-is-running-and-when-it-stops) what it does.

**The guest wallets are public on purpose.** Their three keys are in [`guest-wallets.json`](web/public/guest-wallets.json). They hold test funds only; anyone can empty them and read what they hold. Never send them real funds. You can connect your own wallet with a little test BNB.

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

Zama's encryption seals the amounts. It does not stop a BSC node or Zama's relayer from seeing a member's IP address next to the wallet address. The switch "Private network" in the wallet chooser sends every request of this app to them through the Nym mixnet, with Nym's own browser package, or not at all. Zama's two public key files then come from this site's own copy, directly.

It protects network-level metadata only and is slower: the whole app page took 83 to 123 seconds in [five loads](evidence/nym/app-loads-20261228.json), its figures about 3 directly, and a join took 257, 145 and 85 seconds in three runs, 39 directly in one ([all times](docs/NYM.md#7-real-transactions-through-the-mixnet)).

## Limits

Amounts are hidden from outsiders, not from everyone and not from arithmetic: the net of each round is public, and two seats of three can work out the third. You can leave without the other members or us, but alone your amount is public, and leaving still needs Zama's network and Venus. An accountant's wallet can be [let in](docs/PRIVACY.md#a-second-reader): all pool amounts, not one figure.

- [docs/LIMITS.md](docs/LIMITS.md): every limit.
- [docs/PRIVACY.md](docs/PRIVACY.md): who can read what, and what can be worked out.
- [docs/SAFETY.md](docs/SAFETY.md): what can fail, what happens then, and what we rely on.
- [docs/STATES.md](docs/STATES.md): what the page says about a round in every state.
- [docs/NUMBERS.md](docs/NUMBERS.md) and [evidence/timings.md](evidence/timings.md): settings, gas, costs and measured times, failed runs included.

## Run the site yourself

From a clone of this repository, against BSC testnet, with no key (Node 22.12 or newer, pnpm 10). It opens on http://localhost:4173/:

```bash
pnpm install --frozen-lockfile
pnpm build && pnpm preview
```

Contract addresses, tests, a local chain: [docs/OPERATIONS.md](docs/OPERATIONS.md).

## How it was made

All code was written since 25 December 2026, inside the event window. The first spike and simulation came before this repository and were imported into it. AI agents wrote the code, tests and text under the direction of a human, who chose the idea and approves what is published. [AI_USAGE.md](AI_USAGE.md) lists each import and the work by package.

[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists third-party licenses; [the copy on the site](https://leonardoryuta.github.io/float-pool/THIRD_PARTY_NOTICES.md) adds their full texts. Float is MIT licensed, see [LICENSE](LICENSE).
