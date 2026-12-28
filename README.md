# Float

**Pay from money still earning on Venus. BscScan can't read the payment amount.**

![Two payments side by side. In public: 80.00 U, which anyone can read. In Float: Ana paid Ben, amount sealed.](web/public/cover.png)

Inside the pool, what each person holds or pays is sealed. Addresses, each round's net and cash-outs are public. BSC testnet, test dollars, unaudited.

**Live on BSC testnet: https://leonardoryuta.github.io/float-pool/** (no wallet and no test BNB needed; [try it in two minutes](#try-it-in-two-minutes))

Float pools dollars into Venus, so members earn its interest and can pay each other, with each member's amount encrypted on chain using the Zama Protocol. In a round, joins and exits cancel out under encryption: in a recorded round of four members on BSC testnet, three put 300 U in and one took 80 U out, all sealed, and the Venus market got one deposit of 220 U ([the transaction](https://testnet.bscscan.com/tx/0xb0f85c9e6091cb916aafaada2e238a17c986626a248c3a2f0674becf76f86ee0), [the whole run](evidence/runs/netted-07.json)). All four wallets in that round are ours and we chose the amounts, so that anyone can check the sum.

**Status: deployed on BSC testnet (chain 97), with test dollars, not real money.** Unaudited. The source is verified on Sourcify:

