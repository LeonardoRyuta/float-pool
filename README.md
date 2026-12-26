# Float

Float pools dollars into Venus, so members earn its interest and can pay each other, with each member's amount encrypted on chain using the Zama Protocol. It is built for BSC testnet with test dollars, not real money.

**Status: it runs on a local mock chain; it is not yet deployed to BSC testnet.** On the mock chain nothing is encrypted for real and there is no real market, so nothing you see there is evidence about the testnet.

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

Tests that need BSC testnet or a recorded run are reported as skipped.

`./init.sh` does the install and the build in one step and serves the app (testnet setting by default, where the app says the pool is not there yet; `#/selftest` works).

## Limits

Amounts are hidden from outsiders, not from everyone and not from arithmetic: the net of each round is public, two seats of three can work out the third, and nobody has audited this code. You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus. Read [docs/SAFETY.md](docs/SAFETY.md) for what can fail, what others can work out and what we rely on.

## Credits and disclosure

- [AI_USAGE.md](AI_USAGE.md): how AI was used.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): third-party licenses.
- License: MIT, see [LICENSE](LICENSE).
