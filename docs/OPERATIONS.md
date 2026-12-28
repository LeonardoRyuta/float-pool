# Operations

What is deployed, what runs and when it stops, and how to run everything from a fresh clone. BSC testnet and test dollars only; unaudited.

- [Contracts](#contracts)
- [What is running, and when it stops](#what-is-running-and-when-it-stops)
- [The judging window](#the-judging-window-13-to-22-january-2027)
- [Check a recorded run](#check-a-recorded-run)
- [From a fresh clone to a member action](#from-a-fresh-clone-to-a-member-action)

## Contracts

On BSC testnet (chain 97), with the source verified on Sourcify:

| Contract | Address | Source |
|---|---|---|
| FloatPool | [`0x11bc7cac6fa5440e9791aadb717497e89af7c1e0`](https://testnet.bscscan.com/address/0x11bc7cac6fa5440e9791aadb717497e89af7c1e0) | [exact match](https://repo.sourcify.dev/97/0x11bc7cac6fa5440e9791aadb717497e89af7c1e0) |
| Private dollars (cU) | [`0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5`](https://testnet.bscscan.com/address/0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5) | [exact match](https://repo.sourcify.dev/97/0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5) |
| Pool shares (cvU) | [`0xe8c123a9261dcfad751a9fc935a9c167f8289ccf`](https://testnet.bscscan.com/address/0xe8c123a9261dcfad751a9fc935a9c167f8289ccf) | [exact match](https://repo.sourcify.dev/97/0xe8c123a9261dcfad751a9fc935a9c167f8289ccf) |

What they build on, not ours:

| What | Where |
|---|---|
| The Venus market vU ("Venus United Stables") | [`0x93969F17d4c1C7B22000eA26D5C2766E0f616D90`](https://testnet.bscscan.com/address/0x93969F17d4c1C7B22000eA26D5C2766E0f616D90) |
| Its test dollar U ("United Stables"), a BEP-20 token | [`0x180Bc1a9843A65D4116e44886FD3558515a56A49`](https://testnet.bscscan.com/address/0x180Bc1a9843A65D4116e44886FD3558515a56A49) |
| BNB Chain's public testnet nodes, asked first by the site and the scripts | `bsc-testnet-dataseed.bnbchain.org`, then the others in [`chains.ts`](../packages/core/src/chains.ts); the site's last one, dRPC, is another operator's |

## What is running, and when it stops

**The site does not depend on the keeper. The keeper runs only at times:** we switched it off on 27 December 2026. It is planned to run from 13 January 2027 through judging, to about 22 January, and otherwise only during the team's own test sessions. While it is off, visitors see the recorded rounds, can try to pay from a guest wallet, and can try to close and settle a round that has three members. Whether that works depends on Zama's and Venus's services. The site needs no change when the keeper goes on or off: it reads who is seated from the chain. Whether it runs now is on [its Actions page](https://github.com/LeonardoRyuta/float-pool/actions/workflows/keeper.yml).

| Part | What it is | How to turn it off |
|---|---|---|
| The site | GitHub Pages, deployed by [`pages.yml`](../.github/workflows/pages.yml) on every push to `main` that changes it | `gh api -X DELETE repos/LeonardoRyuta/float-pool/pages` |
| The keeper | [`keeper.yml`](../.github/workflows/keeper.yml): a GitHub Actions job, switched on only for the times above. While on, it looks at the pool every 15 seconds for 5 h 50 min, and when it ends it starts the next one. It signs with three test wallets, kept as Actions secrets. The deployer's key is not among them | `gh variable set KEEPER_APPROVED --body false`; the running job ends within 5 h 50 min and nothing follows. At once: `gh workflow disable keeper.yml && gh run list -w keeper.yml --json databaseId,status -q '.[] \| select(.status!="completed").databaseId' \| xargs -n1 gh run cancel` |
| The guest wallets | Three published test wallets. The keeper refills them while it runs, up to a daily limit; nobody does otherwise | `git rm web/public/guest-wallets.json && git commit -m "Guest wallets off" && git push` |

- **How the keeper keeps going while it is on.** A job runs for 5 h 50 min, below GitHub's limit of six hours. Then a second small job in the same workflow starts the next run (five tries, a minute apart), with the token that GitHub gives every job and the one right it needs for that (`actions: write`). It holds no keys and checks out no code. This has been seen once: [run 52106283892](https://github.com/LeonardoRyuta/float-pool/actions/runs/52106283892) was started by `github-actions[bot]` on 27 December 2026 at 12:09 UTC, and we cancelled it a few minutes later, when we switched the keeper off. The hourly schedule is a backstop, but do not count on it: from 11:17 UTC on 27 December to 02:57 UTC on 28 December GitHub's list shows four scheduled starts (the last three were skipped, because the keeper was off). Only one run works at a time; a start in between waits its turn. A run that fails or hits the time limit is meant to start the next one too, 20 minutes later, with a warning on its page. A run that somebody cancels starts none.
- **Nobody else can start it.** Nothing in it runs on a pull request, and a fork has neither the variable `KEEPER_APPROVED` nor the keys, so there both jobs are skipped.
- **It can have gaps while it is on,** for example when GitHub itself has an outage. `pnpm health` says whether it is switched on (that needs `gh`, signed in to this repository), whether one runs now, for how long already, whether a successor is queued and how the last one ended, and exits 1 when none runs or waits. It reads GitHub's public API, sends and starts nothing, and also opens a balance of ours, so it wants our key files; without them, `gh run list -w keeper.yml` shows the runs. To switch it on: `gh variable set KEEPER_APPROVED --body true && gh workflow run keeper.yml`. While it is off, the two house wallets keep the seats they have, so one visitor who joins can try to finish that round; after it nobody seats them until the keeper is back.
- **When test BNB runs out.** A whole guest visit (join, payment, leave, cash-out: two rounds) cost our wallets about 0.0017 test BNB, the guest's refill included. The keeper pays from its own balance and passes on at most `KEEPER_TOPUP_DAILY_CAP` (a repository variable) a day to the house and guest wallets. The guests, whose keys are public, are sent at most half of that. The house also pays the gas of up to 24 payments a day into their pool balances, about 0.0016 test BNB. At a cap of 0.02 that is about 16% of the house's half, so emptying the guest wallets does not use up what the house needs; at 0.005 it is about 63% of it. Nothing refills the keeper by itself. When it cannot pay for one more round its job stops with an error. When only a house wallet is empty, the keeper goes on closing, settling and paying out rounds, but the house takes no seats. The site reads those balances from the chain, says who is out, and points to the replay, which needs none. Anyone can still try to close and settle a round of three. Until a round is closed, what you added can be taken back; one that is not settled within an hour of closing can be rescued ([SAFETY.md](SAFETY.md#if-something-fails)).
- **To refill it,** on the machine with the keys: `pnpm fund keeper --amount 0.01` fills it up to 0.01 (the amount is the level, not what is added). The next run picks it up; if a failed one is still holding it back, cancel that and use `gh workflow run keeper.yml`.
- **If Venus refuses a round's net** (its market is full, say), the keeper tries again on every pass and, once the hour in which a round can be settled is over, calls `rescue`, which gives every member back what they brought. Newer rounds go on meanwhile, and the page keeps the refused one in view for its members.
- **Between two jobs** nobody of ours closes rounds for about a minute or two (40 seconds when measured once, with the next job already waiting); until then members can try "Finish this round".

## The judging window (13 to 22 January 2027)

**13 January**, on the machine with the keys, in this order:

1. Fund: the deployer must hold the test BNB first. `pnpm fund keeper --amount 0.04` fills the keeper up to 0.04 (the amount is the level, not what is added).
2. Set the cap: `gh variable set KEEPER_TOPUP_DAILY_CAP --body 0.02` (0.02 is the most the code allows). Do this before the next step: a running job does not see a changed variable.
3. Switch on: `gh variable set KEEPER_APPROVED --body true && gh workflow run keeper.yml`.
4. Check: `pnpm health`. It must end with `health: ok`, with at least 20 under "guest visits today's state allows". If not, it names what is short.

**15, 18 and 22 January:** run `pnpm health` again. If it names test BNB in the keeper, house and guest wallets, repeat step 1. A visit uses about 0.0017 test BNB, so a day of 20 visits uses about 0.035 and 0.04 in the keeper lasts about one such day: run the check more often if people are visiting. The arithmetic is in [NUMBERS.md](NUMBERS.md#visitor-capacity).

Higher limits also let anyone drain more: the guest wallets' keys are public. The guests get at most half of the daily cap.

## Check a recorded run

Every run in [`evidence/runs/`](../evidence/runs) is a list of real transactions. This compares one with the chain and prints what an outsider can work out from it. It needs the internet, no key, and sends nothing (install first, see below):

```bash
pnpm verify:run evidence/runs/netted-07.json --observer
```

`netted-07` was played through the page by our browser test. [`netted-01.json`](../evidence/runs/netted-01.json) is the same sum with three members, and shows a limit: there a member who paid the leaver can work out what the other joiner put in ([PRIVACY.md](PRIVACY.md#what-can-be-worked-out)). All wallets in the runs are ours.

## From a fresh clone to a member action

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

The two house members are run by your keeper from stand-in keys. The local app labels them House 1 and House 2 and says they are ours, as on testnet ([`tools/local-house.json`](../tools/local-house.json)).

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