| Contract | Address | Source |
|---|---|---|
| FloatPool | [`0x11bc7cac6fa5440e9791aadb717497e89af7c1e0`](https://testnet.bscscan.com/address/0x11bc7cac6fa5440e9791aadb717497e89af7c1e0) | [exact match](https://repo.sourcify.dev/97/0x11bc7cac6fa5440e9791aadb717497e89af7c1e0) |
| Private dollars (cU) | [`0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5`](https://testnet.bscscan.com/address/0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5) | [exact match](https://repo.sourcify.dev/97/0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5) |
| Pool shares (cvU) | [`0xe8c123a9261dcfad751a9fc935a9c167f8289ccf`](https://testnet.bscscan.com/address/0xe8c123a9261dcfad751a9fc935a9c167f8289ccf) | [exact match](https://repo.sourcify.dev/97/0xe8c123a9261dcfad751a9fc935a9c167f8289ccf) |

**Recorded runs.** Every one is a list of real transactions in [`evidence/runs/`](evidence/runs); `pnpm verify:run evidence/runs/netted-07.json --observer` checks one against the chain and prints what an outsider can work out from it. That one was played through the page by our browser test. [`netted-01.json`](evidence/runs/netted-01.json) is the same sum with three members, and shows a limit: there a member who paid the leaver can work out what the other joiner put in ([docs/PRIVACY.md](docs/PRIVACY.md)). All wallets in them are ours.

### Try it in two minutes

1. **Watch, 30 seconds:** [the replay](https://leonardoryuta.github.io/float-pool/#/replay) fetches the transactions of our recorded runs from the chain and compares them with the files in this repository.
2. **Do it, a minute and a half to your own balance:** open [the app](https://leonardoryuta.github.io/float-pool/#/app) and press "Use a guest wallet". It is a test wallet of ours that already holds test BNB, private dollars and a balance in the pool. Join with 100, or pay another guest wallet at once.
3. Finish the round. It closes with three members. If two house wallets of ours sit in the open round you are the third, and "Finish this round" is there as soon as you have joined; do not wait for us. **Our keeper runs only in the judging window, planned from 13 January 2027 to about 22 January, and during the team's own test sessions** ([why it matters](#what-is-running-and-when-it-stops)): while it runs it finishes rounds too and seats the house again after each. Outside that time the house stays only in the round it already sits in, so once that is finished a new one needs two more people. The page then says so and points to the replay. Paying another guest wallet needs no round.
   In our two recorded visits, with the keeper running, the round settled 25 and 35 seconds after the join ([`guest-01.json`](evidence/runs/guest-01.json), [`guest-02.json`](evidence/runs/guest-02.json)).
4. Open your balance, pay someone, or cash out. "What an outsider sees" is beside it all the time.

You can also connect your own wallet with a little test BNB (our test visitor used about 0.0007 for a first join, a payment and a leave).

**The guest wallets are public on purpose.** Their three keys are in [`guest-wallets.json`](web/public/guest-wallets.json) on the site and in this repository. They hold test funds only, anyone can empty them, and anyone can read what they hold. Never send real funds to them.

### What is running, and when it stops

**The site stays up. The keeper runs only at times:** it is on in the judging window, planned from 13 January 2027 to about 22 January, and during the team's own test sessions. At other times visitors see the recorded rounds, can pay from a guest wallet, and can finish a round themselves if enough members sit in it. The site needs no change when the keeper goes on or off: it reads who is seated from the chain. Whether it runs now is on [its Actions page](https://github.com/LeonardoRyuta/float-pool/actions/workflows/keeper.yml).

| On | What it is | Turn it off |
|---|---|---|
| The site | GitHub Pages, deployed by [`pages.yml`](.github/workflows/pages.yml) on every push to `main` that changes it | `gh api -X DELETE repos/LeonardoRyuta/float-pool/pages` |
| The keeper | [`keeper.yml`](.github/workflows/keeper.yml): a GitHub Actions job, switched on only for the times above. While on, it looks at the pool every 15 seconds for 5 h 50 min, and when it ends it starts the next one. It signs with three test wallets, kept as Actions secrets. The deployer's key is not among them | `gh variable set KEEPER_APPROVED --body false`; the running job ends within 5 h 50 min and nothing follows. At once: `gh workflow disable keeper.yml && gh run list -w keeper.yml --json databaseId,status -q '.[] \| select(.status!="completed").databaseId' \| xargs -n1 gh run cancel` |
| The guest wallets | Three published test wallets. The keeper refills them while it runs, up to a daily limit; nobody does otherwise | `git rm web/public/guest-wallets.json && git commit -m "Guest wallets off" && git push` |

- **How the keeper keeps going while it is on.** A job runs for 5 h 50 min, below GitHub's limit of six hours. Then a second small job in the same workflow starts the next run (five tries, a minute apart), with the token that GitHub gives every job and the one right it needs for that (`actions: write`). It holds no keys and checks out no code. This has been seen once: [run 52106283892](https://github.com/LeonardoRyuta/float-pool/actions/runs/52106283892) was started by `github-actions[bot]` on 27 December 2026 at 12:09 UTC, and we cancelled it a few minutes later, when we switched the keeper off. The hourly schedule is a backstop, but do not count on it: of the hourly starts we have seen one, at 11:17 UTC that day. Only one run works at a time; a start in between waits its turn. A run that fails or hits the time limit is meant to start the next one too, 20 minutes later, with a warning on its page. A run that somebody cancels starts none.
- **Nobody else can start it.** Nothing in it runs on a pull request, and a fork has neither the variable `KEEPER_APPROVED` nor the keys, so there both jobs are skipped.
- **It can have gaps while it is on,** for example when GitHub itself has an outage. `pnpm health` says whether it is switched on (that needs `gh`, signed in to this repository), whether one runs now, for how long already, whether a successor is queued and how the last one ended, and exits 1 when none runs or waits. It reads GitHub's public API, sends and starts nothing, and also opens a balance of ours, so it wants our key files; without them, `gh run list -w keeper.yml` shows the runs. To switch it on: `gh variable set KEEPER_APPROVED --body true && gh workflow run keeper.yml`. While it is off, the two house wallets keep the seats they have, so one visitor can still finish that round; after it nobody seats them until the keeper is back, and the page says so.
- **When test BNB runs out.** A whole guest visit (join, payment, leave, cash-out: two rounds) cost our wallets about 0.0017 test BNB, the guest's refill included. The keeper pays from its own balance and passes on at most `KEEPER_TOPUP_DAILY_CAP` (a repository variable) a day to the house and guest wallets. The guests, whose keys are public, are sent at most half of that. The house also pays the gas of up to 24 payments a day into their pool balances, about 0.0016 test BNB. At a cap of 0.02 that is about 16% of the house's half, so emptying the guest wallets does not use up what the house needs; at 0.005 it is about 63% of it. Nothing refills the keeper by itself. When it cannot pay for one more round its job stops with an error. When only a house wallet is empty, the keeper goes on closing, settling and paying out rounds, but the house takes no seats. The site reads those balances from the chain, says who is out, and points to the replay, which needs none. Anyone in a round of three can still finish it, and what you added can be taken back.
- **To refill it,** on the machine with the keys: `pnpm fund keeper --amount 0.01` fills it up to 0.01 (the amount is the level, not what is added). The next run picks it up; if a failed one is still holding it back, cancel that and use `gh workflow run keeper.yml`.
- **If Venus refuses a round's net** (its market is full, say), the keeper tries again on every pass and rescues the round an hour after it closed; everyone gets back what they brought. Newer rounds go on meanwhile, and the page keeps the refused one in view for its members.
- **Between two jobs** nobody of ours closes rounds for about a minute or two (40 seconds when measured once, with the next job already waiting); until then "Finish this round" is the way on.

### Run the site yourself

The same site runs from this repository against BSC testnet, with no key and no setup (Node 22.12 or newer, pnpm 10):

```bash
pnpm install --frozen-lockfile
pnpm build && pnpm preview    # leave VITE_FLOAT_CHAIN unset; opens on http://localhost:4173/
```

Measured in this build on BSC testnet, 2026-12-26 and 27: a closed round settles in 19 s (median of 10, worst 23 s), encrypting an amount takes about 16 s, opening your own balance about 15 s. All runs, failures included: [`evidence/timings.md`](evidence/timings.md).

## The problem

> "I get paid in crypto. My colleagues don't know how much I earn. If any of them discovered the address I'm paid into, they'd know my salary by looking up my address."
> [nevi-me on Hacker News, 12 September 2022](https://news.ycombinator.com/item?id=32816517)

Float is for people who are paid, or pay colleagues, from dollars that sit on Venus. Paid from Venus in public, every amount can be read by anyone who has the address. In Float the block explorer shows who paid whom, but no amount for what each person holds or pays inside the pool.

### Why not send a confidential token and leave the savings on Venus?

You can, and the payment is then sealed. But the money you pay with has to leave Venus first, and that withdrawal is public, its amount and its time. The savings themselves stay readable too. In Float the thing you pay with is the pool share itself, so the money stays in Venus while it changes hands, and nobody withdraws anything for a payment.

### Why does a payment pool need rounds?

Paying does not. You send someone pool shares, sealed, at any time, with nobody else involved. Rounds are for the other step, moving money into Venus or out of it. Venus is public, so whoever goes there alone shows their amount. In a round everyone's joins and exits are offset against each other while still encrypted, and only the difference goes to Venus.

You can skip the round, and the contracts let you: supply at Venus yourself, wrap the vU you get in our share contract, and pay with it, sealed. The site has no button for that. What each way costs:

| Way in | What is public | What it needs |
|---|---|---|
| Leave the money on Venus and pay from there | Every amount: what you hold, what you pay | Nobody else |
| Supply yourself, wrap the vU, then pay in shares | The amount you brought in, at your address. Payments are sealed | Nobody else |
| Join a round | That you joined, what you made private before (the site always makes 1,000), and the round's net | Two more members |

So the round buys one thing: the amount that goes into or out of Venus is hidden too. Taking money out to a public wallet shows that amount on every way. The second way is tested in [`members.test.ts`](test/unit/members.test.ts).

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
2. Anyone can close a round that has three members. The pool subtracts exits from joins under encryption and lets Zama's network decrypt only the difference.
3. The pool sends that difference to Venus, or takes it out, and pays every member at the rate fixed at close.
4. You pay someone by sending them pool shares, sealed. That needs no round.
5. If a round is not settled within one hour, anyone can rescue it, and every member gets their exact amount back.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## How it uses Zama

| What | Where |
|---|---|
| Encrypted balances (ERC-7984) for a dollar and for Venus's deposit token | [`FloatWrapper.sol`](contracts/src/FloatWrapper.sol) |
| Encrypted join and exit totals; `FHE.sub` and `FHE.select` give the net and its direction | [`FloatPool.sol`](contracts/src/FloatPool.sol), `_net` |
| Only the net is made publicly decryptable; its signatures are verified with `FHE.checkSignatures` | `FloatPool.sol`, `close` and `settle` |
| Encrypting in the browser, and opening your own balance with a free signature | [`packages/core/src/zama.ts`](packages/core/src/zama.ts) |
| The live check that the two totals stay sealed | [`packages/core/src/acl.ts`](packages/core/src/acl.ts) |

Who can read which value: [docs/PRIVACY.md](docs/PRIVACY.md).

### Private network (Nym mixnet)

FHE seals the amounts. It does not stop a BSC node or Zama's relayer from seeing a member's IP address next to the wallet address. The switch "Private network" in the wallet chooser (off by default) sends every request to them through the Nym mixnet, with Nym's own browser package, or not at all. A join, a payment with its proof upload, and opening a balance have been done that way on BSC testnet, with nothing sent directly to the chain or to Zama.

It covers the wallets that sign inside the page, not MetaMask, and it is slower: about 23 seconds to the first figures instead of 2, and a join took 257, 145 and 85 seconds in three runs, 39 directly in one. It protects network-level metadata only. Every flow, the measurements, the transactions, the limits and how to check it: [docs/NYM.md](docs/NYM.md).

### What is new

| | What it does |
|---|---|
| [Zama's confidential vault](https://www.zama.org/post/private-deposits-into-public-defi-zamas-first-confidential-vault-design) | One-way batches: the batch total is decrypted. Its authors list netting deposits against withdrawals under "Where this goes next" |
| [OpenZeppelin's batcher](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/master/contracts/finance/BatcherConfidential.sol) | One-way batches between two tokens: the batch total is decrypted |
| [GhostLend](https://github.com/Himess/ghostlend/blob/main/contracts/market2/GhostGate.sol) (Ethereum Sepolia) | Already nets encrypted deposits against withdrawals and opens only the net and its direction, into a mock vault of its own. If the vault's rate has moved in the meantime, the batch is cancelled and refunded. Also has a confidential vault share |
| Float | The same netting, but into a Venus market that is not ours and whose rate moves between closing and settling: the rate is fixed at close with a small margin. A round needs three members, and anyone can rescue a stuck one after an hour. The pool share itself is what people pay with, sealed |

So netting under encryption is not our invention, and neither is a confidential vault share. New, as far as we know, is doing it against a lending market of somebody else's on BNB Chain (Venus, on testnet), and paying people from that position.

Also new in this app: a private network switch that sends its chain reads, transactions and requests to Zama's relayer through the Nym mixnet, so that a node or the relayer does not get the member's IP address with the wallet address ([docs/NYM.md](docs/NYM.md)).

This is why Float is not a one-way batcher. In a batch that only goes in or only goes out, the published total is the sum of everyone's amounts, so a person who is alone in it is exposed. Here someone who leaves alone in a round where others join is covered by their joins: outsiders see only the difference.

### What we found in the Zama BNB stack

1. With a computer clock a few seconds fast, opening your own balance fails in `@zama-fhe/sdk` 3.10.0, as a `NoCiphertextError`, although the ciphertext is there.
2. The same FHE operation on the same operands gives the same handle, so an encrypted total can turn out to be readable by its first contributor. Ours was, until we swapped two operands.
3. `BatcherConfidential.sol` in `@openzeppelin/confidential-contracts` 0.6.0-rc.0 does not compile against `@fhevm/solidity` 0.14.9.

Each with a command that reproduces it: [docs/FINDINGS.md](docs/FINDINGS.md).

## Quick start: from a fresh clone to a member action

Needs Node 22.12 or newer, pnpm 10 and git. Commands are for bash (Git Bash on Windows). Run them from the repository root.

### 1. Install, compile, test

```bash
git clone https://github.com/LeonardoRyuta/float-pool.git && cd float-pool
pnpm install --frozen-lockfile
pnpm compile                  # contracts, and their ABIs into packages/core
pnpm sim                      # simulation on live BSC testnet state: needs the internet, sends nothing, takes 5 to 15 minutes
pnpm test                     # unit and safety tests on Zama's local mock stack
pnpm --filter @float/core test
```

### 2. Start the chain and the app (two terminals)

Terminal 1. Leave it running:

```bash
pnpm local                    # chain 31337 on port 8545, deploys Float, funds test accounts
```

Terminal 2, once terminal 1 has printed "Written packages/core/deployments/31337.json":

```bash
export VITE_FLOAT_CHAIN=local
pnpm build && pnpm preview    # http://localhost:4173/
```

### 3. Start the keeper and join as a member (third terminal)

A round needs three members. The keeper seats two house members, then closes and settles each round.

```bash
export VITE_FLOAT_CHAIN=local
export FLOAT_KEYS_DIR="$HOME/float-local-keys"   # any directory outside the repository
node tools/local-keys.mjs                        # writes stand-in keys, prints the sign-in line
pnpm keeper --loop --house
```

Open http://localhost:4173/#/app, paste the printed `sessionStorage.setItem(...)` line into the browser console and reload. Enter an amount under 1000 and add it to the pool (press "Get test dollars" first if the app offers it). The round closes once it is about 45 seconds old and then settles; a few seconds later "Show my balance" shows your position.

The two house members are run by your keeper from stand-in keys. The local app labels them House 1 and House 2 and says they are ours, as on testnet ([`tools/local-house.json`](tools/local-house.json)).

### 4. Stage the demo scene

Stop the keeper (Ctrl+C), wait one minute, then in the same terminal:

```bash
pnpm demo:stage --fresh       # fresh cast, a settled four-member round, two members waiting in the next
```

To see it, keep the app of terminal 2 running and open http://localhost:4173/#/app. `--fresh` ends by printing two lines, "as Ana" and "as Ben". Paste one into the browser console and reload. As Ana, "Show my balance" opens her 120.00 U in the pool, with 880.00 private dollars below it; the round panel names Cy and Dee, each waiting with a sealed amount, and the settled round below shows its net of 550.00 U. Pay Ben some of it, then paste Ben's line in a second tab. The keys in those lines were just made for this mock chain; on BSC testnet the script prints none.

When you have seen it:

```bash
pnpm demo:stage --resume      # starts a house keeper in the background and waits until two house members are seated
```

`--resume` prints the process id of the keeper it starts. Stop that process when you are done, or let the next `--fresh` do it.

The filmed round has four members (Ana and Ben come to Cy and Dee), so that nobody in it can work out one other person's amount. Three are enough for the pool, so run the keeper of that recording with `ROUND_MIN_MEMBERS=4`; `pnpm capture` does.

### 5. Browser tests

Stop `pnpm preview` and any keeper first (the tests build and serve the app on port 4173 themselves and drive their own rounds). Restart `pnpm local` for a clean chain.

```bash
pnpm --filter ./e2e exec playwright install chromium   # once
VITE_FLOAT_CHAIN=local pnpm e2e
```

To get screenshots of the whole demo instead, with an `index.md` that says what each one shows: `pnpm walkthrough <folder>`.

Tests that need BSC testnet or a recorded run are reported as skipped.

`./init.sh` does the install and the build in one step and serves the app (testnet setting by default).

## Limits

Amounts are hidden from outsiders, not from everyone and not from arithmetic: the net of each round is public, two seats of three can work out the third, and nobody has audited this code. You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus.

- [docs/LIMITS.md](docs/LIMITS.md): every limit in one list.
- [docs/PRIVACY.md](docs/PRIVACY.md): who can read what, and what can be worked out.
- [docs/SAFETY.md](docs/SAFETY.md): what can fail, what happens then, and what we rely on.
- [docs/STATES.md](docs/STATES.md): what the page says about a round in every state, and what makes it true.
- [docs/NUMBERS.md](docs/NUMBERS.md): settings, gas and costs, each with its source.

## AI usage

AI agents wrote the code, tests and text under the direction of a human, who chose the idea and approves what is published. The log by work package: [AI_USAGE.md](AI_USAGE.md).

## Built during the event

All code was written since 25 December 2026, inside the event window. The first spike and simulation came before this repository and were imported into it; [AI_USAGE.md](AI_USAGE.md) lists each import.

## Third-party notices and license

[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists third-party licenses; the build adds the full licence text of every package it bundled to [the copy on the site](https://leonardoryuta.github.io/float-pool/THIRD_PARTY_NOTICES.md). Float is MIT licensed, see [LICENSE](LICENSE).
