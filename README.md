# Float

Float pools dollars into Venus, so members earn its interest and can pay each other, with each member's amount encrypted on chain using the Zama Protocol. In a round, joins and exits cancel out under encryption: in our own test, 300 U go in and 80 U come out, both sealed, and the Venus market gets one deposit of 220 U. That test ran on a local mock chain with amounts we chose; there is no testnet transaction to link to yet ([the test](e2e/specs/golden-path.spec.ts), beat A3).

**Status: it runs on a local mock chain; it is not yet deployed to BSC testnet.** It is built for BSC testnet with test dollars, not real money. On the mock chain nothing is encrypted for real and there is no real market, so nothing you see there is evidence about the testnet.

**Live site:** none yet. It follows the testnet deployment.

## The problem

> "I get paid in crypto. My colleagues don't know how much I earn. If any of them discovered the address I'm paid into, they'd know my salary by looking up my address."
> [nevi-me on Hacker News, 12 September 2022](https://news.ycombinator.com/item?id=32816517)

Float is for people who are paid, or pay colleagues, from dollars that sit on Venus. Paid from Venus in public, every amount can be read by anyone who has the address. In Float the block explorer shows who paid whom, but no amount for what each person holds or pays inside the pool.

### Why not send a confidential token and leave the savings on Venus?

You can, and the payment is then sealed. But the money you pay with has to leave Venus first, and that withdrawal is public, its amount and its time. The savings themselves stay readable too. In Float the thing you pay with is the pool share itself, so the money stays in Venus while it changes hands, and nobody withdraws anything for a payment.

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
| Encrypting in the browser, and opening your own balance with one signature | [`packages/core/src/zama.ts`](packages/core/src/zama.ts) |
| The live check that the two totals stay sealed | [`packages/core/src/acl.ts`](packages/core/src/acl.ts) |

Who can read which value: [docs/PRIVACY.md](docs/PRIVACY.md).

### What is new

| | What it does |
|---|---|
| [Zama's confidential vault](https://www.zama.org/post/private-deposits-into-public-defi-zamas-first-confidential-vault-design) | One-way batches: the batch total is decrypted. Its authors list netting deposits against withdrawals under "Where this goes next" |
| [OpenZeppelin's batcher](https://github.com/OpenZeppelin/openzeppelin-confidential-contracts/blob/master/contracts/finance/BatcherConfidential.sol) | One-way batches between two tokens: the batch total is decrypted |
| Float | Joins are netted against exits under encryption. Only the net and its direction are opened, and only the net goes to a Venus market. The pool share can be paid, sealed |

This is why Float is not a one-way batcher. In a batch that only goes in or only goes out, the published total is the sum of everyone's amounts, so a person who is alone in it is exposed. Here someone who leaves alone in a round where others join is covered by their joins: outsiders see only the difference.

### What we found in the Zama BNB stack

1. A plain install of `@fhevm/solidity` (0.13.4) has no BSC testnet settings; 0.14.9 does.
2. `BatcherConfidential.sol` in `@openzeppelin/confidential-contracts` 0.6.0-rc.0 does not compile against `@fhevm/solidity` 0.14.9.
3. The `bscTestnet` preset of `@zama-fhe/sdk` 3.10.0 has no vault router address.

Each with a command that reproduces it: [docs/FINDINGS.md](docs/FINDINGS.md).

## Quick start: from a fresh clone to a member action

Needs Node 22.12 or newer, pnpm 10 and git. Commands are for bash (Git Bash on Windows). Run them from the repository root.

### 1. Install, compile, test

```bash
git clone https://github.com/LeonardoRyuta/float-pool.git && cd float-pool
pnpm install --frozen-lockfile
pnpm compile                  # contracts, and their ABIs into packages/core
pnpm sim                      # simulation on live BSC testnet state: needs the internet, sends nothing, takes a few minutes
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
pnpm demo:stage --fresh       # fresh cast, a settled four-member round, one member waiting in the next
```

To see it, keep the app of terminal 2 running and open http://localhost:4173/#/app. `--fresh` ends by printing two lines, "as Ana" and "as Ben". Paste one into the browser console and reload. As Ana, "Show my balance" opens her 120.00 U; the round panel names Cy, waiting alone with a sealed amount, and the settled round below shows its net of 550.00 U. Pay Ben some of it, then paste Ben's line in a second tab. The keys in those lines were just made for this mock chain; on BSC testnet the script prints none.

When you have seen it:

```bash
pnpm demo:stage --resume      # starts a house keeper in the background and waits until two house members are seated
```

`--resume` prints the process id of the keeper it starts. Stop that process when you are done, or let the next `--fresh` do it.

### 5. Browser tests

Stop `pnpm preview` and any keeper first (the tests build and serve the app on port 4173 themselves and drive their own rounds). Restart `pnpm local` for a clean chain.

```bash
pnpm --filter ./e2e exec playwright install chromium   # once
VITE_FLOAT_CHAIN=local pnpm e2e
```

To get screenshots of the whole demo instead, with an `index.md` that says what each one shows: `pnpm walkthrough <folder>`.

Tests that need BSC testnet or a recorded run are reported as skipped.

`./init.sh` does the install and the build in one step and serves the app (testnet setting by default, where the app says the pool is not there yet; `#/selftest` works).

## Limits

Amounts are hidden from outsiders, not from everyone and not from arithmetic: the net of each round is public, two seats of three can work out the third, and nobody has audited this code. You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus.

- [docs/LIMITS.md](docs/LIMITS.md): every limit in one list.
- [docs/PRIVACY.md](docs/PRIVACY.md): who can read what, and what can be worked out.
- [docs/SAFETY.md](docs/SAFETY.md): what can fail, what happens then, and what we rely on.
- [docs/NUMBERS.md](docs/NUMBERS.md): settings, gas and costs, each with its source.

## AI usage

AI agents wrote the code, tests and text under the direction of a human, who chose the idea and approves what is published. The log by work package: [AI_USAGE.md](AI_USAGE.md).

## Built during the event

All code was written since 25 December 2026, inside the event window. The first spike and simulation came before this repository and were imported into it; [AI_USAGE.md](AI_USAGE.md) lists each import.

## Third-party notices and license

[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) lists third-party licenses. Float is MIT licensed, see [LICENSE](LICENSE).
