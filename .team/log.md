
## WP-01 wallets and test BNB (2026-12-26T00:57Z)

Built: fourteen testnet wallets (keys outside the repo), addresses in evidence/wallets.json; pnpm wallets, balance, fund. Commit 0f25ce2.
Files: scripts/wallets.ts, scripts/balance.ts, scripts/fund.ts, evidence/wallets.json, AI_USAGE.md.
Status: PARTIAL. Acceptance passes; no test BNB has arrived (deployer 0). OpenFaucet's balance page read 0.00 BNB on 2026-12-26, so it was not mined again; the other faucets need a captcha or login (not touched).
Gaps and notes: fund has only been run with --dry-run (no gas, so no send is proven). Each wallets.json entry has an extra "name" (the key file name) beyond C4's EvidenceWallet. The scripts load keys themselves because @float/core/node does not exist yet; WP-03 can replace that. On a new machine, pnpm wallets needs FLOAT_DEPLOYER_SOURCE once to copy the existing deployer key (not yet listed in .env.example, a WP-00 file).

```
$ pnpm balance
BSC testnet (chain 97)  2026-12-26T00:57:09.247Z
wallet    address                                          tBNB          U
deployer  0xEc0164163B401837543d433bF28e6691aBfc7df1   0.000000       0.00
plain     0xCc31eD158a656B27aDecEB6d99151d3Bc5c6B8Ef   0.000000       0.00
plainben  0xdD76296bea4A76384353aA118b1bb20df09Ef38A   0.000000       0.00
ana       0x22e0b3b61B4213929A8906879Bdb09Be53132e59   0.000000       0.00
ben       0x85D23718d4707C24f7E7c6CA9BEAa09E08AA01EA   0.000000       0.00
cy        0x2bF45862C39bD97329EA1f9D7E22f1d710AB300c   0.000000       0.00
dee       0x01e80c434631137Ac81294Bf426fA7fe121a3390   0.000000       0.00
eli       0x081a3385db370597eae930f281b8B65Ec476B968   0.000000       0.00
fay       0xDB79353f991ADcEBdfb8C3f683949B63bccA5A05   0.000000       0.00
gus       0x8B80cD6989766612198D1E0043A3d897602DB6FB   0.000000       0.00
hal       0xf8978F37bd6c442E76a5d3af99A70Aeb152541A5   0.000000       0.00
keeper    0x969a8fC18A77289b39f8a7e8Bb28dDe6c9A9B677   0.000000       0.00
house1    0x1f799d91eA6A98201251d89E477F861026c4063d   0.000000       0.00
house2    0x8678213432BE3a94Fe76dD07eb78F3EEFf92902F   0.000000       0.00
14 wallets, 0 tBNB in total, 0 on the deployer
Below 0.02 tBNB: the first real proofs cannot start. 0.11 covers every Must item, 0.3 the whole event.
$ pnpm check:commits
checked 4 commits, 28 tracked files, 14 key files
check:commits OK
```

## WP-00: repo, machine setup, identity, hello page (2026-12-26)

Built: pnpm workspace and root files, commit-msg hook and `check:commits`, CI (green), Pages workflow (manual only, gated on `PAGES_APPROVED`, and disabled on GitHub), `#/selftest` page, public repository https://github.com/LeonardoRyuta/float-pool. Outside the repo: `env.sh` / `env.ps1` in the build directory; `project` is a junction to the work tree.

Acceptance, run fresh:

```
$ ./init.sh && pnpm check:commits
Scope: all 2 workspace projects
Lockfile is up to date, resolution step is skipped
Already up to date
Done in 1.7s using pnpm v10.21.0
> float@0.1.0 build D:\hack-scratch\bnb\build\float
> pnpm --filter ./web --fail-if-no-match run build
> @float/web@0.1.0 build D:\hack-scratch\bnb\build\float\web
> tsc -p tsconfig.json && vite build
vite v8.4.6 building client environment for production...
transforming...
<script src="coi-serviceworker.min.js"> in "/index.html" can't be bundled without type="module" attribute
[plugin rolldown:vite-resolve] Module "node:url" has been externalized for browser compatibility, imported by "D:/hack-scratch/bnb/build/float/node_modules/.pnpm/@fhevm+sdk@0.13.9_typescrip_a62aeb52077f21a32601e4b326d7a4e7/node_modules/@fhevm/sdk/_esm/wasm/wasmBaseUrl.js". See https://vite.dev/guide/troubleshooting.html#module-externalized-for-browser-compatibility for more details.
[plugin rolldown:vite-resolve] Module "node:worker_threads" has been externalized for browser compatibility, imported by "D:/hack-scratch/bnb/build/float/node_modules/.pnpm/ox@0.16.9_typescript@5.9.3_zod@4.6.7/node_modules/ox/_esm/tempo/internal/virtualMasterPool.js". See https://vite.dev/guide/troubleshooting.html#module-externalized-for-browser-compatibility for more details.
✓ 1741 modules transformed.
computing gzip size...
dist/index.html                                     0.94 kB │ gzip:     0.58 kB
dist/coi-serviceworker.min.js                       2.27 kB
dist/THIRD_PARTY_NOTICES.md                        33.75 kB
[plugin builtin:vite-reporter] 
✓ built in 930ms
Built. Start with: pnpm preview
init exit=0

> float@0.1.0 check:commits D:\hack-scratch\bnb\build\float
> node tools/check-commits.mjs

checked 4 commits, 28 tracked files, 14 key files
check:commits OK
exit=0
$ git log --format='%ae' | sort -u
80970758+LeonardoRyuta@users.noreply.github.com
$ git log --format=%B | grep -ciE "co-authored-by|generated with"
0
$ gh repo view --json visibility -q .visibility
PUBLIC
$ pnpm preview  (then headless Chromium on http://localhost:4173/#/selftest, without, with, without the shim)
(plain) | rate: 2.56% a year | cash: 3868.51 U | encrypt: 16410 ms first, 11917 ms second | isolated: false | wall 28513
?coi=1 | rate: 2.56% a year | cash: 3868.51 U | encrypt: 8378 ms first, 5459 ms second | isolated: true | wall 14254
(plain) | rate: 2.56% a year | cash: 3868.51 U | encrypt: 14633 ms first, 11958 ms second | isolated: false | wall 26724
firstsecondcross-origin isolatedwithout shim14633 ms11958 msnowith shim8378 ms5459 msyes
```

Also: a commit with a co-author trailer was rejected by the hook (exit 1); a planted probe string in a fake key directory made `check:commits` fail (exit 1); a fresh clone from GitHub ran `./init.sh --no-start` to "Built" (exit 0); `gh run list` shows ci success on 23c7250. The ci job does not yet run compile, sim or tests (those packages do not exist; steps are conditional).

Self-test timings (headless Chromium, this machine): without the shim 14.6 to 16.4 s first encrypt, about 12 s second; with the shim 8.4 s first, 5.5 s second (cross-origin isolated). WP-20 should consider turning the shim on by default.

Notes for later builders:
- Scripts and keeper resolve `@float/core` through `tsconfig.json` paths (tsx honours them); no root dependency needed. Web needs `"@float/core": "workspace:*"` (WP-20).
- `init.sh` serves the app only in a terminal; `--no-start` or a pipe stops after the build.
- On Windows, stop `pnpm preview` by its listening PID; killing the shell job leaves vite running and it holds a lock.
- WP-04 adds its test job to `ci.yml`. `THIRD_PARTY_NOTICES.md` is hand-extendable when dependencies are added.
- Open: the user-decrypt control on `#/selftest` (test id `selftest-user-decrypt`, needed by WP-05 step 3) is not part of WP-00 and `web/` belongs to WP-20; the plan should name who adds it.

## WP-02: contracts and simulation suite (2026-12-26)

Built: `contracts/src/FloatPool.sol`, `FloatWrapper.sol`, interfaces, `testing/YesKMS.sol` (simulation stub), `compile.mjs`; typed ABIs in `packages/core/src/abi/`; `sim/` with 23 cases; `contracts/GAS.md` (`pnpm sim --gas` rewrites it). No transaction was broadcast.

How the suite reads encrypted amounts: `sim/fhe.ts` replays the events of Zama's on-chain executor on the clear inputs the suite encrypted, so checks look at the value behind the handle the contracts really produced. This is our evaluator, not Zama's coprocessor. Four deliberate bugs were each caught by the named case (total not reduced on take-back; member count not reduced; RateMoved check removed; signature check removed).

Verified:
1. Transfer hook: OpenZeppelin 0.5.3 has `ERC7984._update(from, to, amount) returns (transferred)`, internal virtual; every mint, burn and transfer passes through it and the returned handle is the amount moved, readable by sender and receiver. `lastReceived` is written there. `_mint`, `_burn`, `_transfer`, `_transferAndCall` are not virtual. Trap: every transfer-and-call ends with a second transfer back (an encrypted zero), which would overwrite the breadcrumb.
2. Old data on public chain 97 RPCs, blocks 1, 7, 14, 30, 41 and 60 days old: `eth_getBlockByNumber` with full transactions was served at every age by `bsc-testnet-dataseed`, `bsc-testnet`, `bsc-prebsc-dataseed` and the `data-seed-prebsc-*` hosts that answered. Receipts of those transactions too, except one missing at 60 days on `bsc-prebsc-dataseed`. `eth_getLogs`, even for one block, is refused ("limit exceeded") by `bsc-testnet-dataseed`, `bsc-testnet` and `data-seed-prebsc-*`; `https://bsc-prebsc-dataseed.bnbchain.org` and dRPC serve it at all ages. So `findTx` works as designed; its one-block log fallback must use `bsc-prebsc-dataseed`.

Also learned, ahead of WP-05: Zama's key network answered a public decryption of two uint64 handles (published by other people on chain 97). The SDK's encoding equals `abi.encode(uint64, uint64)`, and the real KMS verifier accepts that proof for its own values (stored in `sim/fixtures/genuine-proof.json`). C1's `settle` signature should stand; WP-05 still has to confirm it with our own handles.

Notes for later builders and choices made inside C1:
- The first round is 1, not 0 (`currentRound` starts at 1).
- `lastReceived` skips wraps and any transfer to or from the pool; those have the pool's own breadcrumbs.
- `memberInfo.lastActionBlock` after a take-back is the take-back's block (kinds 0). `claimedBlock` is also set by `rescue`. `Round.members` and `membersOf` stay after claim.
- `withdrawPending`, `claim` and `rescue` with nothing pending succeed and do nothing.
- Added errors: `VenusShortfall`, `InvalidConfig`, and on the wrapper `OnlyPool`, `OnlyDeployer`, `PoolAlreadySet`, `InvalidPool`. `VenusShortfall` covers Venus returning less than the pinned rates promise, which RateMoved does not see.
- Constructors: `FloatWrapper(underlying, name, symbol)`, `FloatPool(dollars, shares, minMembers, rescueDelay, bufferPpm)`. Bytecode, metadata and the exact compiler input are in `contracts/out/` after `pnpm compile`.
- Venus counts its own cash: sending U to vU does not move the rate. The suite moves Venus's accrual block in simulated state instead.
- One simulation request is capped at 50M gas by the public RPC.

Acceptance, run fresh:

```
$ pnpm compile
> float@0.1.0 compile D:\hack-scratch\bnb\build\float
> pnpm --filter ./contracts --fail-if-no-match run compile
> @float/contracts@0.1.0 compile D:\hack-scratch\bnb\build\float\contracts
> node compile.mjs
OK FloatWrapper  runtime 11957 bytes
OK FloatPool  runtime 12704 bytes
solc 0.8.28+commit.7893614a.Emscripten.clang, evmVersion cancun; ABIs: pool, wrapper, vToken, testDollar, erc20
exit=0
$ pnpm sim
> float@0.1.0 sim D:\hack-scratch\bnb\build\float
> pnpm --filter ./sim --fail-if-no-match run sim
> @float/sim@0.1.0 sim D:\hack-scratch\bnb\build\float\sim
> tsx sim.ts
eth_simulateV1 on BSC testnet (chain 97) from block 150638706. Nothing is broadcast.
Venus and Zama's host contracts are live state; only the KMS verifier is stubbed, except where a case says otherwise.
PASS  four joins, close, settle: the net is supplied to Venus and shares are paid  [28.4s]
        550.00 U to Venus, 119.849408 shares for Ana's 120
PASS  a share payment moves the exact amount and leaves the pool untouched  [8.4s]
        Ben received 79.900000 shares
PASS  netted round to a supply: two join, one leaves with the whole balance handle  [15.3s]
        379.997197 moved, 220.002803 seen; Ben got 79.997197
PASS  netted round to a redeem: two leave, one joins  [3.4s]
        239.698806 shares redeemed; Dee is back at 999.991999 of 1000
PASS  close below three members reverts RoundHeld  [0.3s]
        RoundHeld(2, 3)
PASS  three join, two take back, close reverts RoundHeld(1,3)  [1.5s]
        RoundHeld(1, 3); both have their exact 1000 back
PASS  a member joins again after a take-back and is counted once  [1.2s]
        3 members, net 490
PASS  take-back twice pays nothing the second time  [0.5s]
PASS  settle after a rate jump above the buffer reverts RateMoved, and rescue then returns exact amounts  [3.8s]
        rate +33.4 ppm refused; Ben, Ana and Cy have exactly what they had
PASS  wrong clear values are rejected by the real verifier (no stub)  [0.7s]
        empty, forged and replayed proofs rejected (KMSInvalidSigner); a genuine one is accepted for its own values only
PASS  settle after the deadline reverts TooLate  [0.6s]
PASS  rescue before the deadline reverts TooEarly  [0.5s]
PASS  a second rescue pays nothing  [0.7s]
PASS  a join larger than the balance counts as zero  [7.7s]
        Ana tried 5000 with 1000: pending 0, balance unchanged
PASS  both wrappers stay solvent through four rounds in both directions, before and after every claim  [7.4s]
        nets +550.000000, +180.004801, -189.761551, -539.322301; everyone out
PASS  settle 59 minutes after close passes with an hour of interest, and both wrappers stay solvent  [3.6s]
        7850 blocks of interest moved the rate 2.62 ppm, buffer 20
PASS  cash out: unwrap request, then finalize pays public dollars  [1.0s]
        120 to Ana, 880 to Ben; public counters match
PASS  breadcrumbs: blocks and kinds of join, close, settle, claim, take-back and payment  [1.3s]
        Ben and Ana can decrypt the payment handle, Cy cannot
PASS  a member who joins twice and also leaves in one round is counted once and paid both ways  [3.1s]
PASS  a second claim pays nothing; claim before settle, settle twice and rescue after settle revert WrongState  [1.6s]
PASS  only the pool can release, only the deployer sets the pool, only the wrappers can report a transfer  [0.3s]
PASS  Venus paying less than the pinned rate reverts VenusShortfall, so members are never short  [2.8s]
        VenusShortfall(427122658, 429982798)
PASS  who can read what: only the member reads a pending amount, everyone reads the net  [0.7s]
23 of 23 cases passed
Gas (lowest / highest seen):
  deploy FloatWrapper                2794751   2796813
  deploy FloatPool                   2922131   2922131
  setPool                              45364     45364
  faucet                               50672     50672
  approve                              46568     46568
  wrap (make private)                 384829    397074
  join                               1144887   1200081
  close                               543127    626759
  settle (supply)                     938476   1058330
  claim                               474821    498751
  pay (send shares)                   629821    629821
  leave (whole balance handle)        984807   1020968
  settle (redeem)                     914104    965404
  take back                           475671    485275
  rescue                              409205    409217
  cash out: request                   581503    581503
  cash out: finalize                   89933     89933
exit=0
$ ls contracts/GAS.md
contracts/GAS.md
```

Known gaps: settlement with a real proof of our own handles is WP-05. GAS.md figures are simulated and exclude signature checking in settle and finalize.

## WP-03: core library (2026-12-26)

Built `packages/core`: deployments registry and `deployments/97.json` (empty), pool/round/member reads, `findTx` with the one-block log fallback, explorer card, cast and position maths, `actions()`, evidence recorder and `verifyRun`, Zama clients (node, web, local). WP-01 scripts now use `loadKey`; `FLOAT_DEPLOYER_SOURCE` added to `.env.example`. Nothing was broadcast.

Choices inside C3/C4, needed by later packages:
- Run files: a join step carries `disclosedByUs.joinDollarUnits`, a leave step `disclosedByUs.exitDollarUnits` (integer strings, dollar units); `actor` is the wallet label; `withdrawPending` removes that wallet's amounts from the round. `stage.json` disclosed keys are `"<checksummed pool>:<roundId>"`.
- `movedVersusSeen` matches within 0.05 dollars and only if every round member has a disclosed amount.
- Amounts from `readPublicFacts` and `PoolView.venusCash` are dollar units; `testBnb` is wei. `oursInVenusDollarUnits` counts the vU in the share wrappers of all registered deployments, not vU a wallet holds directly (Plain Co.).
- `RoundView` also has `sharesPerDollar` and `dollarsPerShare`.
- `deployments/31337.json` is registered automatically by `@float/core/node`; the web app must call `registerDeployments(file)` for `VITE_FLOAT_CHAIN=local`.
- `finishRound` returns `[]` when there is nothing to finish (empty open round); a held round throws `RoundHeld`, so call `canClose` first.
- Vite bundles `.`, `./web` and `./local` for the browser.

Known gaps: `actions()` and the Zama `userDecrypt` path have not run against any chain (no 97 deployment, and `pnpm local` was not merged yet); `finishRound` and `canClose` are tested against stubs only. `health()` checks public decryption on the newest public handle found on chain; user decryption only if the wallet has a balance handle. The settlement receipt fixture is from `eth_simulateV1`, not a real transaction.

Acceptance, run fresh:

```
$ pnpm --filter @float/core test
ok 1 - formatDollars rounds half up to two decimals
ok 2 - share maths matches the pool's rate definition and never rounds up
ok 3 - explorer links and missing deployments
ok 4 - explainTx: a settlement is one Venus row and three internal moves
ok 5 - explainTx: a join is sealed, and the encrypted zero handed back is internal
ok 6 - explainTx: claim and payment
ok 7 - explainTx: null without a receipt, and a reverted transaction says so
ok 8 - findTx picks a transaction of a real block by target, sender and selector
ok 9 - findTx skips a reverted candidate and matches calldata arguments
ok 10 - findTx falls back to a one-block eth_getLogs when the block is not served
ok 11 - readMember and readRoundTxs follow the breadcrumbs
ok 12 - canClose decodes RoundHeld into the member counts
ok 13 - canClose passes any other revert on
ok 14 - movedVersusSeen: 380 moved, 220 seen, and it matches the chain
ok 15 - movedVersusSeen: an altered amount or an undisclosed member does not match; nothing disclosed is null
ok 16 - movedVersusSeen converts a redeem net to dollars at the pinned rate
ok 17 - positionFromRun: principal, date and join link; a take-back and a leave undo it
ok 18 - evidence schema: a recorded run is valid and saves; broken ones are refused
ok 19 - verifyRun: pass, fail only on a contradiction, not re-checked without a receipt
ok 20 - finishRound closes, settles and claims; a second call does nothing
ok 21 - finishRound resumes a half-claimed round and rescues one past its deadline
# tests 21
# pass 21
# fail 0
$ pnpm --filter @float/core smoke

> @float/core@0.1.0 smoke D:\hack-scratch\bnb\build\wt-wp03\packages\core
> tsx scripts/smoke.ts

block 144892390, 30.0 days old: https://bsc-testnet-dataseed.bnbchain.org served it with 2 transactions
findTx on it: 0x5c9899b11ec56df886dba56e83824c76491552a98a8e943aea6a1f1a72bc7011 (found)
one-block eth_getLogs on https://bsc-prebsc-dataseed.bnbchain.org for the same block: 4 logs
1 vU = 1.0012376571470439670629952605 U, supply 2.56% a year
encrypted 42 in Node: handle 0x04e0abe2f4a758da462e2b4b985df85b846b9126880000000000000000610500, proof 230 bytes, 9125 ms
health: ok=true; public decryption of a handle 99 blocks old took 2606 ms; this wallet has no balance handle, so user decryption was not checked
$ typecheck (package, root) and pnpm check:commits

> @float/core@0.1.0 typecheck D:\hack-scratch\bnb\build\wt-wp03\packages\core
> tsc -p tsconfig.json

root typecheck OK
checked 12 commits, 76 tracked files, 14 key files
check:commits OK
```

## WP-04: local mock stack and unit tests (2026-12-26)

Built: `test/` (Hardhat 3 with Zama's official plugin `@fhevm/hardhat-plugin-v3` 0.14.1, the versions Zama's Hardhat template resolves for `@fhevm/solidity` 0.14.9), `test/mocks/MockVToken.sol` (mock U and vU with adjustable rate, failure code and fee), 24 tests, `pnpm local`, CI job `test`. The fallback was not needed. No contract bug found. Nothing broadcast.

The tests deploy the bytecode in `contracts/out` (what `pnpm compile` produces), decrypt and prove with the mock stack's KMS signers, and settle against the real verifier contract of that stack (no stub). Three temporary mutations of `FloatPool.sol` were each caught: member count not lowered on take-back (1 failing), RateMoved check removed (1), pending join not cleared (9).

**Open, for the owner of `packages/core` (not changed here):** `createLocalZama` cannot encrypt against `pnpm local` ("... is not in the list of coprocessor signers"). The SDK's `hardhat` preset has another gateway domain than the stack of `@fhevm/host-contracts-cleartext` 0.14.1. Fix in `packages/core/src/local.ts`: add to the chain object
`gatewayChainId: 100733346448153, verifyingContractAddressDecryption: "0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721", verifyingContractAddressInputVerification: "0x6189F6c0c3E40B4a3c72ec86262295D78d845297"`.
With these three values, `@zama-fhe/sdk` 3.10.0 encrypt, join, user-decrypt, close, public decrypt, settle and claim all worked against `pnpm local`.

Notes: the plugin declares Node >=22.23.4; everything here ran on 22.17.0 (install warns only). Node 22.17 ignores the grep pattern Hardhat's runner passes, so `test/hh.mjs` hands `--grep` to Node as `--test-name-pattern`. `pnpm local` uses port 8545, also gives the wallets of `evidence/wallets.json` 10 local BNB, and the mock vToken's rate moves only through `setExchangeRate`. On Windows stop it by its listening PID. Known design limit, not a bug: `minMembers` counts addresses, so one person with several wallets (or zero-amount joins) can fill a round.

Acceptance, run fresh after rebasing on c87ecf4:

```
$ pnpm test
Running node:test tests

  open round
    ✔ close below three members reverts RoundHeld (512ms)
    ✔ take back lowers the member count: three join, two take back, close reverts RoundHeld(1,3) (746ms)
    ✔ take back pays a pending amount once: the second take back moves nothing (98ms)
    ✔ take back returns both a pending join and a pending exit, exactly (629ms)
    ✔ a member who joins again after a take back, twice, or also leaves is counted once (371ms)
    ✔ a join above the balance counts as zero (242ms)
    ✔ only the two wrappers can report a transfer to the pool: OnlyToken for anyone else

  paid once, never both
    ✔ a pending amount is claimed once; claim before settle, settle twice and rescue after settle revert WrongState (421ms)
    ✔ rescue only after the deadline: TooEarly before it, one payment after it, and no settle or claim (348ms)

  who can do and read what
    ✔ release can be called only by the pool, and the pool is set once, by the deployer
    ✔ only the member can user-decrypt a pending amount, round totals are never public and only the net is (414ms)
    ✔ sender and receiver can decrypt a payment, a third member cannot, and the pool is untouched (1474ms)
    ✔ breadcrumbs hold block numbers and kinds, survive the claim, and pool transfers never overwrite a payment (1229ms)
    ✔ cash out is a two-step unwrap with a proof, and the public counters record both directions (337ms)

  netted rounds
    ✔ supply round: Venus receives exactly the decrypted net, proven to the real KMS verifier (1428ms)
    ✔ netted round to a supply: only the difference between joins and the leaver reaches Venus (815ms)
    ✔ netted round to a redeem: only the excess of the leavers is redeemed from Venus (746ms)
    ✔ solvency: both wrappers and the pool cover what they owe after every round, before and after every claim (1455ms)
    ✔ settle needs a valid proof: wrong values, an empty proof and another round's proof are rejected (1214ms)
    ✔ settle happens only before the deadline: TooLate afterwards (908ms)
    ✔ RateMoved: settle refuses a Venus rate above the buffer and rescue returns the exact amounts (2567ms)
    ✔ RateMoved boundary: a rise equal to the buffer still settles and stays solvent (529ms)
    ✔ Venus paying less than the pinned rate reverts VenusShortfall, so members are never short (349ms)
    ✔ a Venus error code reverts settle with VenusError and the round can still be rescued (365ms)


24 passing (24 nodejs)

$ pnpm test -- --grep "RateMoved|take back"
6 passing (6 nodejs)
$ pnpm local
Local mock chain (31337) on http://127.0.0.1:8545
  pool       0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9
  dollars    0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0
  shares     0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9
  underlying 0x5FbDB2315678afecb367f032d93F642f64180aa3
  vToken     0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512
Ten test accounts, 1000 mock U each:
  0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266
  0x70997970C51812dc3A010C7d01b50e0d17dc79C8
  0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
  0x90F79bf6EB2c4f870365E785982E1f101E93b906
  0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65
  0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc
  0x976EA74026E726554dB657fA54763abd0C3a0aa9
  0x14dC79964da2C08b23698B3D3cc7Ca32193d9955
  0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f
  0xa0Ee7A142d267C1f36714E4a8F75612F20a79720
Written packages/core/deployments/31337.json. Ctrl+C to stop.
D:\hack-scratch\bnb\build\wt-wp04\test:
 ERR_PNPM_RECURSIVE_RUN_FIRST_FAIL  @float/test@0.1.0 local: `node ../contracts/compile.mjs && node hh.mjs run local.ts`
Exit status 1
(listening on 127.0.0.1:8545; stopped by PID afterwards)
```
## FIX-01: contract review findings before the freeze (2026-12-26)

Files: contracts/src (FloatPool, FloatWrapper, both interfaces), contracts/LIMITS.md (new), contracts/GAS.md, sim/sim.ts, packages/core/src/abi (generated).

- P1-1 fixed. FloatWrapper tracks what was really wrapped and `inferredTotalSupply()` returns that; one wrap is capped at 1,000,000 tokens except for the pool.
- P1-2 documented, no code fix exists: Venus needs the clear net, so the net is public before a refusal can happen. NatSpec on `close` and `rescue`, contracts/LIMITS.md item 1. The docs, app and keeper packages must carry it.
- P2-1 fixed: payments are a list. P2-2 fixed: `withdrawPending` reverts `NothingPending`. P2-3 fixed: every path that would strand money in the pool or the wrapper is refused.
- P2-4, P2-6 documented (NatSpec, LIMITS.md items 2 and 3): the contract cannot see an encrypted zero, and `close` is open to anyone by design.
- P2-5 deferred: anyone can fill Venus's cap with free U directly, so it cannot be closed here. The wrap cap slows it; revert and rescue are now a sim case.
- P2-7 documented (NatSpec, LIMITS.md item 5). A constructor argument would change the deploy flow for no gain on testnet; the deploy script must assert the links. ARCHITECTURE.md still says "one immutable pool address".
- P2-8 fixed: 23 -> 31 cases. The 23 earlier ones are kept; "take-back twice" now also requires the revert.

New cases on the contracts of e629882 (before; `pnpm sim`, failures and total):

```
FAIL  take-back twice pays nothing the second time
AssertionError [ERR_ASSERTION]: withdrawPending in simulated block 1 succeeded, expected revert NothingPending
FAIL  donation attack: 2^64 units of free U sent straight to the wrapper block neither wrap nor a net-redeem settle
AssertionError [ERR_ASSERTION]: wrap (make private) in simulated block 4 reverted: ERC7984TotalSupplyOverflow()
FAIL  one wrap is capped for everyone except the pool, whose settlements may be larger
AbiFunctionNotFoundError: Function "maxWrap" not found on ABI.
FAIL  a second payer, or a stranger's empty transfer, does not erase an earlier payment
AbiFunctionNotFoundError: Function "receivedCount" not found on ABI.
FAIL  a take-back that loses the race to close reverts NothingPending instead of succeeding silently
AssertionError [ERR_ASSERTION]: withdrawPending in simulated block 2 succeeded, expected revert NothingPending
FAIL  sending money to the pool without joining is refused on every path
AssertionError [ERR_ASSERTION]: confidentialTransfer in simulated block 1 succeeded, expected revert ERC7984InvalidReceiver
25 of 31 cases passed
```

The three new cases that pass before as well describe behaviour that is not changed: the Venus cap, and the two known limits.

After (`pnpm compile`, `pnpm sim --gas`; the eight new cases and the total):

```
OK FloatWrapper  runtime 12421 bytes
OK FloatPool  runtime 12726 bytes
PASS  donation attack: 2^64 units of free U sent straight to the wrapper block neither wrap nor a net-redeem settle  [10.2s]
        wrap works; round settled 239.698477 shares out; tracked supply 4569.995200 ignores the donation
PASS  one wrap is capped for everyone except the pool, whose settlements may be larger  [9.5s]
        cap 1000000.000000; the pool moved 2000290.000000 in and back out
PASS  a second payer, or a stranger's empty transfer, does not erase an earlier payment  [8.5s]
        three entries for Ben: Ana 79.9, Cy 10, a stranger's zero
PASS  a take-back that loses the race to close reverts NothingPending instead of succeeding silently  [0.4s]
        NothingPending(2)
PASS  sending money to the pool without joining is refused on every path  [7.4s]
PASS  a join above Venus's supply cap makes settle revert, and rescue returns everything  [13.1s]
        Error(market supply cap reached)
PASS  known limit: a refused round shows its net, so repeating the same amounts exposes a newcomer's amount  [0.6s]
        nets 410 and 550: the difference is Eli's 140
PASS  known limit: two empty wallets fill the three-member minimum, and the net is then one member's exact amount  [16.2s]
        net 123.456789 is Ana's amount

31 of 31 cases passed
```

Known gap: settling with a real proof of our own handles is still WP-05. The wrapper's cap and list make a wrap and a payment a little dearer (GAS.md).

### ABI changes after review

No existing function, event or struct changed its signature. Regenerated: packages/core/src/abi/wrapper.ts and pool.ts.

FloatWrapper, added:
- `maxWrap() view returns (uint256)`: 1,000,000,000,000 units (1,000,000 tokens, 6 decimals).
- `receivedCount(address account) view returns (uint256)`.
- `receivedAt(address account, uint256 index) view returns (uint64 blockNumber, address from, bytes32 amountHandle)`: oldest first; an index out of range reverts (Panic 0x32).
- `error WrapTooLarge(uint256 units, uint256 maxUnits)`.

FloatPool, added:
- `error NothingPending(uint256 round)`.

Behaviour:
- `withdrawPending()` reverts `NothingPending(currentRound)` when the caller has nothing in the open round (it used to succeed silently). WP-04: test/unit/members.test.ts "the second take back moves nothing" must expect this revert.
- `lastReceived(account)` returns the same as before (the newest payment, zeros if none), but a stranger can still put an encrypted zero on top. WP-03: `lastReceived()` in actions.ts should walk back from `receivedCount - 1` with `receivedAt` and skip entries that decrypt to zero.
- `confidentialTransfer` and `confidentialTransferFrom` (both overloads each), `unwrap(from, to, ...)` and `wrap(to, ...)` revert `ERC7984InvalidReceiver(to)` when `to` is the pool or the wrapper itself. Joining and leaving through `confidentialTransferAndCall` is unchanged; the pool may still wrap to itself.
- `wrap` reverts `WrapTooLarge` above `maxWrap()`, except for the pool.
- `inferredTotalSupply()` returns units wrapped and not yet paid out, no longer the underlying balance divided by the rate. Underlying sent by plain transfer is not counted.
- `settle` can also revert with Venus's plain `Error(string)` ("market supply cap reached"). This was already so; decode it as well as `VenusError(code)`.

FIX-01, after rebasing on WP-04 (4571c95): `pnpm test` gives 23 passing, 1 failing. **CI job `test` is red until this is changed** (test/ is WP-04's): test/unit/members.test.ts line 41, the second `withdrawPending`, must become `await f.reverts(ana, pool, "withdrawPending", [], "NothingPending", [1n])`, and the `again.logs` check goes. An earlier run of the same tree also failed two user-decrypt tests with `CleartextErrorStartTimestampInFuture`; they passed on the rerun, so the mock stack's clock makes them intermittent (cause not investigated).

## WP-20: web shell and e2e harness, with the revision 4 addendum (2026-12-26)

Built: `web/` (React, hash routes `/`, `/app`, `/replay`, `/selftest`; four signers; cast context; home with the proof line and trust line; two columns; rail; round panel; outsider panel; explorer card (`?tx=0x…` opens one); limits and proof links; capture and 390 px layouts) and `e2e/` (config, fixtures, shell specs). One fix outside ownership, as told by the orchestrator: `createLocalZama` now uses the gateway domain of `pnpm local` (commit bc24702). Nothing broadcast. The cross-origin shim is on by default (`?coi=0` switches it off).

Notes for later builders:
- Slots to fill: `web/src/features/{actions,balance,round,wallets,replay,safety,payments}/index.tsx`. `WorkedOut` currently says the bounds are not worked out yet.
- Helpers: `useSigner()` (app/signer.tsx), `useFloatActions()` (app/zama.ts), `recordActivity()` and `setOwnPending()` (app/stores.ts), `useOpenCard()` (app/card.tsx), `<SealedAmount/>`, `<Pending/>`, `<Who/>`.
- On a local chain a user decryption needs a recent block, or the mock verifier answers `CleartextErrorStartTimestampInFuture`. The app mines one first (app/zama.ts); tests using core directly must do the same.
- WP-23: `web/public/guest-wallets.json` is read as `[{ "address", "privateKey", "label" }]`.
- The injected-wallet fixture is `installInjectedWallet` in e2e/fixtures.ts (WP-05's inject file does not exist). It marks the wallet as previously connected, so the app reconnects on load.
- Test-only hooks in sessionStorage, each labelled on screen when used: `float.fixtureDeployment` (card), `float.fixtureRuns` (proof line).
- `init.sh` (root, not mine) still prints the self-test URL; the home page is at http://localhost:4173/.
- Bundled runs and names come from `evidence/runs/*.json` at build time (none yet), so the home cards are labelled example and illustration, and the proof line is not rendered.

Acceptance, run fresh on 2203faf:

```
$ pnpm build
✓ 2287 modules transformed.  ✓ built   (exit 0)
$ pnpm e2e --grep shell
  -  1 shell local: a real round shows in the panels and the settlement card   (needs the local chain)
  ok 2 home: headline and both cards with numbers
  ok 3 home: the proof line is built from a netted run and its round on chain
  ok 4 app: two columns, outsider panel, who can read what, limits
  ok 5 explorer card: a settlement is one Venus row and 3 internal moves
  ok 6 390 px: no horizontal scroll, the outsider view is a drawer
  ok 7 capture: nothing under the face cam, also after scrolling
  ok 8 signers: the test key and an injected wallet
  1 skipped, 7 passed
$ pnpm local   (other terminal)
$ VITE_FLOAT_CHAIN=local pnpm e2e --grep shell
  8 passed
$ pnpm --filter @float/core test      # pass 22, fail 0
$ pnpm check:commits                  # OK
```

Screenshots (team machine, outside the repo): `D:\hack-scratch\bnb\build\shots\wp20-home.png`, `wp20-app-local.png`, also `wp20-card-local.png`, `wp20-app97.png`, `wp20-phone.png`.

## WP-06: safety tests, sealed-totals proof, inference and reveal rules (2026-12-26)

### Repair of what FIX-01 left (commit 4348b0e, CI green)

- `test/unit/members.test.ts`: the second take-back expects `NothingPending`.
- Flaky user-decrypt tests: cause found and reproduced. The plugin dates a decryption permit at the wall clock less 3 s; the mock ACL compares that with the latest block. The deployment burst puts the chain about 30 s ahead, which hides it; when the last block is older than that lead plus 3 s (a busy machine, an idle chain) every user decryption is refused with `CleartextErrorStartTimestampInFuture`. `userDecrypt` in `test/lib/harness.ts` now takes the earlier of the two clocks. The "cannot decrypt" checks now also require the ACL's own refusal ("is not authorized to decrypt"), so a clock error can no longer pass for one.
- The same cause broke user decryption on `pnpm local` after about 30 s without a transaction. `test/local.ts` now mines a block every second.
- `lastReceived()` walks the payment list newest first and skips entries that decrypt to zero, at most 25 of them.

### CONTRACT DEFECT FOUND AND FIXED (commit "Pool: totalsOf view; keep encrypted totals readable by the pool only...")

C1 says a round's totals are allowed to the pool only. They were not when one member was the whole side of a round, which is the demo's netted round (Ben is the only leaver). Zama derives a handle from the operation and its operands, and `add(pending, amount)` and `add(total, amount)` had the same operands, so the total was the same handle as that member's pending amount and the member was allowed to decrypt it. No amount leaked (it was the member's own), but `readSealProof` would have shown "allowed to Ben". Fix: the totals add in the other order (two lines in `FloatPool.sol`). Seen failing before and passing after, on the mock stack and on live chain 97 state (new sim case "round totals are allowed to the pool only..."). Cost: a first join or leave on a side costs about 23,000 gas more.

### Built

`totalsOf` view; `test/safety/` (the seven stated titles, plus sealed totals and close() cost); two sim cases (33 in all); core `reveal.ts`, `inference.ts`, `acl.ts`, `exit.ts`, `times.ts` with tests, three step kinds; `docs/SAFETY.md`. Zama's ACL does answer "is this handle publicly decryptable": `isAllowedForDecryption(bytes32)`, with `persistAllowed(bytes32,address)` per address, so the on-screen text may say "checked on chain".

close() for 3, 5 and 10 members: 4,428,224 compute units, depth 2,138,096, 626,715 gas, the same for all three (limits 20,000,000 and 5,000,000).

### For the next packages

- Files touched beyond the ownership list: `test/hh.mjs` (runs `unit/` and `safety/`), `test/local.ts`, `test/lib/harness.ts`, `packages/core/package.json` (its `test` script now accepts `--grep`), `sim/`.
- `pnpm test` now takes about two and a half minutes, nearly all of it "claims never exceed holdings". `FLOAT_SEED=n` plays other sequences.
- The core tests start their own mock chain on a free port and need the `test/` package installed. CI does not run the core tests; adding `pnpm --filter @float/core test` to the `test` job is one line (ci.yml is not this package's file).
- `readPublicFacts().madePublic` counts private dollars only. A public exit unwraps on the share wrapper, so "was paid at least X" misses it: the caller should add `shares.publicOut(account)` at the Venus rate before calling `inferences`. WP-21 and `verify:run --observer` need this.
- `inferences` gives a house bound for an open or unsettled round too, in words and without numbers.
- `readSealProof` marks a side nobody used with `empty: true`.
- `actions().cashOutFinalize` cannot recognise a finished request (OpenZeppelin's `unwrapAmount` returns its argument); the contract then reverts `InvalidUnwrapRequest`, so nothing is lost. `publicExit` checks `unwrapRequester` instead.
- Not proven here: `publicExit` and `readSealProof` on a real chain 97 deployment (needs gas), and the rescue on the main pool (WP-12).

Acceptance, run fresh after rebasing on 34ee283:

```
$ pnpm compile
OK FloatWrapper  runtime 12421 bytes
OK FloatPool  runtime 12783 bytes
$ pnpm sim --gas   (33 PASS, 0 FAIL; the two new cases and the total)
PASS  round totals are allowed to the pool only and never public, even when one member is a whole side  [2.3s]
        asked Zama's access control list; only the net 220.002501 is public
PASS  close costs the same gas for 3, 5 and 10 members  [65.1s]
        3 members 626,715; 5 members 626,715; 10 members 626,715
33 of 33 cases passed
exit=0
$ pnpm test -- --grep "safety"
Running node:test tests
      200 sequences, seed 1: leave 650, take back 101, leave with everything 227, join 631, close 222, rate moves before settle 118, VenusShortfall 17, rescue 159, pay 250, rate moves 135, settle: redeem 118, claim 555, settle: supply 55, RateMoved 32
  safety
    ✔ claims never exceed holdings (113098ms)
    ✔ rounding favours the pool as a whole (2826ms)
    ✔ join above balance moves zero and the round still settles (381ms)
  safety
    ✔ Venus refuses the supply: settle reverts VenusError, nothing moves, rescue after the deadline returns exact amounts (484ms)
    ✔ Venus refuses the redeem: settle reverts VenusError, nothing moves, rescue after the deadline returns exact amounts (729ms)
    ✔ no owner: the pool has no owner, no pause, no upgrade path, and release reverts for every caller but the pool (356ms)
    ✔ two seats work out the third (374ms)
      close, 3 members, all join: 4428224 compute units, depth 2138096
      close, 3 members, one leaves: 4428160 compute units, depth 2138064
      close, 5 members, all join: 4428224 compute units, depth 2138096
      close, 5 members, one leaves: 4428160 compute units, depth 2138064
      close, 10 members, all join: 4428224 compute units, depth 2138096
      close, 10 members, one leaves: 4428160 compute units, depth 2138064
    ✔ close costs the same for 3, 5 and 10 members (3987ms)
  safety: sealed totals
    ✔ round totals are allowed to the pool only and never public, also with a single member on one side (750ms)
9 passing (9 nodejs)
exit=0
$ pnpm test
33 passing (33 nodejs)
exit=0
$ FLOAT_SEED=2 pnpm test -- --grep "claims never"
      200 sequences, seed 2: join 646, leave 675, rate moves 129, take back 109, pay 241, leave with everything 228, close 225, rate moves before settle 104, settle: redeem 121, claim 600, settle: supply 65, RateMoved 24, rescue 132, VenusShortfall 15
    ✔ claims never exceed holdings (116603ms)
1 passing (1 nodejs)
exit=0
$ pnpm --filter @float/core test -- --grep "revealRisk|inferences|readSealProof|publicExit|recentRoundTimes"
        ok 1 - recentRoundTimes is all zero before the first round
        ok 2 - readSealProof while the round is open: joins sealed, no exits, no net yet
        ok 3 - readSealProof after close: both totals not publicly decryptable, the net publicly decryptable
        ok 4 - recentRoundTimes counts settled and unsettled rounds from chain time
        ok 5 - publicExit: a lone holder turns part of the share, then the rest, into public dollars
        ok 6 - publicExit: a code returned by Venus is an error, not a silent success
    ok 1 - readSealProof, recentRoundTimes and publicExit
ok 1 - on the local mock chain
ok 3 - revealRisk: all 80 of 80 with nothing made private is everythingYouWerePaid and suggests a part; 30 is fine
ok 4 - revealRisk: an amount equal to the last payment, exit or join is flagged, others are not
ok 5 - inferences: made nothing private and 30 public gives 'was paid at least 30'
ok 6 - inferences: a member knows the others' sum, and N-1 seats know the last amount
ok 7 - inferences: two house joins put a visitor between net minus 180 and net minus 40
ok 8 - inferences: the house bound contains the true amount for every mix of joins and leaves
ok 9 - publicExit steps are evidence step kinds
# pass 15
# fail 0
exit=0
$ pnpm --filter @float/core test
# pass 36
# fail 0
exit=0
$ pnpm local, then VITE_FLOAT_CHAIN=local pnpm e2e --grep shell
  8 passed (38.2s)
exit=0
$ pnpm check:commits
check:commits OK
```

## FIX-02: the five P2 findings of contract review 2 (wording before the freeze)

N1 round totals: "never public" replaced by the exact statement (the pool never allows or publishes a total; a member alone on a side can publish it, which is its own amount) in IFloatPool and FloatPool comments, SAFETY.md, LIMITS.md 8; shown on live chain 97 state by a new sim case with contracts/src/testing/LoneMember.sol. N2 public names, blocks and wrapped amounts: SAFETY.md bullet, LIMITS.md 9. N3 "18 million wraps". N4 limit of 25 stated in LIMITS.md 6. N5 private transfers in LIMITS.md 7.

For web/ (not done here): explain a public total on a one-member side in the seal panel instead of an alarm; suggest not joining with the whole wrapped amount; refuse known Float, U and Venus addresses in the pay form. Test titles under test/ still say "never public" (not this package's files).

```
$ pnpm compile
OK FloatWrapper  runtime 12421 bytes
OK FloatPool  runtime 12783 bytes
$ node fix2-bytecode.cjs   (origin/main sources against these, same compiler input)
FloatWrapper code without metadata identical: true | with metadata identical: false | ABI identical: true
FloatPool code without metadata identical: true | with metadata identical: false | ABI identical: true
$ pnpm sim
PASS  round totals are allowed to the pool only and the pool publishes none, even when one member is a whole side  [2.1s]
PASS  a contract that is a side's only member can publish that total, which is its own amount  [0.9s]
34 of 34 cases passed
$ pnpm test
33 passing (33 nodejs)
exit=0
```
## WP-22: replay (2026-12-26)

Built: `/replay` (`web/src/features/replay/`): run list, one step at a time with Public and Hidden columns, a tick from `verifyRun` per step ("not re-checked" without a receipt, a failure mark only on a contradiction), inline explorer cards read with the run's own deployment, the amounts-we-chose toggle with the sum check and the netted line, the observer view (`inferences` over public reads, public exits counted), the technical panel (the difference sentence, live `readSealProof`, three-row table). `web/scripts/copy-evidence.mjs` now fails the build on a file in `evidence/runs/` that is not a real run (the site already bundles that folder). No new dependency. Nothing broadcast.

**Fixtures.** No real run exists yet. The only run the tests play is invented: `e2e/fixtures/replay/netted.json`, marked `simulated: true` so `validateRun`, the site bundle, `verify:run` and the prebuild all refuse it as a run. It reaches the page only through `sessionStorage["float.replayFixtures"]`, set by the spec, and is then labelled "Fixture, not a real run" (sticky banner, run list, heading "Replay a test fixture", ticks worded "test stub (fixture)", every card and seal check; no BscScan link). With no recorded run, "Watch a real round" opens a page that says there is nothing to replay. The fixture tests prove the page's logic against a stubbed RPC, not anything about the chain.

Acceptance, run fresh after rebasing on 806fe8a (`pnpm build`, then `vite preview --port 4322` because 4173 was in use by another builder, then `FLOAT_SITE_URL=http://localhost:4322/ pnpm e2e --grep replay`):

```
evidence/runs: 0 recorded runs bundled with the site
    Running 10 tests using 1 worker
    
      ok  1 specs\replay.spec.ts:120:3 › replay › replay fixtures are not run files and are not presented without the test hook (673ms)
      ok  2 specs\replay.spec.ts:132:3 › replay › replay: ticks when the RPC agrees, and the fixture label is on screen (703ms)
      ok  3 specs\replay.spec.ts:154:3 › replay › replay: no receipt is not re-checked, never a failure (471ms)
      ok  4 specs\replay.spec.ts:161:3 › replay › replay: a failure mark only where the receipt contradicts the file (637ms)
      ok  5 specs\replay.spec.ts:169:3 › replay › replay: the amounts we chose are behind a toggle and sum to the public net (741ms)
      ok  6 specs\replay.spec.ts:181:3 › replay › replay: amounts that do not add up are said so (641ms)
      ok  7 specs\replay.spec.ts:188:3 › replay › replay: observer view and technical panel (1.0s)
      ok  8 specs\replay.spec.ts:204:3 › replay › replay: phone width and the capture layout (902ms)
      -   9 specs\replay.spec.ts:222:5 › replay › replay: the real run proof-01 is confirmed by the chain
      -  10 specs\replay.spec.ts:222:5 › replay › replay: the real run netted-01 is confirmed by the chain
    
      2 skipped
      8 passed (15.1s)
```

Second line of the acceptance ("after WP-12: the same spec passes against proof-01 and netted-01 on the real RPC"): NOT RUN, the two files do not exist; those two tests skip until they do. An earlier run of `pnpm e2e --grep "replay|shell"` on the same code: 15 passed, 3 skipped. `pnpm check:commits` OK. Screenshots (team machine): `D:\hack-scratch\bnb\build\shots\wp22-{no-runs,ticks,amounts,contradiction,observer,phone,capture}.png`.

Gaps for later packages:
- `verifyRun` (core) does not compare the recorded `block` with the receipt, and has no wrap-amount check, though C4 lists both. The replay shows what `verifyRun` decides, so both gaps apply here.
- Run files: keys in `public` ending in `DollarUnits` are shown as U; other keys are shown as written. `hidden` entries are short names of what is hidden ("amount joined").
- The replay has its own delta table and inline card; `components/ExplorerCard` reads the main deployment only and WP-21 writes its own table. WP-24 may share them.
## WP-23: keeper, house members, guests, actors, staging (2026-12-26)

Built: `keeper/` (C7 pass and CLI, house members, guest top-ups with the daily cap, hosted stop and start, persistent-wallet guard, unit tests, `acceptance.ts`), `scripts/guests.ts`, `scripts/demo-stage.ts`, `scripts/demo-actors.ts`, `.github/workflows/keeper.yml` (off). Nothing broadcast to a public chain. No new dependency.

How to run on the mock chain: `pnpm local`, then `VITE_FLOAT_CHAIN=local` before `pnpm keeper`, `demo:stage`, `demo:actors`, `guests` (or `--local`). `FLOAT_LOCAL_RPC` points them at a second node on another port (this run used 8547 because WP-21's node held 8546).

Choices for later packages:
- `demo:stage` needs `--fresh` or `--resume`. `--resume` without an approved hosted keeper starts a detached local `keeper --loop --house` that stays running; the next `--fresh` stops it. Its pid and log are in FLOAT_KEYS_DIR (`keeper-local-<chain>.*`).
- `stage.json` (C5) carries extra fields `chainId`, `pool`, `cast`, `keys`; a per-chain copy `stage-<chain>.json` is what the scripts read back.
- The retiring round also empties the house wallets, and makes up three members with 1.00 joins of house1, house2, keeper or deployer. Never Ben, Fay, Gus or Hal.
- `demo:actors --skip ana|ben|cy|dee|close`; skipping ana or ben leaves the round open.
- The guests file is written to FLOAT_KEYS_DIR/guests/ (not published). The site reads web/public/guest-wallets.json, which appears only with `pnpm guests --publish`.
- `rate:log` (WP-10) does not exist yet: staging reads the total in Venus with `readPool`, and the keeper logs it hourly.

Switched off until approved:
- Hosted keeper: `gh secret set KEEPER_KEY`, `HOUSE1_KEY`, `HOUSE2_KEY` (each the 0x key), `gh variable set KEEPER_APPROVED --body true`, `gh workflow enable keeper.yml`, `gh workflow run keeper.yml`. Needs deployments/97.json on main and gas on keeper, house1, house2. The stop and start through `gh` are tested with a fake only.
- Guest keys: `FLOAT_GUESTS_APPROVED=1 pnpm guests --publish`, commit the file, push.

Known gaps: nothing here has run on chain 97. Visitors who never leave raise our total in Venus by their joins; at 1,100 U staging refuses. `keeper/test` and `acceptance.ts` are not in CI (ci.yml is not this package's file).

Acceptance on the local mock chain:

```
$ pnpm keeper --loop --house          (other terminal)
$ VITE_FLOAT_CHAIN=local tsx keeper/acceptance.ts
PASS open round shows two house members: 0.0 s (limit 30 s)
visitor 0xE6a2b78bA07e62C983F0747cd42d102d0611E4Ee joined round 1 with 4 transactions sent
PASS round 1 closed, settled and claimed: 24.7 s (limit 90 s)
PASS next open round back at two house members: 0.5 s (limit 30 s)
PASS the visitor sent nothing after joining (nonce still 4)
$ pnpm demo:actors visitor
claimed: round 2 closed, settled and claimed 32 s after the join
$ pnpm demo:stage --fresh             (with a Fay, Gus, Hal round seeded first; run twice)
before the staged round: open round 5 has 0 members; ours in Venus 801.00 U
staged round 5 settled: 550.00 U supplied to Venus
cy: joined 100 in round 6 (1 of 3)
Fay's balance unchanged: 498.84 pool shares
written D:\hack-scratch\bnb\keys\stage.json          exit=0
before the staged round: open round 7 has 0 members; ours in Venus 800.02 U
staged round 7 settled: 550.00 U supplied to Venus
Fay's balance unchanged: 498.84 pool shares          exit=0
$ pnpm demo:actors netted
round 8 settled: 220.00 U supplied to Venus
$ pnpm demo:actors refusal
close refused: 1 of 3 members
dee: took it back
$ pnpm demo:stage --resume
started a local house keeper (process 24056); it keeps running after this command
house seated
$ pnpm guests ; pnpm keeper --once --no-house --guests ; pnpm guests --status
5 new keys; wallets file written beside the keys, NOT published
Guest 1..5: 0.002000 tBNB, 300.00 private dollars each
$ pnpm guests --publish
publishing the guest keys needs the human's yes ...   exit=1
$ KEEPER_PAUSED=1 pnpm keeper --once --house
paused: KEEPER_PAUSED is set, nothing sent
$ (a closed round left past its deadline, clock advanced) one pass
round 12: 0 members still pending after the pass
$ node --import tsx --test keeper/test/keeper.test.ts
# pass 6  # fail 0
$ tsc -p tsconfig.json                  exit 0
```

WP-23, re-run after rebasing on e8927f2 (fresh mock chain): `keeper/acceptance.ts` 4 passes (round settled and claimed in 29.0 s); `demo:actors visitor` 38 s; `demo:stage --fresh` twice exit 0 (550.00 U staged, open round empty before it, 201 U and under in Venus; no Fay round seeded this time); `demo:actors netted` 220.00 U; `refusal` 1 of 3; `demo:stage --resume` "house seated".

## WP-21: web actions (2026-12-26)

Built: `web/src/features/{actions,balance,round,wallets,safety,payments}` and `e2e/specs/actions.spec.ts`. Get dollars, add to the pool, pay, leave, take back, close (or the held banner), finish or rescue a round, leave alone in public, cash out with the reveal guard, own balance and position, payments with CSV, worked-out block, failure card, round times, slow-network message, technical details. Local mock chain only; nothing broadcast. From the contract review: the round says who can make a total public, joining with the whole wrapped amount is refused (the rest of it is warned about), and the pay form refuses the pool, wrappers, U, vU and the empty address.

Notes for later builders:
- The app finishes a round with its own `features/round/finish.ts`, not core `finishRound`: it works on one round id, stops asking when somebody else settles, and never closes the next round by accident.
- Test ids beyond C6: `cash-out-amount`, `cash-out-refused`, `cashed-out`, `leave-public-warning`, `leave-public-confirm`, `pay-refused`, `leave-refused`, `add-refused`, `added`, `whole-amount-warning`, `totals-note`, `action-error`, `unfinished`, `finish-exit`, `position-value`.
- `cash-out` opens the form and `cash-out-confirm` sends; a flagged amount needs `cash-out-confirm` twice. `own-pending`, `leave-public` and `finish-round` can be on screen twice, so scope them to a panel.
- Own payments, joins and a half-finished cash-out are in local storage, so on another device the reveal guard does not know the last join or exit (the "everything you were paid" and "last payment" rules still work there).
- The mock chain's clock runs ahead of the wall clock (ten minutes after a few hundred transactions). The slow message uses the chain's clock.
- Set `FLOAT_SITE_URL` to a preview on your own port to avoid 4173. `FLOAT_SHOTS_DIR` makes the spec write its screenshots.

Seams in files of WP-20, not changed here (for WP-24):
- `components/RoundPanel.tsx` says "only you can read this" beside your own amount. With both house wallets seated we can work it out, so it should go. The same file and `DecryptTable.tsx` say the totals are "never decrypted" by anybody; a side's only member can open that side's total (contracts/LIMITS.md item 8). The note under each round says so.
- `useRound` keeps the previous round's data, so right after a close the same round is briefly on screen twice.
- `Public` in the outsider panel counts cash-outs only, not public exits. The worked-out block counts both.

Not covered: nothing ran on chain 97 (no deployment; WP-24). The three wallet-chooser buttons are not clicked by any test; the signers behind the test key and an injected wallet are. The delta table has no Ghostlend row (not verified). Usual waits on chain 97 come from recent rounds; only the 8 s for encryption is written down.

During development one e2e run each failed on a round shown twice (test now reads the settled panel) and on a chain read made too early (now polled); the last two full runs passed 12 of 12.

Acceptance, run fresh after rebasing on 37582dc (WP-22 and WP-23 merged), with `pnpm local` running in another terminal and the site on a private preview port:

```
rebase exit=0 on 84101d2
install exit=0
pnpm build exit=0
$ VITE_FLOAT_CHAIN=local FLOAT_SITE_URL=http://localhost:4187/ pnpm e2e --grep "actions"
  ok  1 actions › a fresh key goes the whole way with two house wallets and nobody else (7.9s)
  ok  2 actions › the whole way through an injected wallet (6.2s)
  ok  3 actions › own pending: your row is opened, too much is refused before sending (4.3s)
  ok  4 actions › cash out: the warning, both steps, and public dollars arrive (2.6s)
  ok  5 actions › reveal guard: Ben is stopped from giving his pay away (4.5s)
  ok  6 actions › public exit: a lone leaver needs nobody (5.6s)
  ok  7 actions › house truth: the page says what we can work out (5.0s)
  ok  8 actions › slow state: the message and the rescue time after two minutes, and a refresh resumes (2.1m)
  ok  9 actions › my payments: the list and the CSV (2.7s)
  ok 10 actions › found tx: a payment and a settlement this wallet did not send (2.2s)
  ok 11 actions › moved versus seen: only for amounts we disclosed that match the chain (1.4s)
  ok 12 actions › 390 px and capture: the forms fit (2.0s)
  12 passed (2.9m)
exit=0
pnpm build exit=0
$ VITE_FLOAT_CHAIN= FLOAT_SITE_URL=http://localhost:4187/ pnpm e2e --grep "shell|replay"
  ok  1 replay › replay fixtures are not run files and are not presented without the test hook (390ms)
  ok  2 replay › replay: ticks when the RPC agrees, and the fixture label is on screen (374ms)
  ok  3 replay › replay: no receipt is not re-checked, never a failure (345ms)
  ok  4 replay › replay: a failure mark only where the receipt contradicts the file (334ms)
  ok  5 replay › replay: the amounts we chose are behind a toggle and sum to the public net (360ms)
  ok  6 replay › replay: amounts that do not add up are said so (325ms)
  ok  7 replay › replay: observer view and technical panel (572ms)
  ok  8 replay › replay: phone width and the capture layout (614ms)
  -   9 replay › replay: the real run proof-01 is confirmed by the chain
  -  10 replay › replay: the real run netted-01 is confirmed by the chain
  -  11 shell local: a real round shows in the panels and the settlement card
  ok 12 shell › home: headline and both cards with numbers (1.1s)
  ok 13 shell › home: the proof line is built from a netted run and its round on chain (266ms)
  ok 14 shell › app: two columns, outsider panel, who can read what, limits (283ms)
  ok 15 shell › explorer card: a settlement is one Venus row and 3 internal moves (430ms)
  ok 16 shell › 390 px: no horizontal scroll, the outsider view is a drawer (1.6s)
  ok 17 shell › capture: nothing under the face cam, also after scrolling (2.8s)
  ok 18 shell › signers: the test key and an injected wallet (574ms)
  3 skipped
  15 passed (17.1s)
exit=0
$ pnpm check:commits
check:commits OK
```

Screenshots (team machine, outside the repo): `D:\hack-scratch\bnb\build\shots\wp21-whole-way.png`, `wp21-reveal-warning.png`, `wp21-round-held.png`, `wp21-house-truth.png`, `wp21-slow-state.png`, `wp21-phone.png`.

## FIX-QA1-WEB (QA round 1 findings on screen)

Fixed in web/, e2e/ and two reads in packages/core: P0-1 to P0-4, P1-1, P1-2, P1-5, P1-8, P2-1 to P2-6, P2-9, P2-11. No contract or ABI change.

- Interest is shown only when every pool share the wallet holds is explained, to the unit, by joins this browser knows (or we disclosed).
- The "300 in, 80 out" caption adds up what the wallets used in this browser decrypted, plus amounts we disclosed. It needs every member, the net on chain and an unopened pair of totals. For the video, Ana and Ben must be two tabs of one browser context (they share local storage); two contexts show no caption.
- `readRound` has a `rescued` flag, and core `finishRound` no longer stops for good at a rescued round.
- P2-9: 239.99 is right (each join and leave costs about 0.002%). The page explains it; the script's 240.00 has to change.

The nine tests in e2e/specs/truth.spec.ts were also run against the web build from before these fixes: 9 failed, each on a reported fault. Known gaps: all of this ran on the local mock chain only; nothing was sent to a public chain. `scripts/demo-stage.ts` `retire()` still refuses to stage while the previous round is "closed", which a rescued round is forever until another round follows it (not this package's file).

Private mock chain on port 8645 and preview on 4197, fresh chain and builds:

```
$ npx tsc (web, core, e2e)
web exit=0
packages/core exit=0
e2e exit=0
# tests 36
# pass 36
# fail 0
pnpm build (local) exit=0
pnpm e2e (local build) exit=0
  ok  1 specs\actions.spec.ts:49:3 › actions › a fresh key goes the whole way with two house wallets and nobody else (8.6s)
  ok  2 specs\actions.spec.ts:55:3 › actions › the whole way through an injected wallet (5.5s)
  ok  3 specs\actions.spec.ts:60:3 › actions › own pending: your row is opened, too much is refused before sending (4.5s)
  ok  4 specs\actions.spec.ts:98:3 › actions › cash out: the warning, both steps, and public dollars arrive (2.5s)
  ok  5 specs\actions.spec.ts:116:3 › actions › reveal guard: Ben is stopped from giving his pay away (4.4s)
  ok  6 specs\actions.spec.ts:148:3 › actions › public exit: a lone leaver needs nobody (6.4s)
  ok  7 specs\actions.spec.ts:191:3 › actions › house truth: the page says what we can work out (5.4s)
  ok  8 specs\actions.spec.ts:214:3 › actions › slow state: the message and the rescue time after two minutes, and a refresh resumes (2.1m)
  ok  9 specs\actions.spec.ts:246:3 › actions › my payments: the list and the CSV (3.2s)
  ok 10 specs\actions.spec.ts:265:3 › actions › found tx: a payment and a settlement this wallet did not send (2.7s)
  ok 11 specs\actions.spec.ts:290:3 › actions › moved versus seen: only for amounts we disclosed that match the chain (1.8s)
  ok 12 specs\actions.spec.ts:308:3 › actions › 390 px and capture: the forms fit (2.3s)
  ok 23 specs\shell-local.spec.ts:16:1 › shell local: a real round shows in the panels and the settlement card (2.8s)
  ok 24 specs\shell.spec.ts:55:3 › shell › home: headline and both cards with numbers (371ms)
  ok 25 specs\shell.spec.ts:75:3 › shell › home: the proof line is built from a netted run and its round on chain (349ms)
  ok 26 specs\shell.spec.ts:105:3 › shell › app: two columns, outsider panel, who can read what, limits (711ms)
  ok 27 specs\shell.spec.ts:121:3 › shell › explorer card: a settlement is one Venus row and 3 internal moves (1.1s)
  ok 28 specs\shell.spec.ts:134:3 › shell › 390 px: no horizontal scroll, the outsider view is a drawer (1.6s)
  ok 29 specs\shell.spec.ts:153:3 › shell › capture: nothing under the face cam, also after scrolling (2.5s)
  ok 30 specs\shell.spec.ts:167:3 › shell › no page error where service workers are blocked, as they are in this browser (849ms)
  ok 31 specs\shell.spec.ts:176:3 › shell › signers: no wallet in this browser is said in plain words (615ms)
  ok 32 specs\shell.spec.ts:182:3 › shell › signers: a wallet on another network gets a way on (1.7s)
  ok 33 specs\shell.spec.ts:201:3 › shell › the chain does not answer: the page says so (16.4s)
  ok 34 specs\shell.spec.ts:209:3 › shell › signers: the test key and an injected wallet (1.0s)
  ok 35 specs\truth.spec.ts:20:3 › truth › P0-1: money you were paid is never shown as interest (5.4s)
  ok 36 specs\truth.spec.ts:36:3 › truth › P0-1: a join from outside this browser is not interest either, unless we disclosed it (5.8s)
  ok 37 specs\truth.spec.ts:60:3 › truth › P0-2: 'all wallets are ours' only while no other wallet is on screen (1.6s)
  ok 38 specs\truth.spec.ts:81:3 › truth › P0-3, P0-4, P2-5: no 'only you', no 'never decrypted', and the join note goes when the money does (5.2s)
  ok 39 specs\truth.spec.ts:102:3 › truth › P1-2: the caption appears on a round made in the page, from this browser's own wallets (10.5s)
  ok 40 specs\truth.spec.ts:143:3 › truth › P1-5: with a slow connection a round that closes is never shown twice (5.5s)
  ok 41 specs\truth.spec.ts:171:3 › truth › P2-1: a wallet short of gas is told so (909ms)
  ok 42 specs\truth.spec.ts:178:3 › truth › P2-4: an amount or address the form refuses is explained (1.6s)
  ok 43 specs\truth.spec.ts:198:3 › truth › P1-1: a rescued round says so and offers no button (7.4s)
  10 skipped
  33 passed (4.3m)
pnpm build (chain 97) exit=0
pnpm e2e (chain 97 build) exit=0
  ok 13 specs\replay.spec.ts:120:3 › replay › replay fixtures are not run files and are not presented without the test hook (386ms)
  ok 14 specs\replay.spec.ts:132:3 › replay › replay: ticks when the RPC agrees, and the fixture label is on screen (375ms)
  ok 15 specs\replay.spec.ts:154:3 › replay › replay: no receipt is not re-checked, never a failure (365ms)
  ok 16 specs\replay.spec.ts:161:3 › replay › replay: a failure mark only where the receipt contradicts the file (331ms)
  ok 17 specs\replay.spec.ts:169:3 › replay › replay: the amounts we chose are behind a toggle and sum to the public net (380ms)
  ok 18 specs\replay.spec.ts:181:3 › replay › replay: amounts that do not add up are said so (351ms)
  ok 19 specs\replay.spec.ts:188:3 › replay › replay: observer view and technical panel (576ms)
  ok 20 specs\replay.spec.ts:204:3 › replay › replay: phone width and the capture layout (747ms)
  ok 24 specs\shell.spec.ts:55:3 › shell › home: headline and both cards with numbers (1.2s)
  ok 25 specs\shell.spec.ts:75:3 › shell › home: the proof line is built from a netted run and its round on chain (299ms)
  ok 26 specs\shell.spec.ts:105:3 › shell › app: two columns, outsider panel, who can read what, limits (289ms)
  ok 27 specs\shell.spec.ts:121:3 › shell › explorer card: a settlement is one Venus row and 3 internal moves (417ms)
  ok 28 specs\shell.spec.ts:134:3 › shell › 390 px: no horizontal scroll, the outsider view is a drawer (1.5s)
  ok 29 specs\shell.spec.ts:153:3 › shell › capture: nothing under the face cam, also after scrolling (2.8s)
  ok 30 specs\shell.spec.ts:167:3 › shell › no page error where service workers are blocked, as they are in this browser (1.5s)
  ok 31 specs\shell.spec.ts:176:3 › shell › signers: no wallet in this browser is said in plain words (301ms)
  ok 32 specs\shell.spec.ts:182:3 › shell › signers: a wallet on another network gets a way on (1.4s)
  ok 33 specs\shell.spec.ts:201:3 › shell › the chain does not answer: the page says so (8.4s)
  ok 34 specs\shell.spec.ts:209:3 › shell › signers: the test key and an injected wallet (611ms)
  24 skipped
  19 passed (29.0s)
check:commits OK
```
## PREP-97: the eleven real-chain scripts, written and rehearsed without gas (2026-12-26)

Built: `health`, `first-proofs` (also `--browser`, `--delegate`), `deploy:testnet`, `verify:contracts`, `proof`, `verify:run` (also `--observer`), `plain`, `position`, `rate:log`, `scenario`, `capture`. Files: `scripts/*.ts` of those names, `scripts/lib/`, `scripts/spike/`, `scripts/test/`, one line in `evidence/rate-log.jsonl`. No file of another package was changed; `package.json` already had the right entries.

How they run: no flag = chain 97, prints the expected gas per wallet, refuses when the deployer is short; `--dry-run` = the same check, sends nothing; `--local` = the whole flow on the mock chain, output in `out/local-mock/` (git-ignored). Every configured RPC is asked for its chain id first; 56 is refused by name. Failed or half-finished runs go to `out/failed/`, never to `evidence/runs/`.

**No transaction was sent to any public chain in this package.**

Proven on the local mock chain (31337; mock encryption, mock market):
- `first-proofs`: 42 decrypted both ways; spike round of 100 + 60 + 40 settled 200 U; three balances within 0.01; `--browser` read 100.00 with a session key and with an injected wallet.
- `deploy` (main and rescue-demo; 13 links read back), `verify-contracts` (compares code on chain with this build; submits nothing), `proof-round`, `plain-venus`, all seven scenarios, `position`, `health`, `rate-log`.
- `verify-run --observer` ok on all nine local runs. The redeem run needed a local-only allowance: the mock burns redeemed vU to the zero address, core's check expects it at the market's address.
- `scenario held` finds its deliberately reverted close by searching the last blocks, because Hardhat answers with an error instead of the hash. That path is local only.
- `capture`: two full rehearsals after `demo:stage --fresh`, with throwaway keys: nine clips, nine screenshots, nothing under the face cam, `demo-cut.mp4` 120.7 s. BscScan shots, the replay, the A7 position card and Eli's inset were empty, since no real run exists.

Run read-only on chain 97: `health` ok (public decryption 3,592 ms; user decryption not checked: no wallet of ours holds a balance handle); `rate-log` ok (2.56% a year, one line recorded); `position fay` and `verify-contracts` stop with "no main deployment on chain 97 yet"; `verify-run` has no real run to check. `deploy --purpose main` was once started on 97 without `--dry-run` while the deployer was empty: it sent nothing, and its captured output ends before any refusal line. The refusal is proven by the test below, not by that run.

`node --import tsx --test scripts/test/*.test.ts`: 12 passed, 0 failed. They include every script against a fake RPC that says 56 (default mode and `--local`: exit 1, "REFUSED", only `eth_chainId` asked), a 56 fallback behind a 97 RPC, and `first-proofs` with an empty deployer on 97 (gas table printed, nothing sent). CI does not run these tests: the workflow belongs to another package.

Unproven until gas arrives:
- the proof bytes of a real Zama public decryption accepted by `settle` (contract C1), on the spike and on the frozen pool;
- a real user decryption of our own ciphertext, in Node and in a browser; delegated decryption is only typechecked and gives no answer locally;
- publishing the source on Sourcify (its chain list includes 97; nothing was submitted) and on BscScan (needs `ETHERSCAN_API_KEY`);
- Venus's real supply and redeem through the pool, including where a real redeem moves vU, which `verify:run` checks on `redeem-01`;
- gas on chain 97 (the table is an estimate), waits, BscScan's bot check in `capture`.

## FIX-QA1-OPS: QA round 1 findings outside the web and e2e (2026-12-26)

Built: P1-4 staging guard counts only our own positions that staging does not retire (persistent and visitor keys), before anything is stopped; P1-6 README quick start, with `tools/local-keys.mjs` for stand-in keeper wallets on the local chain; P1-7 `verifyRun` compares the block, the wrap amount and the wrap rule; P2-7 two test titles; P2-8 core and keeper tests in the CI test job; P2-10 keeper log ignored. Local mock chain only; nothing broadcast.

Runs on a fresh clone (D:), rebased on ec4bdd4:

```
pnpm install / compile / sim          exit 0 (sim 34 of 34, before the rebase; contracts unchanged since)
pnpm test                             33 passing
pnpm --filter @float/core test        37 pass, 0 fail
keeper tests                          6 pass, 0 fail
scripts/test/*.test.ts                12 pass, 0 fail
tsc -p tsconfig.json, check:commits   exit 0, OK
VITE_FLOAT_CHAIN=local pnpm e2e       33 passed, 10 skipped
pnpm e2e --grep "shell|replay" (97)   15 passed, 3 skipped (before the rebase)
demo:stage --fresh with 1,200 U of strangers in the pool          exit 0, "ours left in Venus 0.00 U"
demo:stage --resume                                               "house seated"
demo:stage --fresh with 1,300 U in a persistent wallet of ours    exit 1, "nothing changed", stage.json untouched
README member action in a browser: joined 100, round settled, balance shown
verifyRun on a real local wrap (block 985): true file passes; "block 1" fails; "5 U" fails
```

For the next builder: the replay page calls `verifyRun` with one step at a time, so there it checks the block and the stated amount, but not the rule across wallets (equal wraps, non-joiners); `pnpm verify:run` passes the whole run and checks everything. On Windows, stopping the shell that runs `pnpm keeper` can leave the node process running: stop it by its process id.

## FOLLOWUP-1: staging after a rescue, script tests in CI, the sim flake, local house labels, capture as two tabs

Local mock chain and read-only simulation only; nothing broadcast.

1. `demo:stage` no longer refuses after a rescued round (`closed` with `rescued`). `scripts/test/stage.test.ts` starts its own mock chain, rescues a round and stages; against the old script it fails with "round 1 is closed but not settled".
2. CI `test` job runs `scripts/test/*.test.ts`. The chain-56 refusals now run four at a time (about 4 minutes one after another on this machine).
3. Sim flake. The case is "one wrap is capped...": it supplies about 2,000,290 U and needs that much room under Venus's supply cap on the live market (cap 20,000,000 U, shared by everyone on chain 97). With the room set to 1,000,000 U it fails with the reported `settle (supply) ... Error(market supply cap reached)`. What reduced the room during the failing run is not known: 11,888 U was supplied when checked, and the public RPC serves no old state, which also rules out pinning a fork block. Fix: `sim/harness.ts` sets the cap so that every session starts with 20,000,000 U of room (`FLOAT_SIM_VENUS_ROOM` overrides it). Product effect, no contract change: a full cap makes `settle` of a supplying round revert and members are rescued with their exact amounts; redeem rounds and `publicExit` are not affected. LIMITS item 4 and SAFETY now say this. Nothing unsafe found.
4. The local build labels the keeper's stand-in house wallets (development accounts 8 and 9, `tools/local-house.json`) as House 1 and 2, ours. `pnpm local` takes `FLOAT_LOCAL_PORT`.
5. `capture` keeps Ana and Ben as two tabs of one context and fails at A3 if the netted-round caption is not in the picture. `plan/DEMO_SCRIPT.md` still says the script opens separate contexts (not this package's file). A rehearsal needs a Fay with a pool balance, or A7 times out.

```
pnpm sim x5 (blocks 150689174, 150689879, 150690600, 150691320, 150691952)   34 of 34 each
pnpm test                               33 passing
pnpm --filter @float/core test          37 pass, 0 fail
keeper tests                            6 pass, 0 fail
scripts/test/*.test.ts                  13 pass, 0 fail
pnpm check:commits                      OK
pnpm e2e (local build, private ports)   34 passed, 10 skipped
pnpm e2e --grep "shell|replay" (97)     19 passed, 3 skipped
demo:stage --fresh; capture --local     nine clips, demo-cut.mp4 132.9 s
  A3: caption on screen: 300 in, 80 out, both sealed (...; 2 of 3 read by this browser's own wallets). Only 220 was ever decrypted.
```

## FIX-QA2: findings N1 to N9 of QA round 2

Local mock chain only; nothing broadcast. No contract or ABI change.

- N1 trust line: "...You can leave without the other members or us; alone, your amount is public. Leaving still needs Zama's network and Venus." Same in the README, SAFETY, the Limits list, the leave form and the held banner.
- N2 headline ends "...holds or pays inside the pool."; Hidden block: "Each member's amount, unless they leave alone or cash out".
- N3 "In a round, Venus only sees the difference."
- N4 the house statement has two tenses (open, closed), says what the net is and says "your amount"; `Inference.rule` carries the range without a sign convention.
- N5 `capture` checks ffmpeg, browser, staged round, Ana's and Ben's balances and Fay's position before anything is sent, top-ups included, and says what to run. Also: a run file now names the address that really sent, so `verify:run` of a local proof passes with stand-in keys; on chain 97 a key that does not match `evidence/wallets.json` stops the run.
- N6 `rate:log --dry-run` prints the line and writes nothing.
- N7 on the mock chain `demo:stage --fresh` ends with one line to paste as Ana and one as Ben; README step 4 uses them. No key is printed on chain 97.
- N8 `scripts/lib/persistent.ts`: refused by name, by address, and when a key belongs to another entry. All scripts use it. The old address-only `refusePersistent` in `keeper/env.ts` (not this package's file) is now used only by its own test and can go.
- N9 whole sentence for a wallet without gas; the local build does not say "BSC testnet"; with no recorded round the home button is disabled and says so, "Try it" comes first, and the other replay links are not shown.
- Also softened: "anyone can press every button", "With others it stays private", "Your money is safe" on two errors, "The rate moves", "Zama's key network decrypts only the difference".

`plan/DEMO_SCRIPT.md` row A5 still quotes "With others it stays private; alone it is public."; the app says "With others your amount stays sealed; alone it is public. Leaving still needs Zama's network and Venus."

```
pnpm test                              33 passing
pnpm --filter @float/core test         37 pass, 0 fail
keeper tests                           6 pass, 0 fail
scripts/test/*.test.ts                 14 pass, 0 fail
tsc (root, web, test)                  clean
pnpm e2e (local build, fresh chain)    37 passed, 10 skipped
pnpm e2e --grep "shell|replay" (97)    20 passed, 3 skipped
proof, demo:stage --fresh, capture --local    exit 0, nine clips, demo-cut.mp4 124.4 s
capture --local again                  exit 1 at once: "round 4 should hold Cy's join and nothing else: run `pnpm demo:stage --fresh --local`"
```

## GOLDEN-E2E: golden path, judge path, lone visitor, rescue, hard edges, docs, e2e in CI

Everything below ran on the LOCAL MOCK CHAIN. Nothing was broadcast to a public chain. No feature is met on chain 97 by this package: there is no deployment.

Built: `e2e/stage.ts` (stages a cast, replays earlier beats when one runs alone), `e2e/timings.ts`, specs `golden-path`, `visitor`, `hardening`; `demo:actors round1`; docs PRIVACY, ARCHITECTURE, LIMITS, NUMBERS, FINDINGS; CI job `e2e` with the whole suite. The unused address-only guard in `keeper/env.ts` is gone; its test now checks `scripts/lib/persistent.ts`.

```
demo:stage --fresh; pnpm e2e --grep "A[1-9]"   three times in a row: 13 passed, 13 passed, 13 passed (about 1 min each)
pnpm e2e --grep "A8" alone                     exit 0
full suite, before the last wording fixes       55 passed, 3 failed (A1, A5: old wording in my spec; A6: knock-on of A5), 11 skipped, 9 min 48 s
demo:actors round1, keeper --loop --no-house    round 25: 1 close, 1 settle, 5 claims in 28 s, none sent by a member
chain-97 build, new specs                       all skipped, each with its reason
```

The grep `A[1-9]` also matches three tests titled "QA2 ..."; they count in the 13.

**Product bugs, left failing on purpose (`test.fail`: the test turns red once the bug is fixed)**
1. F-R2-A9: the proof links have no privacy page. Open `/#/app`, look under Limits: CI, verification, pool, README, source, but not `docs/PRIVACY.md` (it exists now). Fix in `web/src/components/LimitsPanel.tsx`.
2. F-S3-hard-edges: with the RPC cut off, Pay says only "HTTP request failed.": not what failed in plain words, nor what to do. Enter an address and 10, block the RPC, press Pay. Fix in `explain`, `web/src/features/actions/session.ts`.
3. F-S3-rescue-button, `test.fixme`: the app shows only the `main` deployment, so it cannot open the short-delay `rescue-demo` pool. The button itself is tested on the main pool past its deadline.

Read in the code, not tested: the recorded-position card has no label saying it proves that interest accrues (F-R2-A7). The A7 test asks for it on chain 97 only.

**Feature list against the product**
- F-A1 to F-A8, F-B-judge-path and F-M2-keeper-local are marked `cut`. Their greps now find tests, but those follow the current script; the old amounts (600 U, 500 U) cannot be met.
- F-R2-A4 says `close()` contains `FHE.select`. It is in `_net()`, which `close()` calls. The test follows the call.
- Not checked on the mock chain, printed by name in the run: BscScan pages, the recorded public payment, Eli's recorded exit, the interest on the aged position.
- F-M2-recent-rounds stays unmet: `evidence/timings.md` needs 20 real testnet runs over two days. Local times go to `out/local-mock/`, which git ignores.
- F-M2-min-docs: README (not this package's file) still lacks the live link, quote, diagram, Zama section, what-is-new table, netted-round line and links to the new docs.
- F-S2-docs: `NUMBERS.md` gives a source for each figure, but the settings, the gas and the close() cost come from code and simulation, not from `evidence/` or `deployments/97.json`, because nothing is deployed.

Sources of the numbers in docs: `test/lib/deploy.ts` (3 members, 3,600 s, 20 ppm), `packages/core/src/inference.ts` (house ranges), `keeper/rules.ts` (45 s), `scripts/lib/run.ts` (1,000 U), `evidence/rate-log.jsonl` (Venus market), `contracts/GAS.md` (gas, compute units), `e2e/specs/visitor.spec.ts` (transactions sent).

CI on this branch from a clean checkout (run 51933624613): build, test, sim and e2e all green. The e2e job runs the whole suite and took 7 min 25 s.

## FIX-3: privacy link, chain-down message, rescue demo pool, README, walkthrough pack

Everything below ran on the LOCAL MOCK CHAIN. Nothing was broadcast to a public chain, no contract changed, nothing installed.

- **F-R2-A9:** the proof links now include `docs/PRIVACY.md`. `test.fail` removed.
- **F-S3-hard-edges:** with the RPC down the app shows a panel (what failed, that the contracts and not the page hold the money, Try again now) and the action says "This page lost its connection to ... Nothing was sent and your money has not moved. Try again in a moment." If a transaction had already been handed to the wallet it says instead that the step may have gone through, because repeating a payment could pay twice. viem waits three minutes before that second message; the panel shows long before. `test.fail` removed, one test added. New wording for an unreachable Zama relayer is typed against the SDK's error names and NOT tested: the mock has no relayer.
- **F-S3-rescue-button:** `?pool=rescue-demo` before the `#` opens the newest `rescue-demo` deployment; there is a link in the limits panel when one exists, and the page says it is the short-delay demo deployment. `pnpm local` deploys such a pool beside the main one. `test.fixme` replaced by a real test.
- **F-M2-min-docs:** README has problem with quote, diagram, Zama section, what-is-new table, "why not a confidential token", findings, limits, AI usage, built during the event. Still open, needs chain 97: live link, and the 300/80/220 line with a transaction link (it now says it is a mock-chain result).
- `pnpm walkthrough <folder>`: 38 screenshots and `index.md`; the sentences are read off the page. Uses ffmpeg to shrink the files if it is there. Not part of `pnpm e2e`.
- Member rows no longer squeeze a name into a 25 px column at 1440 px.
- `FLOAT_PREVIEW_PORT` moves the browser tests off port 4173.

```
pnpm walkthrough (fresh chain)     8 passed; 38 PNG, 12.3 MB
pnpm e2e (fresh chain)             60 passed, 10 skipped (replay: chain 97 build only), 0 failed, 7.3 min
pnpm build (testnet setting)       exit 0
pnpm test                          33 passing
@float/core / keeper / scripts     37 / 6 / 14 pass, 0 fail
```

Known gap: on the demo pool "Finish this round" settles at once, so a visitor alone cannot produce an unsettled round there; the test closes it with a script. No `rescue-demo` pool exists on chain 97: `pnpm deploy:testnet --purpose rescue-demo` is still to be run.

## HOUSE-1: netted visitor rounds, a demo payment to the visitor, keeper gas, confirmation counts (2026-12-26)

Local mock chain only; nothing broadcast. No contract, ABI, `packages/core` or `web/` change. Hosted keeper, Actions secrets and guest keys stay off.

1. **Every visitor round is netted** (product-14, zama-protocol). `houseMoves` (`keeper/rules.ts`): one house wallet joins, the other leaves with part of its position; the one with more in the pool leaves, so they take turns. Amounts stay inside `HOUSE_RANGES`. On a new pool, or after a staging, neither can leave: the keeper takes the third seat with 1.00 and closes that round at once. A visitor who gets into that one round has a one-sided round.
2. **Demo payment** (product-12). `pnpm keeper --loop --house --pay-visitors`: once the round of someone who joined beside the house is settled and claimed, a house wallet pays them 2 to 6 U, sealed. At most one in 24 hours per address, read from the chain, and 24 a day in all. Never to a wallet in `evidence/wallets.json` (Fay, Gus, Hal, ...) or to the staged cast. `demo:stage --resume` turns it on.
3. **Gas** (engineering-7). Each pass refills keeper, house1 and house2 when they are under four rounds of gas, up to twelve, from the deployer; at most 0.02 test BNB a day (`KEEPER_TOPUP_DAILY_CAP` can only lower it). Without the deployer's key the house is filled from the keeper. Out of gas, or 40 failed passes in a row: `KEEPER STOPPED ...` and exit 2; a failed `--once` exits 1. Status in `FLOAT_KEYS_DIR/keeper-status-<chain>.json` (addresses, balances, times), read by `pnpm health`, which exits 1 when the keeper has stopped. Guests are not topped up while the keeper itself is low. `pnpm balance` names wallets that are low.
4. engineering-9: `pnpm scenario redeemfirst`, a small join and full leave of three, to run straight after `pnpm proof`. engineering-8 is in `web/src/features/actions/session.ts` and `test/`: not done here.
5. Confirmations per action: table in `docs/NUMBERS.md`, from `scripts/signatures.ts`. The main steps were counted in the browser too, with a temporary spec that is not committed.
6. The keeper's log no longer prints what the house joins with. The hosted log is public, and with that figure anybody could have worked out a lone visitor's amount.

**For the web builder**
- After the visitor's round: "One house wallet joined and one left, both sealed. Venus saw only the net. Both are ours, so we can work out your amount." Take it from `useRoundKinds`, not from a constant: the first round on a new pool can have two joins.
- After the demo payment: `lastReceived()` returns it with `from` = a house wallet. Say "Received N U from House 1: a demo payment from our wallet, so you can see what being paid looks like." It lands some seconds after the claim, so the pool balance is 2 to 6 U above what was joined. `e2e/specs/visitor.spec.ts` expects the exact amount and does not pass `--pay-visitors`; a test of this needs that flag.
- Label the wallet `keeper` as ours in `web/src/app/cast.tsx` (`FIXED`): it sits in the first round of a new pool and would count as an independent member.
- Is the house there? Read it from the chain: both house addresses in the open round. The status file is local and is not served.
- Three signatures on a first visit, one per contract. The SDK's `permits.grantPermit([dollars, shares, pool])` should make them one; documented, not tried here.

**For the tech lead**
- `HOUSE_RANGES` (20 to 90, 60 to 140) forces lopsided draws, so a good guess at a lone visitor's amount is narrower than the range on screen (`docs/PRIVACY.md` says so). Equal ranges, 40 to 120 as product-14 proposed, would fix it; that is `packages/core` and its test.
- `.github/workflows/keeper.yml` needs `--pay-visitors` before hosting. There the house is refilled from the keeper's balance and nothing refills the keeper.
- The 0.02 a day also covers what the keeper hands to guests (up to 0.01).
- The net equals one of the totals only if the amounts happen to fit exactly. The keeper cannot rule that out without knowing the visitor's amount.
- `visitor.spec.ts` run on its own fails its first test when no earlier spec has made the stand-in keys. From reading the code that was so before this change too; not run on the old commit.
- One browser run of mine used port 8545 by mistake for about a minute (12:46 to 12:48) and sent mock transactions to the chain of `wt-sdk-alpha` during its golden-path run. A failure there in that minute may be mine.

```
Acceptance, local mock chain:

```
$ KEEPER_ROUNDS=20 node --import tsx --test --test-name-pattern keeper scripts/test/stage.test.ts
# round 2: 175.68 in, 61.48 out; Venus saw 114.20 in
# round 3: 183.68 in, 92.43 out; Venus saw 91.25 in
# round 4: 185.55 in, 60.29 out; Venus saw 125.26 in
# round 5: 192.57 in, 76.64 out; Venus saw 115.93 in
# round 6: 190.47 in, 65.25 out; Venus saw 125.22 in
# round 7: 195.09 in, 83.93 out; Venus saw 111.16 in
# round 8: 179.39 in, 61.33 out; Venus saw 118.06 in
# round 9: 192.89 in, 60.03 out; Venus saw 132.86 in
# round 10: 181.67 in, 67.73 out; Venus saw 113.94 in
# round 11: 196.47 in, 68.68 out; Venus saw 127.79 in
# round 12: 198.80 in, 74.77 out; Venus saw 124.03 in
# round 13: 193.80 in, 72.68 out; Venus saw 121.12 in
# round 14: 200.72 in, 68.95 out; Venus saw 131.77 in
# round 15: 197.04 in, 60.91 out; Venus saw 136.13 in
# round 16: 199.73 in, 68.80 out; Venus saw 130.93 in
# round 17: 199.96 in, 60.37 out; Venus saw 139.59 in
# round 18: 189.17 in, 65.55 out; Venus saw 123.62 in
# round 19: 207.00 in, 76.48 out; Venus saw 130.52 in
# round 20: 194.22 in, 63.59 out; Venus saw 130.63 in
# round 21: 207.90 in, 69.47 out; Venus saw 138.43 in
# keeper faucet           1 times, mock gas 50855 each, GAS.md 51000
# keeper approve          1 times, mock gas 46678 each, GAS.md 47000
# keeper wrap             1 times, mock gas 649434 each, GAS.md 407000
# keeper join             1 times, mock gas 2071184 each, GAS.md 1224000
# house faucet            2 times, mock gas 50855 each, GAS.md 51000
# house approve           2 times, mock gas 46678 each, GAS.md 47000
# house wrap              2 times, mock gas 752488 each, GAS.md 407000
# house join             23 times, mock gas 2089851 each, GAS.md 1224000
# keeper close           21 times, mock gas 1167205 each, GAS.md 627000
# keeper settle          21 times, mock gas 1610620 each, GAS.md 1250000
# keeper claim           63 times, mock gas 973547 each, GAS.md 499000
# house leave            21 times, mock gas 2095284 each, GAS.md 1045000
# house pay              18 times, mock gas 1039286 each, GAS.md 653000
# 20 visitor rounds, 9 top-ups; at the figures of contracts/GAS.md 6772200 gas a visitor round, first rounds included
ok 1 - keeper: 20 rounds with one visitor each are netted, paid and refuelled; empty, it exits 2
# pass 1
# fail 0
  (in that test: keeper, house1 and house2 start with 0 gas; the deployer drained: exit 2, status "stopped", health exits 1;
   the day's cap used up: exit 2; only house1 empty: exit 2)
$ node --import tsx --test keeper/test/keeper.test.ts            # pass 11  # fail 0
$ node --import tsx --test scripts/test/*.test.ts                # pass 15  # fail 0
$ pnpm e2e                                                       60 passed, 10 skipped (all in replay.spec.ts)
$ pnpm proof --local; pnpm scenario redeemfirst staged --local   ok   the round redeemed from Venus: 29930559 share units
$ pnpm demo:stage --fresh; pnpm demo:stage --resume              house seated: one house wallet joins and the other leaves
$ pnpm demo:actors visitor                                       claimed: round 8 closed, settled and claimed 38 s after the join
$ tsx keeper/acceptance.ts                                       4 PASS lines, round 9 in 34.4 s
$ tsx scripts/signatures.ts --local                              the table in docs/NUMBERS.md
```

Chain 97 estimate at 0.1 gwei, not receipts: 6,296,000 gas (0.00063 test BNB) a visitor round, 474,000 (0.000047) more than before; twenty rounds a day 0.0126, 0.00095 more than before. Source: `docs/NUMBERS.md`.

## REAL-97: first real transactions on BSC testnet (2026-12-26)

SDK: stable `@zama-fhe/sdk` 3.10.0. Deployer started with 0.040000 tBNB. Chain 97 only.

**WP-05, green.** `pnpm first-proofs`, `--browser`, `--delegate`, each exit 0.
- Own ciphertext 42: Tally deploy 0x71a1686f56c24929826b9a72057f993ab0a2bfcf46e275e3db0e6e6d42a8e0e4, add 0x229b4fcfebc3778a13da5ca501619fc02ea29e61fb98ed45aa8b58828ac50c13, reveal 0x7c49755823fd70a98e7534e3ebe36316975ac9ca234124dd0fd0f9e737522ec1. User decryption 7.1 s, public decryption 2.5 s.
- Spike round settled: 0x5f19d66603859c2fcad02cc883222bdd65c01e12759757600414ed185279ae82, 200 U from the pool to Venus. All hashes: `evidence/first-proofs/first-proofs.json`.
- Proof format accepted by `settle`: cleartexts `abi.encode(uint64 netSupply, uint64 netRedeem)` (64 bytes, the same as the SDK's own encoding), handles in that order; proof 489 bytes = 1 count byte (7) + 7 signatures of 65 bytes + 33 bytes of extra data. It goes to `settle` unchanged. This is what FloatPool expects: C1 confirmed, no contract change.
- Browser: Fay reads 100.00 with a session key (5.3 s) and an injected wallet (8.0 s).
- Delegated decryption: first try refused by the relayer (`validation_failed ... startTimestamp`: our clock runs ahead, and the SDK's delegated path does not go through `whenClockAccepted`). The script now asks again; second run green, Hal read Gus's 60.00. Grants 0x58bebb4e649cb613e0632311bf7b8330853b81dc26cf82cf173caf94fcc12474 and 0x40aee93a3e3f5c905b0fb3c32fb1d3cc72b04b3430cc04e6453d47fdff2d051f. An auditor view in the app would need the same retry.
- Real settle gas 1,345,908 on the spike; the pre-flight table said 1,250,000.
- Deployer after the step: 0.034287 tBNB.

**Contract freeze.** Last commit that touches `contracts/src`: 6dd0df2. Since the second contract review (806fe8a, "freeze") only comments changed in deployed contracts, plus a test contract that is never deployed. That review's findings are written into `contracts/LIMITS.md`. `contracts/src` is frozen from here.
## UX-1: first review of the running app (2026-12-26)

Local mock chain only; nothing broadcast. No contract or ABI change. Outside `web/` and `e2e/`: the house ranges and `hasPermit` in `packages/core`, limits in `keeper/test` and `scripts/test/stage.test.ts` and a comment in `keeper/rules.ts` that follow the ranges, and the figures in `docs/`. Nothing installed.

1. **Payee's number**: "Your hidden money" is pool balance plus private dollars, with the two parts under it. The parts are rounded to the cent and then added, so the sum on screen is always right. Money waiting in a round is in neither, and the page says so. After an action the balance is read again before "Sent" appears.
2. **Interest**: whoever holds a pool balance sees that it grows at Venus's rate, with today's rate and what that is a day. "You earned" appears only when joins alone explain the balance. On the mock: "a mock Venus market that pays no interest".
3. **Overclaims removed**: guest wallets are not independent members ("0 of 3") and their amounts are no longer called hidden; a round with only joins (or only exits) says that its net is that side's total and is public; the keeper's wallet is labelled as ours. The "Ana" in walkthrough pictures 30 and 31 was the test's own payer wallet, now "Payer".
4. **Netted line**: the largest text of a settled round, first in its panel, 56 px at 1920. The receipt is a sheet at the side; a test checks that it does not reach the line at 1920, 1440 and 1024.
5. **Next step**: a strip at the top that stays in view ("You are in round N. Next: finish it."), with the button.
6. **`/app` length** (1440 x 900): after the netted round 5.4 screens before, 2.1 now; without a wallet 3.6 to 3.9 before, 1.9 now. One form at a time. Folded: who can read what, technical details, older rounds, activity and payments, the reasoning about house wallets. The recording layout (`?capture=1`) shows all of it at once, as `scripts/capture.ts` expects.
7. **Home**: headline, one line, both buttons and both cards on the first screen at 1366 x 768 and 390 x 844.
8. **Demand first**: three quotes with links (two checked word for word against the Hacker News API today, the third taken from `intel/pains.md`), and that we found no BNB user asking for private yield and have no outside users. All limits are on `/#/limits`, one click away: the 14 of before, two of them longer, and one new (one-sided rounds).

Added after HOUSE-1 and SDK-1:

- **a. Netted visitor rounds**: "One house wallet joined and one left, both sealed; Venus saw only the net. We can work out your amount, because both are ours." Read from the round's own members, so a round with two house joins says something else.
- **b. Demo payment**: "Received from House 1: 4.00 U: a demo payment from our wallet, so you can see what being paid looks like."
- **c. House ranges** are now equal, 40 to 120 for joins and exits. Before, the keeper had to lean on small exits and large joins in most rounds, so a guess was much better than the range on screen. Simulated over 100,000 rounds: it now leans in 7.7% of them, and half of the time the house's part of the net is between 21 out and 31 in, of a possible 80 either way. The page says that the range is certain and that some amounts in it are likelier. The house's pool balance can now wander up (1,499 U at most in the simulation, 600 before).
- **d. Confirmations**: beside each button, for a connected wallet only: "Your wallet will ask 5 times: 3 transactions, 2 signatures (free) to open your own amounts." It counts the signatures this browser already holds. A test compares the promise with what the wallet was asked for, for six actions. Opening the Cash out tab no longer makes the wallet pop up unannounced.
- **e. Fast clock**: "Your computer's clock is fast, so Zama's network refuses to open your amounts. Set the clock to automatic time, then try again." A declined signature is no longer asked for again by itself.
- **f. engineering-8**: opening one's own amount now waits up to three minutes for the key network, like opening a net. Test: a mock that refuses every value for eight seconds, and a first "Add to the pool" from an own wallet that goes through at once with four transactions. The switch is `sessionStorage["float.mockKeys"]` and exists in the local build only.

Each point has a test in `e2e/specs/ux.spec.ts`; the netted line is in `truth.spec.ts` (P1-2); e and f are in `hardening.spec.ts`.

```
pnpm e2e (fresh chain)                     73 passed, 10 skipped, 0 failed (10.7 min)
  the 10 skipped are all of replay.spec.ts, which needs the chain 97 build: there 10 passed
  run on cf2ed69; after it only tests changed: one added in hardening.spec.ts, a picture in ux.spec.ts,
  and the capture layout's receipt lost its shadow, which reached under the face cam (shell and truth specs again: 24 passed)
pnpm e2e hardening.spec.ts                 14 passed (with the declined-signature test)
pnpm e2e ux.spec.ts                        11 passed
pnpm walkthrough                           8 passed, 38 pictures, 6 MB
pnpm proof, demo:stage, capture (--local)  exit 0, 9 clips, nothing under the face cam, demo-cut.mp4 121.4 s
pnpm test 33, @float/core 38, keeper 11, scripts 15: all pass
pnpm build (chain 97)                      ok; the mock's switch is not in the bundle
pnpm check:commits                         OK
```

Known gaps
- Looked at on BSC testnet without a wallet only (after rebasing on the frozen pool): the rate reads 2.00% a year, `/app` is 2.0 screens, the replay specs pass with the recorded runs (one test expected no recorded runs and was corrected). The balance card's sentence with the amount a day needs a member's wallet and has not been seen there.
- The new house ranges are in the keeper's next start. No recorded run on the frozen pool has a house wallet in it; had there been rounds with the old ranges, the page would show wrong ranges for them.
- On the mock chain the keeper's stand-in (development account 7) is unlabelled, because `tools/local-house.json` lists the house only. On chain 97 it is labelled.
- A phone still needs about 3 screens for the app.
- The clock message and the slow key network were tested on a mock that repeats the relayer's measured words, not against the relayer.
- One signature for all three contracts (`grantPermit` with a list) is measured in SDK-1 and not built.
- The line with the number of confirmations appears a moment after the form, once the stored signatures are read.
- "Only 220 was ever decrypted" is about the round. Members open their own amounts, and the line under it says so.

### REAL-97, continued: deployment, recorded runs

**WP-10.** `pnpm deploy:testnet --purpose main --review contracts/LIMITS.md` at commit d0d5355, exit 0, 13 links read back.
- FloatPool 0x11bc7cac6fa5440e9791aadb717497e89af7c1e0 (tx 0x04e2b0b0aca7ecffec73bb22a357d0146da1a47c7021d69211a69355d587fb05), private dollars 0xe8668547fcea93c02cb3de01dc2020d7e6a6d0f5 (0x83f98f38fd89a0cd5551fbcbb7399df47f2ac2672287b43258b320a872285945), pool shares 0xe8c123a9261dcfad751a9fc935a9c167f8289ccf (0x0811b2a624959ce1e1183b3e07452c6efb7f1aa0253f5b6c0ed83bb09f8cc377); setPool 0xc7ffeaa1c7bec969933b690e5a4536d8fe00a1e0c5f981bf70008b5fa77f2346 and 0x98bdb5fa9aacf94f6b8d138c67bd43e3cd8f92367411afc7eb374fec1ae8e40d.
- `pnpm verify:contracts`: Sourcify `exact_match` for all three. BscScan not tried: no API key; human item, already in HUMAN_TODO.
- `pnpm proof`: 600 U settled in 0x1d13cb20d921800102b4398838159032d58aca17d899ad5c3757a5e69d61b284. `verify:run proof-01 --observer` ok, 15 of 15 transactions.

**WP-11.** `pnpm plain`, `verify:run plain-01`, `position fay` and `position fay --purpose spike`: exit 0.

**WP-12.** Every transaction hash is in `evidence/runs/`. Settles: staged 0xbdf4cbb48c27c82871fd9f0b4b548cde2fbdeffd810179fad86308dd4c6d5dbe (550 U); **netted 0xc7506f358b4ee57027b68c27800511fd01e1fdc14e425114469a0087186700da (300 in, 80 out, 220 U to Venus)**. held: close refused on chain in 0x0b183a9cfabf5910466be76fc34ddfe793153bd0be775408d35f22a587fdd170. cashout: 30.00 public, 50.00 stays private. publicexit: 140.00 U, 24 s from first click to money. `verify:run --observer` ok for each.

**What differed from the local mock and the simulation**
- Every call that checks Zama's signatures costs 310,000 to 330,000 more gas than simulated: settle up to 1,394,000 (simulated 1,081,000), second step of a cash-out 425,000 (simulated 95,000). `scripts/lib/gas.ts` and `docs/NUMBERS.md` corrected; the keeper's estimate per visitor round rises from 0.00063 to 0.00065 tBNB.
- The relayer refuses a permit stamped ahead of its clock on the delegated path too.
- Net decrypted 10 to 13 s after close. Encrypting takes 8 to 13 s in Node. Reading an own balance 2.5 to 10 s.
- Two tests assumed that nothing was deployed or recorded: `scripts/test/safety.test.ts` (empty deployer) and `e2e/specs/replay.spec.ts` (one run in the list). Fixed. CI run 51957821211 is red because of the first one; 51958886721 is green.
- `pnpm e2e --grep "shell|replay"` on the chain-97 build: the replay page confirms the real runs proof-01 and netted-01.
- rescue: closed 0x83afd5b4829d56ac32b08f3261b8a05c098d2b75a8dceb1dd71d1f3e5ed65f60, first rescue 0x1c6ed1dca89efe0f9c561dd7a85878fc29740b3098a11b1f042387d04fc43e77, 3,667 s later; exact amounts back for all three.
- cleanup (`redeem-01`): Ana, Cy and Dee left in one round, settled in 0xe1c2cb184712a0b2448c679e68d7e314064b7d8ac8f5f8ff8ae77b34de5ec4fe: the first real redeem from Venus, 629.97 U. Ours left in Venus: 920.02 U (800.02 through the two pools, 120 of Plain Co.).
- `verify:run --observer` on all nine files: exit 0, every transaction re-checked, no hidden amount pinned. `pnpm health` ok with user decryption (6.4 s).
- The `e2e/specs/replay.spec.ts` fix that landed is the web builder's; mine was dropped as a duplicate.

**Gas and balances (tBNB, price 0.1 gwei)**

| Step | Gas spent | Deployer after |
|---|---:|---:|
| Start | | 0.040000 |
| first-proofs (with `--delegate`) | 0.0009 | 0.034287 |
| deploy | 0.000882 | 0.033405 |
| proof | 0.0009 | 0.033060 |
| plain | 0.0001 | 0.031558 |
| staged | 0.0011 | 0.023665 |
| netted | 0.0007 | 0.023338 |
| held, cashout, publicexit | 0.0004 | 0.023338 |
| rescue | 0.0005 | 0.023161 |
| cleanup | 0.0006 | 0.022831 |

In all 0.006885 spent. The rest, 0.010284, is top-ups that are still in the cast's wallets. Keeper and house hold 0: no script of this package needs them.

**For the next builder**
- A keeper on chain 97 may take up to 0.02 a day from the deployer, more than what is left above the 0.012 reserve. Set `KEEPER_TOPUP_DAILY_CAP` lower or ask for more test BNB before `pnpm demo:stage --resume`.
- Not done: `--purpose rescue-demo`, `pnpm capture`, `redeemfirst` (`cleanup` proved the redeem). Hosted keeper, Actions secrets, guest keys and Pages stay off.

## WP-24: integration on BSC testnet (2026-12-26)

**Built.** The chain-97 build reads its figures from the chain or from recorded runs. Member flows, the golden path and the replay were run through the browser against real transactions. New: `packages/core/src/fresh.ts` (+ test), `e2e/pictures.ts`, `e2e/specs/member.spec.ts`, `scripts/record-cast.ts`, `evidence/casts.json`, `evidence/e2e-timings.jsonl`. Changed: `web/` (Home, NetLine, balance, actions, cast, transports), `packages/core` (exit, node, web), `keeper/` (env, pass), `scripts/demo-stage.ts`, e2e specs, README, `docs/NUMBERS.md`, `evidence/timings.md`. No contract change.

**Bugs that only the real chain showed, all fixed**
1. The public testnet RPC answers from nodes that lag. A public exit that had worked (0x4cad5ac18c441f4415f599813d4bb99eeb136c33cf2f286cd404760e20c2c1ab) was reported as "Venus refused the redeem", and a new wallet's first join was refused with "private dollars are 0.00" just after making 1,000 private. For a minute after a receipt, reads now name the newest block seen and are asked again until a node has it. The redeem is judged by its receipt.
2. For the same reason a cash-out just asked for could have been taken for finished. It no longer can (found by reading, not seen).
3. The home page's sealed card said "Ana paid Ben" but opened another recorded payment (Gus to Hal, 10 U).
4. Eli's page showed "Earning since", 140 U, after he had left. Only the wallets that never leave get that card now.
5. The keeper logged an error when a member closed the round first. Now it carries on.
6. Once later casts were recorded, two wallets were called Ben. Earlier casts are now "Ben (test cast 1)".

**Browser tests on chain 97.** The parts need different keepers and stagings, so there is no single run of everything.
- Without a wallet (shell, replay, ux, truth, actions, hardening): 32 passed, 47 skipped (mock chain only), 0 failed. All nine recorded runs agree with the chain.
- `member.spec.ts`: 1 passed (4.9 min; 8 transactions, 3 signatures), after a first run that failed on bug 1.
- `visitor.spec.ts`: judge path passed (3.8 min, 9 transactions up to the balance), after a first run that failed on bug 1. Guest test skipped: no guest wallets are published.
- Golden path, two stagings. Run 1: A7 and A8 failed. Run 2: 8 passed, A6 and A8 failed.
  - **A8 has not been green from start to finish in one run on chain 97.** Both times the cash-out of 30 itself passed and the test stopped at the outsider's view: first because "80.00" also matched Eli's public 180.00, then because of bug 6. After the fixes the rest of A8 (outsider's view, Ana's list, CSV) passed against the same cast in a read-only check that is not in the repository.
  - A6 passed in run 1 and failed in run 2 on bug 6. The fixed line has not been run again on chain 97.
  - A7 in run 1 failed because the page never had the label "proof that interest accrues". **It still does not show it, on purpose:** three hours after joining, Fay's 500.00 is worth 499.99, because joining costs about 0.002%. The label appears by itself once 0.01 U of interest is there to read, in about a day at today's rate. The test asserts either case. The video's A7 beat should wait for that.

**Real rounds made here:** 6 to 18. Netted: round 15 (settle 0xa450e0055754226926dfe4c0ee625dd061b9306a5400fd304097cec68f44515a) and round 18, each 300 in, 80 out, 220.00 to Venus, through the page.

**Times** are in `evidence/timings.md`. Closed to settled 19.0 s median, 23.0 worst (7 rounds). Encrypting 15.7 s. Show my balance 14.7 s. The line with a failed public exit was added by hand for the first member run, whose test stopped before it could write one.

**Gas (tBNB, deployer).** Start 0.022831. House wallets funded 0.0026; keeper top-ups 0.003 and 0.0015 (`KEEPER_TOPUP_DAILY_CAP` 0.003, computed to leave 0.0172 at worst; raised to 0.0045 later to refill the keeper once more, and used up); visitor tests 0.0015 each, about 0.0023 of it returned; two stagings. After: member and visitor runs 0.013861, staging 1 0.013295, staging 2 **0.012047**. Floor 0.012. FUND per cast wallet went from 0.0015 to 0.00055.

**Not done, for lack of gas:** `pnpm capture` on chain 97 and a third golden run. Each needs a fresh staging: about 0.0037 from the deployer, of which the previous cast gives back about 0.001. 0.01 more test BNB covers both with room. The demo script says "Still earning" on the sealed card; the page says "The money stayed in Venus", which is what the recorded payment shows.

**Walkthrough of the chain-97 build:** 32 pictures, 5.0 MB, outside the repository.

**Off, not approved:** Pages, hosted keeper, Actions secrets, guest keys. The README lists what each needs. No keeper is running.
## FIX-4: second review of the app (2026-12-26, branch `fix4`)

Built in a worktree and tested on a local mock chain of its own. BSC testnet was only read (and Zama's relayer asked for one encryption by the self-test page): no transaction was sent on chain 97 or 56. Contracts unchanged. Pages, hosted keeper, secrets and guest keys stay off.

| # | Finding | Commit | What changed | How verified |
|---|---|---|---|---|
| 1 | design-13, product-20: "Round N is closed" after it settled | 1766a20 | "Round N is settled. x of y members paid out; yours is still to come." "Pay out this round" comes after 20 s if nobody did it, as a second button; the strip no longer sticks. With both house wallets in the round it first says that our keeper, when it runs, finishes it; "Finish it yourself" becomes the main button after 90 s | `clarity.spec`: a settled round is not called closed |
| 2 | design-12: stale balance | 09464e9 | Old figures at 35%, a spinner with "Updating (usually about N s)", "These are the figures from before the last change" | `clarity.spec`: while a new balance is opened |
| 3 | design-11, product-19: replay | e6726ee, 44359df | `/replay` is a story in three parts (Ana paid Ben, one round one deposit, Ben cashed out). Each run: result, one line of story, then steps with worded labels; the script's checks, the observer and the technical details are folded. Run files are unchanged | `clarity.spec` against the chain-97 build: the story, all nine runs, and no code name, raw unit or 64-digit hash in the page text |
| 4 | product-17: setup before paying | 75983f8, 026a381, eb51c7c | The keeper gives each guest wallet about 50 U in the pool, so Pay is the first tab; "Pay another guest wallet"; "See it as the person you paid" opens that guest in a new tab. `keeper.yml` has `--pay-visitors` (workflow not enabled, not run) | `stage.test` (guest can pay at once), `keeper.test` (which house wallet may pay), `clarity.spec` (guest pays guest), `visitor.spec` lone visitor |
| 5 | design-6: capture type size | 026a381 | App 1.35, home, replay and limits 1.25, phone 1.25 in the cut; tabs stay; folds are closed until the script opens them | `clarity.spec` (tabs, size), `shell.spec` (face-cam corner), and `pnpm capture --local` from start to finish: 9 beats, 119 s, corner clear |
| 6 | product-18: interest | 09464e9 | "Interest earned: +X U" from 0.01 U; before that "No interest to show yet" with what is awaited, computed from the live rate | `clarity.spec`: mock rate raised by 0.5% and put back, +0.50 U shown |
| 7 | zama-devrel: a joiner who knows the leaver's amount | d5312bc, 75983f8 | The old "two of three" wording did not cover it. Limits page (16 items), `docs/LIMITS.md`, `docs/PRIVACY.md` and the live "What can be worked out" text now say it. Filmed round: Cy 60 and Dee 40 instead of Cy 100, still 300 in, 80 out, 220. New keeper setting `ROUND_MIN_MEMBERS` (never below the pool's own 3) | golden path A3 with four members, `stage.test`, core tests |
| 8 | engineering-13: one RPC host | d0a8a79 | Three hosts for reads (`WEB_RPCS_97`) | `clarity.spec` on the chain-97 build with the first host blocked; `fresh.test` |
| 8 | engineering-14: `fresh.ts` misses other wallets' transactions | d0a8a79 | Every read names the newest block seen by any read | `fresh.test`: fails on the old file ("read 1 went back to before the settlement"), passes now |
| 8 | design-14: first steps flash | 1766a20, 026a381 | They show only without a wallet, or once the balance is known to be empty | `clarity.spec`: watches the page while it loads slowly |

**QA round 3 (`verify/round-3/qa.md`)**

| QA id | Commit | What changed or why not | How verified |
|---|---|---|---|
| P0-1, P1-3 | none | The human's (hosted site, test BNB). Not touched | |
| P0-2 | e0951c5 | Cause: redeemed shares were converted at the pinned rate that members are paid at, which keeps 20 ppm back. The net is now `underlyingRedeemed` from the settlement's receipt; "about" stands before it if no node has the receipt. The same mistake was in the round panel and the outsider panel. The recorded check in redeem-01 still says 629.97: evidence stays as recorded, and the page puts "Venus paid 629.99 U" beside it | core test; `clarity.spec` on the chain-97 build: "Venus saw 629.99 U" |
| P0-3 | 8e914c5 | The sentence about shared guest keys is listed only if `guest-wallets.json` has wallets | `clarity.spec`: both states |
| P1-1 | 47f55bd | "You could not finish a round here right now", with who is missing and a link to the replay, at the top of `/app`. Shown when no house wallet sits in the open round and too few others wait. It appears at most 30 s after a round closed, because a running keeper needs a moment to seat the house | `clarity.spec`: shown, and gone once the house is seated; seen on the chain-97 build |
| P1-2 | 1766a20 | Finding 1 above | |
| P2-1 | 07f17a3 | A refusal without a known name is said in words, with the likely cause (another tab) | `clarity.spec`, with the token's own error fed to the page. The two-tab race itself was not repeated |
| P2-2 | e0c6b46 | `pnpm local` sets its clock forward when it is more than 5 s behind, at the start and every 10 s | Started a chain 173 s in the past: "127 s behind and has been set forward"; the browser tests then passed on it |
| P2-3 | e6726ee, e0951c5 | Labels as in finding 3; no toggle on a run with nothing to disclose | `clarity.spec` |
| P2-4 | d785d19 | "three test wallets of ours put in"; "All wallets on this screen are ours" from the first screen | `clarity.spec`, `shell.spec` |
| P2-5 | rejected here | The screen is right and the script is behind. `plan/DEMO_SCRIPT.md` is not part of this package. Lines to change: A1 "The money stayed in Venus."; A3 four members, Cy 60 and Dee 40; A6 239.99 is the pool line under the total; A8 "50.00" private dollars (49.998 rounded) and "Anyone will see 30.00 U arrive at your address."; A9 starts on `/limits` | |
| P2-6 | 943d867 | `--observer` now ends with "Ben: made nothing private and cashed out 30.00, so it was paid at least 30.00", and leaves out the details that name our own amounts | run on cashout-01, exit 0, no 80 in the output; `observer.test` |
| P2-7 | d785d19 | Link to the pool's own DefiLlama page | Page answers 200; its chart has 50.19M at 2.474% on 25 December |
| P2-8 | 1b55065 | README: 5 to 15 minutes | |
| P2-9 | 1b55065 | Time and proof length | Self-test on the chain-97 build: "10249 ms first, 5506 ms second; proof of 230 bytes" |

**Rejected or limited**
- Finding 4: no hosted visitor gets this until guest keys are published and the keeper runs, which needs the human's approval. Until then the first steps stay for a new wallet, because it really has nothing to pay with.
- Finding 3: recorded run netted-01 has three members, so the story shows a three-member round. Only a new recording on chain 97 can show four.

**Found on the way.** The first version of the guest payment could wait for ever in a new pool, because it wanted twice the amount in one house wallet. The new test caught it (eb51c7c).

**Checks**
```
pnpm test                                        33 passing, exit 0
pnpm --filter @float/core test                   # pass 44  # fail 0
keeper/test/keeper.test.ts                       # pass 12  # fail 0
scripts/test/*.test.ts                           # pass 17  # fail 0
pnpm sim                                         34 of 34 cases passed (before the QA fixes; contracts and sim/ unchanged)
pnpm build                                       exit 0
pnpm check:commits                               OK
pnpm e2e, mock chain, fresh                      83 passed, 31 skipped (chain 97 only), 0 failed (10.4m)
e2e clarity shell replay truth ux, chain-97 build, read only
                                                 43 passed, 30 skipped (mock only), 2 failed: replay.spec still expected the unfolded audit part;
                                                 spec corrected, replay.spec again: 17 passed, 0 failed
pnpm demo:stage --fresh --local, pnpm capture --local   exit 0, 9 beats, 4 members, 300 in, 80 out, 220
```

**For the next builder**
- Film with `ROUND_MIN_MEMBERS=4` on the keeper (`pnpm capture` sets it). Without it the round can close when the third member is in.
- A cast staged before this change has only Cy waiting: run `pnpm demo:stage --fresh` again before filming or running the golden path. Neither has been run on chain 97 with four members; the cost is one more join and one more claim.
- `shell-local.spec` needs a chain where no house wallet sits in the open round, so restart `pnpm local` before a full run (as CI does).
- Pictures before and after are outside the repository, in `shots/fix4/`.

## GOLDEN-97: the golden path on BSC testnet with a round of four (2026-12-26)

**Result.** Four members fit the budget. The single browser-test run gave **9 of 10**; A7 failed on one missing half sentence. The same nine beats were then played a second time, with another fresh cast, by `pnpm capture`: all nine passed in one run. A 10-of-10 run of the browser tests on chain 97 does **not** exist: a third staging would have taken the deployer below the floor of 0.0060.

**Browser tests, one run, 19:30 to 19:37 UTC, cast 3** (`demo:stage --fresh`, keeper `--loop --no-house` with `ROUND_MIN_MEMBERS=4`, chain-97 build served locally)

| Beat | Result | Transactions |
|---|---|---|
| A1 | passed | none |
| A2 Ana pays Ben 80 | passed, 55.8 s | pay 0xa033e71a765c0068becebaf4bd22b29ad222358920872899bab74bcdf47ca625 |
| A3 netted round 21, 4 members, 300 in, 80 out | passed, 2.3 min | close 0xd1978648dacc7e9a6adb6d333fe7326726cc65a4cb9ffd0e6a02a9644acce8ea, **settle 0xd0bf2eb5ad24135380616bc45909da0eaf40562e65c3b1d7948fd968b7872a9c** (220.00 U to Venus) |
| A4, A5, A6 | passed | A5: Dee's leave and take-back |
| A7 aged position | **failed** | none. See below |
| A8 cash-out of 30 | passed, whole, for the first time on chain 97 | 0xe9660e7c25c1d42f74f9c80824670976f43fbb862b1e6745ddecb17bb1543889, 0xe6c7a6f5a313b08f5c0a6872f51acc39a6ad7f491524370a3f40e85c1106992b |
| A9, both tests | passed | none |

**A7: cause and fix.** While interest is below one cent the page says so, and since FIX-4 that sentence left out "our own deposits lower it", which the test wants beside every rate. The page was changed (54739f5). Checked afterwards, read only, with a temporary test that is not in the repository (A7's checks, on the same page and wallet): passed. Fay's 500.00 is worth 500.00, "No interest to show yet", which is true: her deposit is hours old.

**Capture, one run, 19:50 to 19:59 UTC, cast 4:** exit 0, nine beats, `demo-cut.mp4` 133.7 s (limit 170), face-cam corner clear in all nine. Staged round 23, netted round 24: pay 0xf793594ebe72fab670a1f2d3b2d4695ef91765260c092d49afdf1fa21f7facdf, settle 0x8cb8c19c037840c764640614d0a3cf0a411691e8bdcde5dbcc88ad1a8509b872, cash-out 0x28b01fea6ffcd22e141e04ccba9d61ad51c3930102bafa399c25287f95d8c9bf and 0x1cd3333ca7ad4e550f0d8784280111b43b9bd2f9ec99cd41f579b71dd29a9896. Ben leaving to public dollars: 5.0 minutes, recording included.

**Bugs in `scripts/capture.ts` found by reading before that run, fixed (0fa9dcf).** A8 waited for "paid at least 30.00" anywhere on the panel, which a Ben of an earlier cast satisfies at once; it now looks for this Ben's address. BscScan answers an automated browser with a bot check, and that page would have been in the picture; it is now tried in a tab that is not filmed.

**Recorded runs:** `staged`, `netted` and `cashout`, `-02` (cast 3) and `-03` (cast 4), written from the chain by the new `scripts/record-golden.ts` after the browser had sent them. All six pass `pnpm verify:run --observer`, exit 0. They leave out decryptions, which have no transaction. The first four-member runs; the home page and the replay's opening story still use `netted-01`.

**Gas, tBNB**

| Step | Deployer before | after | Keeper wallet |
|---|---:|---:|---:|
| Staging 1 (sweeps cast 2) | 0.012047 | 0.009532 | 0.001622 |
| Browser tests | 0.009532 | 0.009532 | 0.001622 to 0.001248 |
| Staging 2 (sweeps cast 3) | 0.009532 | 0.006909 | 0.001248 |
| Capture | 0.006909 | **0.006909** | 0.001248 to 0.000874 |

`KEEPER_TOPUP_DAILY_CAP` was 0.000000001, so the keeper took nothing from the deployer. Cast 4 still holds its leftover gas; the next staging sweeps it. The keeper wallet has gas for one more round, the house wallets for two each: with the cap lifted a running keeper refills them from the deployer.

**Other checks**
```
clarity.spec and replay.spec, chain-97 build, read only    42 passed, 9 skipped (mock chain only), 0 failed
pnpm check:commits                                         OK
CI on 0fa9dcf                                              success
```
`clarity.spec` counted three main runs in the replay; it now counts the files.

**Unproven or open**
- 10 of 10 browser tests in one run on chain 97. It needs one more staging: about 0.0026 from the deployer, so at least 0.0086 there first.
- Interest on screen. Film A7 again once Fay's card says "Interest earned"; it needs no staging and no gas.
- The BscScan shots of A1 and A4 have to be recorded by hand in a normal window: 0xd7e94340e53e6fa4c4bb94b192b9838a732967ad3a5de3f9aba8f4e89f9baf8e and the settlement of round 24.
- Seen in the pictures of A3 (both runs): "Pay out this round" can stay on the page for some seconds after the keeper has paid everyone. Not changed.
- On camera the outsider panel in A8 also lists "Ben (test cast 3)".
- No house wallet took part, and the visitor and member tests were not run again.

**Outside the repository:** `shots/capture-97/` (clips, stills, cut, `cuts.json`), `shots/walkthrough-97b/` (pictures with `index.md`; A7 is from the check after the fix). Keeper and preview are stopped. Pages, hosted keeper, Actions secrets and guest keys stay off.

## HOST-1: public site, hosted keeper, guest wallets (2026-12-27)

Approved by the owner on 2026-12-27: Pages, hosted keeper with three secrets, published guest keys. Chain 97 only.

**On**
- Site: https://leonardoryuta.github.io/float-pool/ (first deploy https://github.com/LeonardoRyuta/float-pool/actions/runs/52034821967). Checked in a browser: home, `#/replay`, `#/limits` and `#/app` after a reload, and `/app` and `/replay/` through 404.html; cross-origin isolated; no console error but the 404 itself. Homepage field set. Every push to `main` that touches the site redeploys it, after `tools/check-dist.mjs`.
- Keeper: job 1 https://github.com/LeonardoRyuta/float-pool/actions/runs/52034821801 (seated the house, round 25, seeded the guests, closed and settled round 26 for a visitor; I cancelled it to measure the handover and read its log), job 2 https://github.com/LeonardoRyuta/float-pool/actions/runs/52036654334 (running). Loop of 5 h 50 min, a start every hour that waits behind the running job, so older waiting starts show as "cancelled" in the list.
- Secrets: `KEEPER_KEY`, `HOUSE1_KEY`, `HOUSE2_KEY`. Variables: `PAGES_APPROVED` and `KEEPER_APPROVED` true, `KEEPER_TOPUP_DAILY_CAP` 0.005, `GUEST_BNB_TARGET` 0.001, `ROUND_MIN_MEMBERS` 3.
- Guests (new keys, used for nothing else): 0x4dA9c1746e437341bB8a242583752574ED608Bc3, 0x3C70aB014eF6a89A5c2fe6b4d09155c6CD07e9Dd, 0x03d8B5DA4F49a5B55E94c1BaC43BCC29a5Ca370C. The five older, never published guest keys were set aside in `guests-unused-2026-12-26` in the key folder.

**Gas (tBNB).** Deployer 0.056909 before, 0.040205 after. From it: keeper to 0.010, house1 and house2 to 0.003, guests to 0.001 each. After seeding and one visit: keeper 0.0084, houses 0.0024 each, guests 0.00096, 0.001, 0.001. One visit of two rounds cost our wallets about 0.0017, so what is there lasts for roughly six more. The hosted keeper has no deployer key: it cannot drain the deployer at all, and it is not refilled by itself. Refill: `pnpm fund keeper --amount 0.01`, then `gh workflow run keeper.yml` if it had stopped.

**Measured, one visit on the live site** (`evidence/runs/guest-01.json`, `evidence/timings.md`): house already seated; join to settled 25 s, to everyone paid 34 s; page load to own balance 98 s; the house back 65 s after a close; next job's loop about 40 s after the last one was cancelled.

**The browser test failed on its last check.** All steps of the visit worked, up to 25.00 U cashed out. Then `visitor.spec.ts` wants the visitor's line on the outsider panel with "U public again". `OutsiderPanel` lists only the members of the newest round that has any, and the house was already in the next one. It depends on timing, so a visitor who has just cashed out can miss that line too. Not changed: `web/src/components` belongs to FIX-5. Suggested: always list the signed-in wallet there. The run is counted as failed in the timings.

**Changed in the keeper:** one daily cap for house and guests together; guests are refilled below three quarters of the target (dollars below 150), not after every transaction; an unchanged balance is opened once, not every 15 s, which would have asked Zama's relayer some 24 times a minute.
**Changed in `verify:run`:** for a wallet without a recorded wrap it reads from the chain what others wrapped into it. Before, guest-01 failed "no recorded wrap", because the keeper makes the guests' dollars private.
**In `web/`:** `app/fuel.ts`, `features/round/gas.tsx`, and wording in the wallet chooser and guest note: public keys, test money only, and what is out of gas.

**Unproven or open**
- Round 27 of the visit was closed and settled by the visitor: the test presses "Finish it yourself". The keeper alone finished round 26.
- The out-of-gas notices were checked on the live site with every balance answered as zero in the browser: keeper notice, guest button off, link to the replay. Real empty wallets have not happened, and no committed test covers them.
- A scheduled start has not been seen yet, only manual ones, and no job has reached its 5 h 50 min.
- GitHub's terms want hosted runners used for the repository's own software. Running this project's demo keeper around the clock is a use GitHub could object to. It costs nothing for a public repository. After judging: `gh workflow disable keeper.yml`.
- `demo:stage` stops the hosted keeper by itself and `--resume` starts it. A local keeper started by hand beside the hosted one signs with the same keys: disable the workflow first.
- `pnpm balance` hung for the orchestrator, and my own `tsx` scripts took minutes to start at the same time. All three public RPC hosts answered in 0.1 to 0.5 s then. The D: disk (a hard disk) was 94% busy during another work tree's `pnpm install`; that is the likely cause, not the RPC.

## FIX-5: QA round 4 (2026-12-27, branch `fix5`)

Built in a worktree, tested on a local mock chain of its own. Chain 97 was only read; no transaction was sent on chain 97 or 56. Contracts unchanged.

| Finding | Commit | What changed | How verified |
|---|---|---|---|
| P0 N-1 one-sided rounds | f735290 | `MovedVersusSeen` branches: "In a round with only joins the net is that side's total, so it is public. Behind it are amounts we chose (not readable on chain). Each member can open their own amount." The same for exits, with "what Venus paid out for all of them" | `clarity.spec` "a round of only joins, or only exits...": both rounds made on the mock chain |
| P0 N-2 limits page | 952b650 | The sentence on four or more members is gone. "The same holds in a round of any size for whoever knows every amount but one..." Same rule in `docs/LIMITS.md`; agrees with `docs/PRIVACY.md` | `clarity.spec` "the limits do not promise...". The README sentence on the filmed round was read against its amounts: true, not changed |
| P1 N-3 first beat | 335ef7a, f115f82 | A1 is filmed only once the figure, the proof line and the live numbers are there, checks that headline, cards, proof line and trust line are in the picture, and that the explorer card stays off the proof line. `--beat A1\|A4\|A7\|A9 --out <folder>` records one read-only beat again and rebuilds the cut | A1 and A9 recorded again on chain 97; frames looked at. A9 because it films the corrected limit |
| P2-3 third beat | 335ef7a, f115f82 | In capture mode no "Pay out this round" after the settlement. The caption goes to the top before the card opens; the script stops if caption, the three lines and the card are not in one picture | `pnpm capture --local`, start to finish, exit 0, 9 beats |
| P2-4 earlier casts | 335ef7a | In capture mode "What can be worked out" lists the staged cast only, unfolded, and says so: "Listed here: only the wallets of this recording." | `clarity.spec`; the local capture shows "Ben ... nothing yet." |
| P2-5 "the live site" | 0c2cc90 | `docs/PRIVACY.md`, `LIMITS.md`, `SAFETY.md` say "where our keeper has seated both house wallets" | read |
| P2-1, P2-2 script | none | List for the pitch writer in the team folder, `verify/round-4/script-drift.md` | |
| Found on the way | 6d27861 | "You could not finish a round here right now" flashed and went for up to 30 s right after a round closed. It now waits until the round before is read | full browser run failed on it, passes now |

**Open**
- The chain-97 clips of A2, A3, A6 and A8 are from before these fixes: A2 still shows the false N-1 sentence. They need a new staging (test BNB). Do not publish that cut.
- The BscScan shots of A1 and A4 still have to be recorded by hand.
- The new A3 and A6 pictures exist from the mock chain only.

**Checks**
```
pnpm test                                        33 passing, exit 0
pnpm --filter @float/core test                   # pass 44  # fail 0
keeper/test/*.test.ts                            # pass 12  # fail 0
scripts/test/*.test.ts                           # pass 17  # fail 0
tsc (root, web, e2e, test); pnpm check:commits   exit 0; OK
pnpm sim                                         34 of 34 cases passed
pnpm e2e, mock chain, fresh, first run           83 passed, 2 failed (below)
pnpm e2e, mock chain, fresh, after the fix       85 passed, 43 skipped, 0 failed (10.8m), build included
pnpm e2e clarity replay, chain-97 build, read only   42 passed, 11 skipped, 0 failed
pnpm capture --local                             exit 0, 9 beats, 116.8 s
pnpm capture --beat A1, --beat A9 (chain 97)     "Nothing was sent.", cut 135.0 s
```
First run: `clarity.spec` failed on the flashing note above (fixed). `visitor.spec` "lone visitor: a guest wallet" waited for a round that was no longer on the page; the unit tests and the simulation ran at the same time on this machine. It passed in the second run without a change; the cause is assumed, not proven.

### HOST-1, addendum: fix5 merged

`origin/fix5` (c48d92e) merged without conflicts in 2a19165. Then `docs/PRIVACY.md` and `LIMITS.md` got the live URL and the guest keys, `NUMBERS.md` the hosted cap, and `ux.spec` expects 17 limits on the testnet build (the guest limit is listed now that guests are published).

```
pnpm test 33 passing; core 44 pass; keeper 12 pass; scripts 17 pass; build, tsc, check-dist OK
e2e clarity replay ux shell truth, chain-97 build, read only: 58 passed, 31 skipped, 1 failed (the count of limits above); ux.spec again after the correction: 3 passed, 8 skipped. Commit 629ea49 lacks an import in ux.spec, so its CI run was cancelled; the next commit has it
```

**The live site is built from the newest commit on `main` that touches the site;** the `pages` workflow run names it: `gh run list -w pages.yml --limit 1 --json headSha,conclusion`. At the time of writing it is 629ea49. The commit after it changes only a test and this log, so it does not redeploy.

## M3: brand applied, outsider column fixed, golden path and recording with the final look (2026-12-27)

Web code of everything below marked "final": a094bd0. Later commits touch README, evidence and this log only.

**Brand** (2f18d46): tokens, window glyph on the sealed pill, mark, favicon, cover and OG tags, first-screen copy, README hero. Looked at in 1366x768, 390x844 and 1920x1080 capture mode; no sideways scroll at 390, nothing under the face cam (all nine beats of the recording say so in cuts.json).

**Fixes, each found on the real site or in the frames**

| What was wrong | Commit | Check |
|---|---|---|
| The outsider column dropped the visitor once the next round had members | 9e16c61 | `visitor.spec`: failed on the old component, passes now; passes on the live site |
| It said "joined" of a wallet that had left, until the read arrived | 3824abb | new test in `clarity.spec`, fails on the old code |
| Pool total and "not settled" count stayed old after a settlement | 3824abb | same test |
| "Now: 500.01 U" beside "No interest to show yet" | a094bd0 | golden A7 on chain 97: exact figure below one cent |
| Staging stopped when the keeper workflow was already off | c069562 | unit test |

**Golden path on BSC testnet, one run each, 10 of 10 both times**

| Beat | 02:15 UTC, code 9e16c61 | 03:31 UTC, final code |
|---|---|---|
| A1 | pass, 5.2 s | pass, 2.8 s |
| A2 | pass, 55.4 s | pass, 45.7 s; pay 0x0c937d04cfb28e45577566388dc16a7325306efa312d1697c29f14d65f598e01 |
| A3 | pass, 2.2 min | pass, 2.1 min; close 0x63c160ceeaf0e06d804c901c6314149542fefcbb5f07da892de72ee6d00fb9ab, settle 0xb0f85c9e6091cb916aafaada2e238a17c986626a248c3a2f0674becf76f86ee0 |
| A4 | pass, 6.4 s | pass, 6.8 s |
| A5 | pass, 52.0 s | pass, 47.7 s |
| A6 | pass, 13.4 s | pass, 13.5 s |
| A7 | pass, 20.6 s | pass, 20.8 s |
| A8 | pass, 54.2 s | pass, 54.8 s; cash-out 0x59f98a33f8e56744af9cfbcb2080fafec89a34d1025f2799c593c4500e8b52c6, 0x03769b07a6c79dd027b737f103cc2b57aa473bf90efdeebec76684598ff2defd |
| A9, two tests | pass | pass |

These ran against a local preview of the chain-97 build, not the Pages address. Evidence: `staged/netted/cashout-04` and `-07`; all pass `verify:run --observer`.

**Recording** (`shots/capture-97-final`, cut 134.1 s, code 3824abb, round 39): pay 0x6d86922fdf85513963c7685c18b5df9c950e01050c9206b0602abb95bca1ab3e, close 0xa7a2a28a336ed240bc0568f6f9dc8f8ae313d85cf2a2dfc4714a4b2ea96078e2, settle 0x47ba53aac8720b9c9c05114eba7c7a104692bdf4281814e2309c61a708981972, cash-out 0x96fe3e0e78ff229b2a29d924d8321cd8d56486158ef0575a9609a6fcf81a0e4a and 0xe0ec9076f19470b459812fa1d23472ba6635b506e93b41c978d29c510d197c3f (`-06` files). A7 filmed again with a094bd0, read only: "Interest so far: 0.0052 U, less than one cent". By then the house was seated in round 40, so its outsider column differs from A6's. Frames of the cut looked at every 1.2 s: no false sentence found. The first take (`capture-97-take1`, `-05` files) has three; do not use it.

**Guest on the live site**, 02:57 UTC, code 3824abb: one whole browser run passed (3.6 min) with the hosted keeper; `guest-02.json`, 19 transactions. The attempt before it failed on a line I had added to the test for pictures; it sent nothing.

**Hosted keeper.** Never two at once: staging switches the workflow off and cancels its job; a local keeper without house and top-ups served the filmed round; `--resume` switches the hosted one on again. Schedule: 0 scheduled runs so far. Only the 01:23 slot fell while the workflow was on, and it did not start; at 02:23 and 03:23 my stagings had it off. No overnight behaviour can be concluded from that. All jobs were started by hand; none reached its full 5 h 50 min. A job that starts the next one itself would close the gap, but needs `actions: write`: the owner's decision.

**Gas, test BNB.** Deployer 0.040205 before, 0.026299 after: four stagings of about 0.0027 each, and 0.002987 to the keeper at 03:53 UTC (0xfb315442b36abdb6cee0e0f31213f10b54482d094bfbf18f1a7033eb9f51a50e), because the hosted keeper had refilled the house wallets and was down to 0.0020. Keeper 0.008424 before, 0.003590 after that and one more refill. A guest visit costs about 0.0017 in all, so the keeper is good for about two before somebody funds it again.

**CI** on 8a6883b failed in one test of 86: `clarity.spec` looked for "Cy" and also found the page's own random address, which ended in "c" before the badge "you". The test now looks at the start of the line; the site was right.

**Unproven or open**
- Interest of 0.01 U on the old deposit: expected about 07:45 UTC. Then `pnpm capture --beat A7 --out ../shots/capture-97-final` films it and sends nothing.
- BscScan shows the recorder a bot check: the A1 and A4 shots on BscScan have to be recorded by hand.
- Scheduled keeper starts and the handover at 5 h 50 min.
- Of the two public nodes the scripts use, at least one refused requests (403) for under a minute at 03:37 UTC and a script stopped with "no RPC answered"; the repeat worked.


## FIX-6: code review, keeper succession, panel 3 (2026-12-27, branch `fix6`)

Nothing was sent on chain 97 or 56; contracts unchanged; no secret, account or service added; no workflow started or stopped. Not on `main`: merging deploys the site and makes the keeper changes live.

| Finding | Fixed in | How it was checked |
|---|---|---|
| A1 typed amount shown as moved | 98fde08, a439521, 7910de8 | Pay, join, leave, cash-out and exit in public now read back what the transaction moved. Zero: "Nothing moved". Unreadable: "amount not checked" with a button, also in the CSV. `confirmed.spec` lets a second session use the same wallet between the page's balance check and its transaction: payment, join and cash-out each move zero and none is shown as sent or arrived |
| A2 guests use up the daily gas; one empty house wallet ends the job | 514cf1d | `guestCap`: guests get at most half of the cap. Only an empty keeper stops the job. Keeper test (100 drains) and stage test (house wallet empty: the waiting round is still closed and settled, exit 0) |
| A3 encryption asks one host only | 98fde08 | The SDK reads through our fallback transport. Node, chain 97, throwaway key, first host dead: `encrypted 0xc998d684… 11224 ms`. Browser: a build for chain 97, first host refused 838 times, every send blocked in the test: the page encrypted a payment and got as far as handing over the signed transaction (once by a throwaway test, not in the repo) |
| A4 refused settlement | 514cf1d, a439521 | Keeper: a contract refusal is logged, not counted as a failed pass; up to 80 older rounds are finished or rescued. Stage test with a mock Venus that refuses, four rounds later: rescued. Page: `confirmed.spec`, the round is on the page two rounds later, with "Rescue round N" on top |
| P2-1 guest private dollars without a limit | 514cf1d | 12 refills a day |
| P2-2 ambiguous send | a439521 | Any error after sending, other than a revert, a rejection or no gas, adds that the last step may have gone through. By reading only |
| P2-3 throwaway key lost | a439521 | The key stays in the tab; `?guest=` is dropped after use. `confirmed.spec` |
| P2-4 one unfinished cash-out remembered | a439521 | No second one starts before the first is finished; the hash is kept from the moment of sending. `confirmed.spec` |
| P2-5 `Math.random` | 514cf1d | `crypto.getRandomValues` |
| P2-6 figures in the public log | 514cf1d | Decimal figures are cut from logged errors, with a test |
| P2-7 action pinning, key files | f301b7b | `pnpm/action-setup` pinned by commit in all three workflows; key files deleted at the end of the job. GitHub's own `actions/*` stay on their major version: rejected, they are the platform's |
| B keeper succession | f301b7b, 7abb6bc, f2ecb31 | A second job `next` starts the workflow again after success, failure or a time-out (after the last two 20 minutes later, with a warning on the run's page). A run that somebody cancels starts none: that is how one stops it, and the README says so. It works, only while `KEEPER_APPROVED` is `true`. It alone has `actions: write`, and has no keys and no checkout. No pull request trigger; forks have neither variable nor keys. A test reads the file. **Not seen on GitHub yet** |
| C false "could not finish" banner | a439521, fd34ccb | `seats.ts`: from the members of the open and the last round and the chain's clock. For 180 s after a close with the house in it: a calm note. Unit test and `clarity.spec` |
| C replay first when nobody is there | a439521 | `clarity.spec` on the chain-97 build with an empty round |
| C four-member round leads | a439521, 7abb6bc | Home line, replay story and README use `netted-07`; the three parts are about the same Ben. Browser tests against chain 97 |

While testing, two mistakes of my own were found and fixed: the house list also names wallets of another deployment, so "every house wallet was here" was never true (fd34ccb); "Sent" appeared before the balance followed (7910de8).

### QA round 5

All in dc5c4ee unless noted.

| Finding | What changed | Test |
|---|---|---|
| P1-1 keeper never started by the schedule | See B. The README states what was seen: nothing from the schedule by 05:24 UTC on 27 December, although the workflow was on at 04:23 | keeper test; not seen on GitHub |
| P2-1 scroll position kept | A new page opens at its top; going back is left to the browser | `shell.spec` |
| P2-2 guest has no first step | The numbered steps stay, "Add to the pool" is open with 100 filled in and "Start here"; "Close round" only for members of the round. A finished round of an earlier visitor with the same guest wallet does not count (a800564) | `clarity.spec` |
| P2-3 wait or press? | "Nothing to do for now", and when it takes long "press the button, one press pays everyone" | `clarity.spec` |
| P2-5 no node answers | One full stop; 80.00 and the proof line stay, marked "Our record of (date): the chain is not answering now" | `clarity.spec`, chain-97 build |
| P2-6 run list | Date, round, members, "joins and a leave netted"; no "test cast" | `clarity.spec` |
| P2-7 16 px text | From 1600 px width: text 18, labels, quote sources and footer 16. The recording layout is untouched | `shell.spec` |
| P2-8 test harness | Pages of every browser context stay in the site's folder (9076779) | `shell.spec -g signers` against the live site |
| "member" for a wallet that never joined | Only for wallets in a round shown | by reading only |

### Checks on the final code

At a800564, the last code commit:

| Command | Result |
|---|---|
| `pnpm e2e`, local mock chain (8646) | 93 passed, 74 skipped (they need chain 97 or a flag), 0 failed |
| `pnpm e2e clarity replay shell ux truth`, build for chain 97, reads only | 90 passed, 33 skipped, 0 failed |
| `node --import tsx --test scripts/test/*.test.ts` | 20 of 20 |
| `pnpm build`, `node tools/check-dist.mjs`, `pnpm check:commits` | OK |

At dc5c4ee, one commit earlier (after it only `web/` and one browser test changed):

| Command | Result |
|---|---|
| `pnpm test`, `pnpm --filter ./test typecheck` | 33 passing, OK |
| core tests, keeper tests | 44 of 44, 15 of 15 |
| sim | 34 of 34 cases |

On the way: the full browser run at dc5c4ee had 2 failures (the guest's steps after another visitor's round; `/app` 2.26 screens long, limit 2.2), both fixed in a800564. The script test for staging failed once in that series because it refuses to run within a minute of a keeper's pass, and the browser tests had just run one; after a pause it passed.

`FLOAT_SITE_URL=https://leonardoryuta.github.io/float-pool pnpm e2e shell.spec`: 11 passed, 3 failed. The 3 test what only this branch has (four-member proof line, scroll to the top, 18 px), and the site is still `main`. **Repeat it after the merge; all 14 should pass.**

One earlier full browser run is not counted: the QA agent stopped its chain by mistake (process 5456). Everything here ran on a fresh one.

### Open

- After a new guest wallet is chosen the page can still say "See what you hold now" about the previous visitor's round, above the first step. True, but a second call to action.
- The succession is proven on GitHub only by a job reaching its end: look for a `workflow_dispatch` run by `github-actions[bot]` after 5 h 50 min. `actions: write` for that one job is new; the owner should agree to it on merging.
- The job that runs at merge time is the old one and starts no successor: after merging start the keeper once (`gh run cancel` the old run, `gh workflow run keeper.yml`).
- `KEEPER_TOPUP_DAILY_CAP` is 0.005: guests now get at most 0.0025 a day, two to three refills. Raising it is the owner's choice.
- Zama's key check still uses the SDK's own single Ethereum Sepolia host. Its setting takes an address, not our transport.
- The page looks 60 rounds back for a member's stuck money, the keeper 80.

## FIX-7: the board's verify findings and QA round 6 (2026-12-27)

Branch `fix7` from 85a23de. No transaction was sent on any public chain, no contract changed, no workflow started or cancelled. Commits are named in the log of the branch; the web items are in one commit ("Web: why there are rounds ...").

| Item | Status | What changed | Evidence |
|---|---|---|---|
| 1 why rounds (product-22, story-3) | FIXED | One explanation (`copy.ts`) on the home page and in part 2 of the replay; README and PRIVACY.md say the same at length. The board is right that a round can be skipped: supply at Venus alone, wrap the vU, pay sealed. Said in the README (table), PRIVACY.md, LIMITS.md and on the Limits page | New unit test in `members.test.ts`, mock chain. Not done on BSC testnet, and PRIVACY.md says so |
| 2 payee's arrival (design-17, product-23, P2-4) | FIXED | "See it as the person you paid" opens the balance by itself: "Received from X: N U" first and large, before that "Reading the last payment you received", then what to do with it. No numbered steps, no "Start here". Any other wallet sees the received line first too, once it asks | `clarity.spec` |
| 3 "ever decrypted" (story-2) | FIXED | "was made public" in the app, the capture filter and the specs | `golden-path`, `truth`, `clarity.spec` |
| 4 GhostLend (story-1) | FIXED | One table for round panel and replay, and in the README: GhostLend already nets and opens only net and direction. Read in its source (`GhostGate.sol`), not run | Specs count four rows |
| 5 earning visible (product-24) | FIXED | Balance card leads with the pool balance, "earning on Venus"; private dollars "not earning" and the sum below. Home: 500.00 U of round 1 is worth 500.0099 U now, from the round's public share price and Venus's rate, nothing decrypted | `clarity.spec` on the chain-97 build |
| 6 guest's first screen (design-15) | FIXED | The form comes before the balance and is the only main button; its button ends at 668 of 768 px on the chain-97 build | `clarity.spec` |
| 7 FHE named, delta first (sponsor-16, judge-eye-12) | FIXED | "380.00 U moved, Venus saw 220.00." within 1366x768. FHE named where the netting is explained, home and replay. The cover image is unchanged | `clarity.spec` |
| 8 next job, health (engineering-15) | FIXED | `next` tries five times, a minute apart. `pnpm health` reads the hosted runs from GitHub's public API (or `gh`), exits 1 when none runs or waits | Keeper tests; `pnpm health` run against the live repository, read only. The retry was not seen on GitHub |
| 9 cleanup trap (engineering-16, P2-1) | FIXED | A run file that exists or an occupied open round stops a scenario before it touches the keeper. The 2,000 U check and warning are gone | Keeper test on the order of the calls; `scenario cleanup --dry-run` refuses at once |
| 10 signatures (sponsor-12) | FIXED | One signature for both balances and the pool's pending amounts, valid 30 days; the page's count follows | `tsx scripts/signatures.ts --local`, `ux.spec`; on chain 97 with a published guest key: shares and dollars opened with 1 signature. A real MetaMask was not tried |
| 11 Zama findings (sponsor-13) | FIXED | Clock skew (`scripts/spike/clock-skew.ts`, run at 0, 10 and 30 s) and equal handles (operands swapped back, the safety test failed, contract restored) replace two weak items, now setup notes. No issue filed upstream | docs/FINDINGS.md |
| 12 P2-5 replay without RPC | FIXED | The 220.00 is called our record with its date; nothing says "from the chain now" unless it was | `clarity.spec` |
| 12 P2-6 sizes | FIXED | From 1600 px on addresses and seals on /app are 18 px or more | `clarity.spec` |
| 12 P2-7 four 400s | FIXED | They were `eth_fillTransaction`, which viem tries before a send and none of our three hosts has. It is answered in the page now | Browser on the chain-97 build with sends blocked: 2 before, 0 after |
| 12 P2-8 | FIXED | README step 4; `pnpm position` matches wallets by address as well as label. The repository's description is the owner's | by reading |
| 13 licences (compliance-14) | FIXED | The build appends the full licence text of all 33 bundled packages and fails when one has none; `check-dist` looks for them; linked from the Limits page | `pnpm build`, `check-dist` |

### Checks on the final code

At the commit "Balance card: the link to the join sits in its line ..."; after it only this log and AI_USAGE.md changed.

| Command | Result |
|---|---|
| `pnpm e2e`, fresh local mock chain (8746) | 93 passed, 77 skipped (they need chain 97 or a flag), 0 failed |
| `pnpm e2e clarity replay shell ux truth`, build for chain 97, reads only | 93 passed, 33 skipped, 0 failed |
| `pnpm test`, `pnpm --filter ./test typecheck` | 34 passing, OK |
| core, keeper, scripts tests | 45 of 45, 17 of 17, 20 of 20 |
| `pnpm sim` | 34 of 34 cases (run before the last two web commits; contracts unchanged) |
| `tsc` for the root, `web`, `e2e`; `pnpm build`; `check-dist`; `check:commits` | OK |

On the way: `/app` was 2.21 screens long against a limit of 2.2 in two runs; the card was tightened, the limit kept.

### Open

- The film was recorded on the earlier screens: the home page, the balance card and the payee's page look different now. `pnpm capture` was not run here (it sends transactions); only its caption filter was changed.
- A payment between two guests and the payee's page were seen on the mock chain only, because no transaction was allowed on BSC testnet.
- The keeper job that runs now was started from the old workflow file, so its hand-over has one try, not five.
- `pnpm scenario` still needs the operator to stop the keeper by hand while the house sits in the open round. It now says that before it touches anything.
- `web/public/cover.png` does not show the netting difference (judge-eye-12 names it too).

## FIX-8: QA round 7 (2026-12-27, branch `fix8`)

Branch `fix8` from 9c15ca6. No transaction was sent on any public chain, no contract changed, no workflow, variable or setting touched. The keeper is off by the owner's choice until the judging window; the site has to be true with it on and off, without a new build.

| Finding | Status | What changed | Evidence |
|---|---|---|---|
| P0-1 "Nothing to do for now" with the keeper off | FIXED | No timer and no guess left in `next.tsx`. A member of a round of three is told at once "Next: finish it", with the main button. Our keeper is named only as "does it too, but only while it runs", with how long ago the last round closed when that is over ten minutes. "Pay out this round" is there at once too, as the second button | `clarity.spec` "keeper off: a guest joins ...", `ux.spec` "after joining ..." |
| P0, a round that nobody can finish | FIXED | "You could not finish a round here right now" comes at once, with the replay as the main button; joining is the second one, also for a guest who has chosen a wallet, and the form says that a join would only wait and that paying works. One house wallet alone no longer counts as company. Who joins all the same reads that nothing happens until others come, and can take it back | `clarity.spec` "with nobody ..." on the mock chain and on the chain-97 build (reads stubbed to an empty round), `seats.test.ts` |
| P1-1 README describes the keeper as running | FIXED | It runs in the judging window (planned 13 to about 22 January 2027) and during the team's own test sessions; at other times, recorded rounds and whatever is seated. Said in "Try it", "What is running", LIMITS.md and SAFETY.md | by reading |
| P2-1 `pnpm health` | FIXED | Reads KEEPER_APPROVED through `gh`; says "switched off on purpose" and gives the command that really starts it; says so when it cannot read the variable. Exit 1 stays | Keeper test; run read only against the repository |
| P2-2 "We refill it" | FIXED | "Our keeper refills it only while it runs, up to a daily limit", on the card and in README and SAFETY.md | `clarity.spec` |
| P2-3 stale README sentences | FIXED | One hand-over seen (run 52106283892, started by `github-actions[bot]`, 12:09 UTC, cancelled by us) and one scheduled start (11:17 UTC); nothing more is claimed | `gh run list`, `gh run view` |
| P2-4 "take seats about a minute later" for 3 minutes | FIXED | Said as a condition, with what happens if the keeper is off. Who was in that round gets it as one line, everybody else as the panel | `clarity.spec` |
| P2-5 repository description ends "(work in progress)" | NOT DONE | A GitHub setting, so the owner's: `gh repo edit LeonardoRyuta/float-pool --description "Confidential Venus pool on BNB Smart Chain testnet using the Zama Protocol"` | |

The new test found one more: a guest wallet that an earlier visitor had used in the last round was treated as that visitor, and the next one was told to start by joining. It now counts only what this browser sent.

### Checks

On the final code; after it only this log and AI_USAGE.md changed.

| Command | Result |
|---|---|
| `pnpm e2e`, fresh local mock chain (8747) | 94 passed, 77 skipped (they need chain 97 or a flag), 0 failed |
| `pnpm e2e clarity replay shell ux truth`, build for chain 97, reads only | 93 passed, 34 skipped, 0 failed |
| `pnpm test`, `pnpm --filter ./test typecheck` | 34 passing, OK |
| core, keeper, scripts tests | 45 of 45, 17 of 17, 20 of 20 |
| `pnpm sim` | 34 of 34, exit 0 |
| `tsc` for the root, `web`, `e2e`; `pnpm build`; `check-dist` | OK |

A first full e2e run had one failure: an older test expected "Start here: join" in an empty round, which is what this change stops saying. That test now seats the house first.

### Open

- The texts are on the live site only once this is merged and deployed; no live guest visit was made (no transactions here).
- Film and capture were not run. While recording (`?capture=1`) the pay-out button stays hidden as before; the banner of a member in a round of three now shows the main button at once.
- After the window README and LIMITS.md still name its dates; they say "planned".

## FIX-9: QA round 8 (2026-12-27, branch `fix9`)

Branch `fix9` from 5db8cd9. No transaction on any public chain, no contract changed, no workflow or setting touched.

| Finding | Status | What changed | Evidence |
|---|---|---|---|
| P0-1 "You could not finish a round" above "Finish this round" | FIXED | The note is left out while an earlier round waits to be finished. That round comes first in the box at the top, also for a visitor without a wallet or not in it | `states.spec` 1; `status.test.ts`, last test |
| P0-2 slow Zama, refusing Venus, "being decrypted" with nobody at work | FIXED | Sentence, button, net line, step bar and the outsider's line come from one pure function, `status.ts`. A cause is named only when this page saw it: its own request, open for N s, or its own settlement, reverted with that reason | `states.spec` 1 and 2; `status.test.ts` over 154 cells |
| P2-1 refused settlement: banner says only "finish it" | FIXED | Who refused, when, that nothing moved, from when rescue is open, and "Try to settle it again". Kept for the tab, so also after a reload | `states.spec` 3 |
| P2-2 repository description | NOT DONE | The owner's GitHub setting | |

The table is docs/STATES.md: written from the code, and a test fails when the two differ.

Deviation from the brief: "decryption requested and pending", "decrypted, awaiting settle" and "refused" cannot be read from BNB Smart Chain. `close()` marks the net decryptable in its own transaction, the request goes to Zama off chain, and a settlement refused by a node before it is sent leaves no trace. The page knows these three only for itself; for anybody else's it says "closed, not settled". The table says so, and lists what may be going on unseen.

Checks, all on the final code: `pnpm e2e` on a fresh local chain 97 passed, 77 skipped (they need chain 97 or the recorder); `pnpm e2e clarity replay shell ux truth` on the chain-97 build 93 passed, 34 skipped; `pnpm test` 34; core 45; keeper 17; scripts 26 (`status.test.ts` is 6 of them); `pnpm sim` exit 0; typecheck of root, web, e2e and test; `pnpm build`, check-dist, check:commits.

Not done: the repository description (P2-2). Not tested: a refusal on the live chain, and a slow answer of the real Zama network; both were made on the mock chain (Venus's fail code, held-back requests).

## FIX-10: QA round 9 (2026-12-27, branch `fix10`)

Branch `fix10` from 9addc70. No transaction on any public chain, no contract changed, no workflow or setting touched.

| Finding | Status | What changed | Evidence |
|---|---|---|---|
| P1-1 an unsettled round older than the previous one is half lost | FIXED | The page reads which of the last 62 rounds still hold somebody's money, for every visitor and not only for its member (one Multicall3 question on the testnet). Such a round has the box at the top, its button and its own panel, and the "could not finish" note stays away | `states.spec` 4 (member, visitor, wallet in neither, member who has joined again); `status.test.ts` |
| Other states the table lacked | ADDED | Older and closed, refused, late, or settled and unpaid; several at once: `pickRound` in `status.ts` says which is in the box, and the box names the others. 18 situations in the table, each tested | docs/STATES.md, "Several rounds at once"; `status.test.ts` |
| P2-1 gaps in docs/STATES.md | FIXED | Rows for one member, and for one who is not a house wallet; a payee reads it in the panel; wrong network and no connection | docs/STATES.md |
| P2-2 repository description | NOT DONE | The owner's GitHub setting | |

Limit, also in docs/STATES.md: a round that has waited through more than 62 newer ones is not found by the page.

Checks on the final code: `pnpm e2e` on a fresh local chain 98 passed, 77 skipped; `pnpm e2e clarity replay shell ux truth` on the chain-97 build 93 passed, 34 skipped; `pnpm test` 34; core 45; keeper 17; `pnpm sim` 34 PASS, exit 0; typecheck of web, e2e and test; `pnpm build`, check-dist, check:commits. The older-rounds read was also run against BSC testnet, read only: 47 rounds in 0.6 s, none waiting.

Scripts: 28 of 28, but on the second run. In the first, "demo:stage --fresh stages right after a rescued round" failed once (`DECRYPTION_FAILED` in a user decryption on the local mock) while a build ran beside it. The same code then passed four times out of four (the whole suite, and that test alone three times). This branch does not touch the code under that test. The cause is not known.

Not tested: an older round on the live chain, because none waits there.

## NYM-1: private network mode over the Nym mixnet (2026-12-27, branch `nym`, not merged)

**GO.** On chain 97, over the mixnet only (Content-Security-Policy on, direct requests refused), a guest wallet that signs in the page opened its balance, joined the open round, took the join back and paid 1.00, twice; a third run did the same directly for comparison. Hashes, times per step, and why the chain itself cannot prove the way: `docs/NYM.md` section 7. Per request and per host: `evidence/nym/`.

Proof that nothing left directly: Chromium's own net log of both mixnet runs holds, besides the page's host, only `validator.nymtech.net` and one gateway on port 9001. The direct run holds the BSC node, Zama's relayer, Zama's file host and the Sepolia node.

Built: `packages/core/src/route.ts` (one fetch for everything, reads in few requests, every other way out throws), `web/src/app/route.ts` (tunnel, connection check with retry, keep-alive, encryption worker under the page's policy), the policy in `web/index.html`, the switch in the wallet chooser and the strip under the top bar, a copy of Zama's public key files, `docs/NYM.md`, `docs/PRIVACY.md`, README, notices.

Found on the way:
- One of the exits lets small requests through and loses everything above about one packet. A 63-byte probe did not see that. The probe is 4 KB now.
- A gateway can be down. Both cases: the page reloads for another, up to four tries, then asks. In the last 25 visits 3 needed a second try and all got their figures.
- `tools/check-dist.mjs` hung for minutes on Nym's 18 MB file, because of its e-mail pattern. That would have stopped the deployment. It now takes 25 seconds.
- Vite's command lock allows one `vite preview` per checkout.

Checks: `pnpm test` 34; core 52 (7 new); keeper 17; scripts 26; `pnpm sim` 34 cases, exit 0; typecheck of test, root, web, e2e; `pnpm build`; check-dist; check:commits; `tools/zama-keys.mjs --check`. `pnpm e2e` on a fresh local chain: 96 passed, 79 skipped, 2 failed, both in `visitor.spec`: the house keeper did not start in time while this computer's disk was saturated (`node -e 1` took 8.7 s). Run again once the disk was calm, both passed (2 of 2). On the chain-97 build `private-network clarity replay shell ux truth`: 95 passed, 35 skipped. The new test failed in its first full run, which is how the exit that loses large requests was found; it passed in the four runs after that.

Transactions: nine, all of guest wallets 2 and 3, about 0.00067 tBNB of the 0.004 allowed. The deployer was not used (0.019886 before and after). **Nothing of this package is left seated**: round 47 is open with house 1 and house 2, as before.

Open:
- Join and payment were not repeated on the final build. Afterwards came: receipts and blocks kept, fewer round times read, connection check. A top-up of guest 2 and a soak of twelve more payments were planned; the agent's permission check refused them, so they were not done.
- Guest 2 has 0.000375 tBNB, enough for one more visit (about 0.000235); guests 1 and 3 have about 0.00078.
- The tab crash of the very first visit is unexplained. It did not come back in more than 60 visits.
- `wss:` cannot be narrowed in the policy, so a WebSocket opened inside Nym's own worker would not be stopped.
- Not tried: phones, Firefox, Safari, the live site (not deployed).
- The site grows from 11.8 to 39.7 MB on the server. Visitors who leave the mode off load 13 KB more.

After merging FIX-10 (one import in `queries.ts` had to be put back): `pnpm e2e` on a fresh local chain 99 passed, 79 skipped, none failed; `private-network clarity shell ux truth` on the chain-97 build 58 passed, 35 skipped; scripts 28 of 28; core 52; check-dist. The joins and payments over the mixnet were not repeated on the merged code.

## FIX-11: QA round 10 (2026-12-27, branch `fix11`)

Branch `fix11` from 1a6ecd3. No transaction on any public chain, no contract changed, no workflow or setting touched.

| Finding | Status | What changed | Evidence |
|---|---|---|---|
| P0-1 "newer rounds have closed" after exactly one | FIXED | `passed` is a count: none says nothing, one "a newer round has", more "newer rounds have". Every other count in `status.ts` looked at too: "1 member", "a moment" for less than half a second, and the median is called a median instead of "recent rounds took" | `status.test.ts` "numbers: none, one and more" over counts 0 to 4; rows for one and for two newer rounds in docs/STATES.md; `states.spec` 4 |
| P2-1 at work after "Disconnect": no row | FIXED | Rows for it; the page has no button then | docs/STATES.md; `status.test.ts` |
| P2-2 a round that has paid you comes before one that holds your money | FIXED | `pickRound` puts rounds with your money in them first | two new rows, tested |
| P2-3 one old unpaid payout hides the "could not finish" note for everybody | FIXED | It does so for whoever is owed, and for everybody only in the first minute (`comesFirst`) | `status.test.ts` |
| P2-4 flaky staging test | FIXED, cause found | see below | |
| P2-5 "round 2 and 4" | FIXED | "rounds 2 and 4", "rounds 2, 4 and 5" (`listRounds`) | `status.test.ts` |

The flaky test. A chain that starts slowly keeps its clock behind for good. The SDK stamps a decryption permit with this computer's clock, and the mock verifier refuses a stamp later than the last block. Mining a block first, as the tests do, does not help when the block is as late. Measured on the old code with four busy processes and a package install on four cores: the chain was ready after 263 s and 80 s behind. A permit stamped later than the chain's clock gave the very error, with `CleartextErrorStartTimestampInFuture` under it. The failed runs themselves had not recorded that inner reason, so the link to them is the same outer error, the same place and the same load. `pnpm local` had a remedy for this and the test chain (`test/safety/chain.ts`) had not. Now both set the clock 30 s ahead before they are used (`test/lib/clock.ts`). With six busy processes it then stayed 30 to 58 s ahead for the minute measured. The tests stop at once with a plain message if the clock is behind. No retry was added. The real Zama network is not concerned: this is the mock's clock.

Checks on the final code: `pnpm e2e` on a fresh local chain 98 passed, 77 skipped; `pnpm e2e clarity replay shell ux truth` on the chain-97 build 93 passed, 34 skipped; `pnpm test` 34; core 45; keeper 17; scripts 30, first run, with a build beside it; `pnpm sim` 34 PASS, exit 0; typecheck of web, e2e and test; `pnpm build`, check-dist, check:commits. The staging test alone beside six busy processes on four cores: 3 of 3, each taking 5 to 7 minutes where an idle machine needs about one.

Open: on a machine that busy the keeper tests can still run into their own limit of 80 s for one step, as QA saw once ("not within 80 s"); that limit is as it was. The repository description is the owner's.

## NYM-2: fixes after the code review of branch `nym` (2026-12-27)

The review: 2 P0, 4 P1, 9 P2, verdict "merge after fixes".

| Finding | Status | What changed | Evidence |
|---|---|---|---|
| P0-1 a private tab can reload itself into a direct connection | FIXED | The choice belongs to the tab (`sessionStorage`, and `?route=nym` in the address of a private tab). `localStorage` only decides how a new tab starts, and only ever says private | `private-network.spec`: "a private tab stays private whatever another tab, a link or a reload does" |
| P0-2 a second tab never connects; retries keep the gateway | FIXED | A Nym client with a random name at every load. Stored keys of closed pages are deleted, those of open tabs are kept (Web Locks). "See it as the person you paid" opens a private tab from a private tab | same spec: "two private tabs work at the same time, and a reload takes another gateway" |
| P1-1 turning it off exposes the wallet just used | FIXED | Says what becomes visible to whom, names the wallet, asks again, signs the wallet out before the reload | same spec: no request after the switch holds the wallet's address |
| P1-2 only the faster run quoted | FIXED | App and README give every run. With the run of P1-3 there are three, so the app says n = 3, the range and the date | |
| P1-3 join and payment not repeated | DONE | One balance read, one join, one payment on the build of `ee8a753`, in a browser profile used before | `docs/NYM.md` section 7 |
| P1-4 `?route=direct` turns it off for good | FIXED | Nothing in an address turns it off; the parameter is ignored and removed | first test above |
| P2-1, P2-2 resolvers and exit missing | FIXED | Rows in `docs/NYM.md` | |
| P2-3 "they differ" does not show a Nym exit | FIXED | The test looks the address up among the exits of Nym's directory and fails if it is not there. The three earlier addresses are listed there too | `evidence/nym/` report |
| P2-4 faucet | FIXED | App, `docs/NYM.md`, `docs/PRIVACY.md` | |
| P2-5 "before any library loads" | FIXED | "before any request" | |
| P2-6 the lookup of a lost broadcast also runs with the switch off and in the keeper | STATED | Here: `eth_sendRawTransaction` that fails is looked up by hash up to three times, 1.5 s apart, everywhere `freshRequest` is used, the keeper included. "Already known" is no longer a failure; a real "nonce too low" shows at least 4.5 s later. The hosted keeper is off and was not started; the keeper's 17 tests and the browser tests with a local keeper ran on this code | |
| P2-7 the switch works during an action | FIXED | Disabled while something is on its way, unless the connection has stopped | the run of P1-3: disabled during the join |
| P2-8 sizes | FIXED | Measured again | `docs/NYM.md` section 9 |
| P2-9 not verified on GitHub Pages | OPEN | Cannot be checked before the deployment. App and docs give both sizes. After the deployment: `curl -sI -H "accept-encoding: gzip"` on the `dist-*.js` file | |

**The core suite does not hang when the contracts are compiled:** 52 tests in 18 to 43 seconds here (three runs). Without `pnpm compile` it hung for ever, which is what the reviewer and an earlier run of ours saw: the test's node was already listening when its script failed for want of `contracts/out`, so the process stayed and the test waited. Now it fails at once and says "run `pnpm compile` first", and any other failed start ends after three minutes.

### The run on chain 97

Guest 3 pays Guest 2, over the mixnet only, 20:47 to 20:51 UTC.

| Step | Time | Transaction | Fee |
|---|---:|---|---:|
| First pool figure | 28.2 s | | |
| Show my balance | 36.4 s | none | |
| Join 25 | 84.7 s | `0xa911dbf4c798ce23ac7ab7898b472ab09c30536ae110ab4f52e2cee8fb36f4a6` | 0.0001145 |
| Pay 1.00 | 53.1 s | `0x2e7da25cb4ecb5a3697e28842625ffbda11f96a45982e7742c1881637e633b96` | 0.0000611 |

Chromium's net log: the page's host, `validator.nymtech.net`, and one gateway for each of the two tabs; nothing else (`evidence/nym/mixnet-20261227-2047.json`). Spent 0.000176 tBNB of the 0.001 allowed. No money was moved between wallets for gas. Guest 3 has 0.000599 left, Guest 2 0.000375, Guest 1 0.000780.

**Guest 3 is seated in round 47**, which is open and now has three members with house 1 and house 2: anyone can close it. There was no take back, because one join and one payment were allowed.

After this run came the sentence with the times in the app and the merge of FIX-11. Neither changes how requests travel.

### Checks, with FIX-11 merged

`pnpm test` 34; core 52; keeper 17; scripts 30; `pnpm sim` 34 cases; `pnpm e2e` on a fresh local chain 99 passed, 81 skipped, none failed; typecheck of root, web, e2e, test, core; `pnpm build`; check-dist; check:commits. `private-network clarity replay shell ux truth` on the chain-97 build: 97 passed, 35 skipped, none failed. Two runs before that one had one failure each, both in the new tests and not in the app: one expected a file of the site to be fetched after a certain moment, the other compared a random wallet address by upper and lower case.

Not done: P2-9. No round was run with the keeper on chain 97, because it is off. Not tested: Firefox, Safari, phones, the live site.

## NYM-3: fixes after QA round 11 (27 December 2026, branch `nym3` from 9d641ef)

| Finding | Status | Now | Evidence |
|---|---|---|---|
| P0-1 private mode says "the chain is not answering" while it connects | FIXED | `web/src/components/waiting.ts`, one pure function for the words. Connecting: "waiting for the private connection". Failed or stopped: the private connection is named. Ready: "being read now", and only after 45 s "not answering through the private connection". Used on home, app and replay | `scripts/test/waiting.test.ts` (4), two browser tests, one look per page at the real mixnet, below |
| same, found while fixing | FIXED | The panel "This page cannot reach BSC testnet" and "The RPC / the chain did not answer" in the explorer card, the replay step and the round's details also blamed the chain with no private connection | panel: browser test. The other three share `NoAnswer`; not driven in a browser |
| P1-1 a new tab after `?route=nym` starts direct | FIXED, by behaviour | `index.html` remembers the address like the button's choice, but only in a tab that was not private yet. So a reload of private tab B does not undo what tab A turned off | browser test: new tab private; A off and B reloaded: nothing remembered, new tab direct |
| P2-1 `docs/NYM.md` stale about GitHub Pages | FIXED | Dated 27 December 2026, asked again by us: `dist-CTiKjvMp.js`, gzip, 6,554,042 bytes | `curl -sI -H "accept-encoding: gzip"` |
| P2-2 repository description | OPEN | the owner's | |

**Why 45 seconds.** Counted from the moment the connection stands. In the 25 visits with the final connection check (`evidence/nym/visits-20261227.json`) the time from the finished tunnel set-up to the first figure was at most 34 s in the 22 that needed one try, and that includes loading the page and the check. QA saw a round's status 19 s after "ready" on the live site. A request through the tunnel is given up after 60 s. The direct mode keeps its 8 s and its words; a test pins both.

In private mode home and replay show the recorded figure at once, called a record and with the reason, instead of after 8 s.

One consequence of P1-1: a link with `?route=nym`, opened in a new tab after the mode was turned off elsewhere, makes later new tabs private again. That never sends anything directly that would not have been.

**On the real mixnet**, built site on this computer, sampled every half second for 75 s, one visit per page: home ready at 10.5 s and figures by 15.6 s; app needed a second try, ready at 40.9 s, figures by 46.0 s; replay ready at 9.9 s, figures by 13.0 s. "Not answering" never appeared. Read only, no wallet.

The browser test for "ready, in time and late" replaces Nym's client with a stand-in that answers only the connection check, and moves the page's clock. It says nothing about the mixnet.

### Checks

| Command | Result |
|---|---|
| `pnpm test` | 34 passed |
| core, keeper, scripts | 52, 17, 34 passed |
| `pnpm sim` | exit 0, 34 cases |
| `pnpm e2e` on a fresh local chain | 99 passed, 84 skipped, 0 failed |
| `pnpm e2e private-network clarity replay shell ux truth` on chain 97, read only | 100 passed, 35 skipped, 0 failed |
| `pnpm build`, `node tools/check-dist.mjs`, `pnpm check:commits` | OK |
| typecheck of root, web, e2e, test, core | OK |

After the browser runs one type moved from `route.ts` to `waiting.ts` for the root typecheck. The built main script has the same name and bytes as the tested one.

The first full local run did not finish: the computer ran out of memory, the browser crashed ("Target crashed"), 4 tests failed and 21 did not run. The table shows the complete run after it.

**Found, not fixed, older than this branch:** `pnpm e2e truth ux visitor` on a fresh local chain, without the specs that normally run before, fails the visitor's "judge path" (no house wallets in the open round within 90 s). Twice here and once on 9d641ef; it passes in the full suite. Cause not looked into.

No transaction on any public chain. Nothing installed beyond the lockfile.

## IMP-0: fix list of improve cycle 1 (28 December 2026, branch `imp0` from 01d87aa)

| Item | Status | What changed | Evidence |
|---|---|---|---|
| 0.1 the page never says that the keeper is off | DONE for an open round, **NOT DONE for a closed one** (below) | An open round with enough members, one of them not a house wallet, whose newest `lastActionBlock` is more than 30 minutes old: "Our keeper is not working now: ...". Otherwise the conditional sentence as before. Not on the rescue demo pool, and not while the notice says that the keeper has no test BNB | `status.test.ts`; five new situations in docs/STATES.md; `clarity.spec` "keeper off", with 40 minutes passed on the mock chain; this build against BSC testnet, read only, without a wallet at 1366 px and with a guest wallet at 390 px: "ready for 5 h", newest join of round 47 at 20:49:24 UTC, 5.4 h before |
| 0.2 private mode shows a thinner page unannounced | DONE | `StillReading` in `AppPage.tsx`: while the connection stands and a first read of this page is missing. Once for each wallet; it does not come back for later reads | `private-network.spec`, stand-in client: there while a read hangs, gone afterwards, never while connecting, never in the default mode |
| 0.3 Back makes the tab private again | DONE | `index.html`: Back and Forward in a tab that is direct are no choice, and the parameter goes. The same for a page out of the browser's back/forward cache. "See it as the person you paid" (`paid` in the address) writes no memory. docs/NYM.md section 2, item 4 | `private-network.spec`: off, Back twice, Forward, new tab, that link, typed address. The same test fails on the deployed site, which has the old code. The back/forward cache itself is not driven by a test |
| 0.4 "judge path" needs an earlier spec's keys | DONE | `localKeys()` runs `tools/local-keys.mjs`; the keeper's last output is printed when the test fails | `visitor` alone, twice in a row on a fresh local chain: 2 of 2 both times |
| 0.5 "so the chain was not asked" | DONE | "so the chain could not be read" | `waiting.test.ts` |
| 0.6 a failed read promises a later one | DONE | `noAnswer` in `waiting.ts`: "Waiting for the private connection. Try again once it stands." | `waiting.test.ts`; not driven in a browser |
| 0.7 "Clos / e" on a phone | DONE | The button does not wrap or shrink | `clarity.spec` at 390 px; fails on the deployed site |
| 0.8 `/replay` at the left edge | DONE | `/replay` and `/limits` centred, not in the recording layout | `clarity.spec` at 1920 px; fails on the deployed site |
| 0.9 the silence was staged | DONE | Title in `rescue-01.json` and `scripts/scenario.ts`; the link says "Our staged run on this pool" | `pnpm verify:run evidence/runs/rescue-01.json`: ok, 7 of 7 transactions; `clarity.spec` |

**0.1, a closed round: stopped, for the tech lead to decide.** The package wants the same sentence when a closed round has waited for more than 30 minutes. The code contradicts it. When Venus refuses a settlement, a running keeper leaves the round closed until its deadline, an hour after the close (`keeper/finish.ts`, `finishRound`), and with Zama's network silent it cannot settle either. The page cannot see either of the two. "Our keeper is not working" would then be false, just when something else is wrong. Such a round keeps the conditional sentence. Workaround: a sentence that names no cause ("It has waited for 40 min. Do not wait for our keeper"). Scope cut: leave it as it is.

**0.1, an open round: one known exception.** A running keeper also holds a ready round open while Zama's network does not answer it (`closeWhenReady` in `keeper/pass.ts`). If that lasts for more than 30 minutes the sentence is wrong about the cause, though "Do not wait for it" stays right. The package gives these words, so they are used; docs/STATES.md names the exception.

Acceptance 7 cannot hold to the letter: the grep for the old wording also finds this log's earlier entries and two tests that forbid a similar claim. No page, README or script has it.

### Checks

| Command | Result |
|---|---|
| `pnpm test` | 34 passed |
| core, keeper, scripts | 52, 17, 37 passed |
| `VITE_FLOAT_CHAIN=local pnpm e2e visitor`, twice on a fresh local chain | 2 passed, 2 passed |
| `VITE_FLOAT_CHAIN=local pnpm e2e` on another fresh local chain | 99 passed, 88 skipped, 0 failed |
| `pnpm e2e private-network clarity replay shell ux truth` on chain 97, read only, real mixnet included | 104 passed, 35 skipped, 0 failed |
| `pnpm build`, `node tools/check-dist.mjs`, `pnpm check:commits` | OK |
| `npx tsx scripts/test/states.ts` | docs/STATES.md written again; `status.test.ts` compares it |
| typecheck of root, web, e2e, test | OK |

Not done here: the look at the deployed site (it needs the merge) and `pnpm sim` (nothing it covers was changed). No transaction on any public chain; round 47 is untouched. Nothing installed beyond the lockfile.

### IMP-0b: item 0.1 after the tech lead's ruling (28 December 2026)

The page claims no cause that it cannot read. This replaces the 0.1 row above, both notes on 0.1 below that table, and the package's words.

- Open round, ready for more than 30 minutes, with a member who is not a house wallet: "It has been ready for 5 h and nobody has closed it. Our keeper usually closes a round like this within minutes, so the keeper is probably not running now. Do not wait for it."
- Closed round, more than 30 minutes after its close: "It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can finish it, and then everyone in it is paid out." Rescue and its time follow as before. What this page did or was refused itself is still named.
- Neither on the rescue demo pool, nor while the notice says that the keeper has no test BNB.

docs/STATES.md: the exception is gone, two rows for a closed round are new. Checks: scripts 37 passed; `VITE_FLOAT_CHAIN=local pnpm e2e clarity states` on a fresh local chain 17 passed, 0 failed (the rest skipped: chain 97 only); typecheck; `pnpm build`; check-dist OK. The full local suite and the look at BSC testnet were not repeated. No transaction on any public chain.

### IMP-0c: QA's findings on `imp0` (28 December 2026)

These sentences replace those of IMP-0b above.

| Finding | Status | Now |
|---|---|---|
| F1 (P0) a closed round was promised to be finishable | FIXED | After 30 minutes: "It closed 40 min ago and is not settled. Do not wait for our keeper: anyone can try to finish it. Once it is settled, everyone in it can be paid out. If it is not settled by 15:02, anyone can press Rescue and every member gets their exact amount back." Before that "Anyone can try to finish it. ...", in the first minute "Whoever closed it may go on and try to settle it; anyone else can try as well." Headlines: "Round 46 is closed. Next: try to finish it." and "Round 46 is closed and not finished yet." |
| F1, the sweep | FIXED | The keeper "usually tries too"; "You are in the round, sealed. Your private dollars arrive once it is settled. If it is not settled in time, Rescue gives you back what you put in."; the out-of-gas notice; "at any time" for taking a part back is now "until it closes". Read and left as true: the texts on safety, limits and "what is new", the README and the refused, late and settled states |
| F2 (P1) Back twice, then a reload, made the tab private | FIXED | A reload counts as no choice in a direct tab, and Back inside one document drops the parameter as well. A typed or clicked `?route=nym` still turns it on. docs/NYM.md section 2, item 4 |
| F3 (P1) a ready round did not say what closing risks | FIXED | Added to every ready round: "Once it closes, nobody can take their part back. If it is then not settled within one hour, anyone can press Rescue and every member gets their exact amount back." The time is the pool's own `rescueDelay` |
| F4 (P2) "ready for 7 h" after 6 h 34 min | FIXED | Minutes, hours and days are rounded down |
| F5 (P2) the grep for "ever decrypted" is not empty | NOT CHANGED | It finds this log, which is only added to, and two tests that forbid the phrase. No page, README or script has it |

Tests: `status.test.ts` checks every cell of docs/STATES.md for such a promise, for the way out, and for the warning before a close. `states.spec` drives an onlooker 35 minutes into a settlement that Venus refuses. `private-network.spec` has QA's steps; it fails with the previous `index.html`. Not driven in a browser: silence of Zama's network on a closed round (the page has the same sentence there, because the chain shows no difference) and the browser's back/forward cache.

| Command | Result |
|---|---|
| `VITE_FLOAT_CHAIN=local pnpm e2e` on a fresh local chain | 99 passed, 89 skipped, 0 failed |
| `pnpm e2e private-network clarity states shell ux` on chain 97, read only | 68 passed, 27 skipped, 0 failed |
| `node --import tsx --test scripts/test/*.test.ts` | 39 passed. The run straight after the local suite had 1 failure: `demo:stage` refuses to start within a minute of a local keeper's pass. Run again alone, all passed |
| typecheck, `pnpm build`, check-dist, check:commits | OK |

No transaction on any public chain; round 47 is untouched. Nothing installed.
## W1. Visitor capacity check (improve cycle 1, 2026-12-28)

Built: `keeper/capacity.ts` (new, pure), a second section of `pnpm health` (testnet only) that prints the guest visits today's balances and limits allow, every limit, and the one that binds, exit 1 below 20; the hosted keeper's state and the visit count are now reported together, neither hides the other. `GUEST_POOL_DAILY` 10 -> 24 (ten held a day under 20 whatever the test BNB). Arithmetic in `docs/NUMBERS.md`, "Visitor capacity".

Run on chain 97, reads only: `pnpm health` -> "guest visits today's state allows: 7 (at least 20 wanted). Stopped by test BNB in the keeper, house and guest wallets." (keeper 0.0093, cap 0.005; also not OK because the keeper is switched off), exit 1.

| Check | Result |
|---|---|
| keeper tests | 23 passed |
| scripts tests that need no chain (all but `stage.test.ts`), after rebasing on the fix list (9e43c6c) | 35 passed |
| `tsc -p tsconfig.json`, `pnpm build` | OK |

Not run: `stage.test.ts`, core tests, browser suites (no local chain allowed while another agent used the machine). No transaction, no variable changed.

Known gaps: today's spending of the hosted keeper cannot be read, so a fresh day is assumed; each pot of wallets is counted as one.

W1 after QA 1:
- W1-1 (P1) fixed: the code was right (four claims in the reserve, 0.00201), `docs/NUMBERS.md` was wrong. A keeper test now reads the worked example from the document and compares it with `visitCapacity`.
- W1-2 (P2) not fixed in code: a count that follows the cap needs a line in `keeper/pass.ts`, which is not W1's. At 0.005, 24 payments can take about 63% of the house's half (16% at 0.02). The corrected README and SAFETY sentences for W5 are in HQ, `improve/cycle-1/w1-readme-note.md`.
- W1-3 (P2), no change: the dated-steps paragraph is outside the repository on purpose, HQ `improve/cycle-1/w1-operations-paragraph.md`.
- W1-4 (P2): the count still follows the node's gas price, because the keeper pays that price; `pnpm health` now says so when it is above 0.1 gwei.

## W2: Nym numbers and report (28 December 2026, branch `w2` from 9e43c6c, not merged)

Status: done, except one acceptance item that the code contradicts (the logs host).

**Number first.** `docs/NYM.md` now opens, and both private-mode folds (wallet chooser and strip) say: mode off, 2,428 network-log entries for four outside servers (2,359 + 54 + 2 + 13, `evidence/nym/direct-20261227-1617.json`); mode on, 0 for those four in `mixnet-20261227-1558.json` and `-1611.json`. New `tools/nym-count.mjs` recounts it and exits 1 if a private run holds one of those hosts. As the correction says, nothing about our IP address. The counts were taken on 27 December with the mode not yet deployed, not on the live site.

**Report from the live site.** `evidence/nym/routing-report-20261228-live.md`: site, commit 9e43c6c (pages run 52232464974, success; served `index-BLkU5Af9.js`), flows, address seen, 8 of 8 bypass attempts stopped, timings. Covered: app page with the mode on, guest wallet, "Show my balance" (flows: BSC node 39, relayer 6, both mixnet). Not covered: join, take back, payment, opening a round's net; they are only in the dated runs of 27 December in `evidence/nym/` (join, take back, pay; no public decrypt), which were not repeated. No transaction. `docs/NYM.md` sections 3 to 6 follow the new report; the old one is named as older. The older four visits' `eth_call` medians are no longer quoted in section 6: I saw only the fifth in a committed report.

**Stopped on: "the logs host appears in the flow table".** The web app asks `bsc-prebsc-dataseed.bnbchain.org` only in `findTx`, when the first node refuses a block (`packages/core/src/find.ts`). Opening a balance does not use it; Zama's `health()`, the other user, runs only in scripts and the keeper. My first two tries asserted it and failed. The assertion is dropped, the report and section 1 say so, and section 4 of the report still times the host with the test's own requests.

**For 10 January:** `FLOAT_SITE_URL=https://leonardoryuta.github.io/float-pool/ FLOAT_SITE_COMMIT=<sha of the last pages run> pnpm e2e private-network --retries=1`, `FLOAT_KEYS_DIR` unset, copy `test-results/routing-report.md` to a new file in `evidence/nym/`, update sections 3 to 6. The fold's new sentence is not on the live site until the merge.

| Command | Result |
|---|---|
| `node tools/nym-count.mjs` | 2,428 and 0, 0; exit 0 |
| `pnpm e2e private-network` on the live site, first full run | 9 passed, 1 failed ("one gateway": the page had reloaded once for another connection, its state said try 2), 1 skipped |
| the same with `--retries=1` | 10 passed, 1 skipped, none retried |
| `node --import tsx --test scripts/test/{film,observer,seats,status,waiting}.test.ts` | 28 passed (safety and stage start a chain: not run) |
| `pnpm build`, `node tools/check-dist.mjs`, typecheck of web and e2e | OK |

Not run: the local mock chain and everything on it (another builder held port 8545); core and keeper tests (nothing they cover changed). No tab crash in any run.

### W2 after QA (qa-2.md: 1 P1, 3 P2), rebased on main with W1

| Finding | Status |
|---|---|
| W2-1 (P1) the key files did not go through the mixnet | FIXED in `docs/NYM.md` (first paragraph and the "Off by default" paragraph), both private-mode folds, and the README line about "Zama requests". The routing report and `docs/PRIVACY.md` make no claim that covers those files; left as they are |
| W2-2 (P2) what differs between the two sides | FIXED: the page's mixnet request counts (315 and 163, `requests[]` with `via: "mixnet"` in the two files), another wallet, earlier builds; the fold says "one join, take-back and payment, run with this off and on" |
| W2-3 (P2) "not requests" | Wording FIXED: each entry is one URL request the browser started, preflights included (read in the counting function, scratch `nym-scripts/lib.mjs`, `URL_REQUEST_START_JOB`). Counter NOT committed: it needs the raw net logs, which are not in the repository and would have to be checked for our address before they could be |
| W2-4 (P2) "one gateway" fails after a reload | FIXED: at most one gateway per try of the page's connection; the report now states the try. The committed report of 28 December is from before this edit |

| Command, after the rebase unless said | Result |
|---|---|
| `pnpm e2e private-network -g "everything goes through"`, live site, before the rebase | 1 passed, no retry |
| `node --import tsx --test scripts/test/{film,observer,seats,status,waiting}.test.ts` | 28 passed |
| `pnpm build`, `node tools/check-dist.mjs`, typecheck of web and e2e, `node tools/nym-count.mjs` | OK; 2,428 and 0, 0 |

## W3: alone beside round, and a way on from the replay (28 December 2026, branch `w3` from 9e43c6c)

| Item | Status | What changed |
|---|---|---|
| Alone beside round | DONE | `components/AloneOrRound.tsx`, on home (`why-rounds`) and in part 2 of the replay (`story-why`): one sentence, two cards, whose wallets and which days. The whole paragraph is behind "How", with the link to the contract on home and Ben's 80.00 in the replay |
| A way on from the replay | DONE | A primary button to `#/app` directly under the third card (`replay-try`) |

**Sentences on screen.** Names, figures and days come from `publicexit-01.json` and `netted-07.json`, nothing is typed in.

- "Venus is public: whoever goes there alone shows their amount. From a round it sees only the difference between everyone's ins and outs."
- "Eli left alone", 140.00 U, "Anyone can read it.", "See Eli's transaction"
- "Ben left in a round", sealed, "Venus saw the net, 220.00 U.", "See Ben's transaction"
- "Recorded on BSC testnet: Eli on 26 December 2026, Ben on 27 December 2026. Both are test wallets of ours."
- "Now try it with a guest wallet", or "Now try it in the app"

**Two choices that the package does not spell out**

- The button names the guest wallet only while that is true: a guest wallet is published, not all of them are out of test BNB, and the visitor does not already use another wallet. Otherwise it says "Now try it in the app".
- The cards make no live read, so they look the same when the chain is silent. They say "Recorded", never "now". None of these sentences is about the state of a current round, so `status.ts` and docs/STATES.md are unchanged. The local mock build has no recorded runs and shows the sentence and "How" without cards.

**Left for others.** `/replay` still opens with "Three transactions that wallets of ours sent" (`features/replay/index.tsx`, not in this package). It is true of the three parts, but part 2 now links to two more. The rule `.why` in `styles.css` is no longer used.

### Checks

| Command | Result |
|---|---|
| `pnpm verify:run` on `publicexit-01.json` and `netted-07.json` | ok, ok |
| `pnpm test`; core, keeper, scripts tests | 34; 52, 17, 39 passed |
| `pnpm build`, check-dist, check:commits, typecheck of root, web, e2e, test | OK |
| `VITE_FLOAT_CHAIN=local pnpm e2e`, first run on a fresh local chain | 98 passed, 95 skipped, **1 failed**: `visitor` "judge path". The keeper that the test starts was running but had printed nothing, and seated no house within 90 s. Cause not found; W3 touches neither. `visitor` alone straight afterwards: 2 of 2 |
| the same, second run on another fresh local chain | 99 passed, 95 skipped, 0 failed |
| `pnpm e2e clarity replay shell.spec ux` on chain 97, read only | 101 passed, 21 skipped, 0 failed |
| `pnpm e2e private-network -g "while it connects"` on chain 97 | 1 passed |

New tests: both pages at 1366 and 390 px, without a wallet: cards side by side, no sideways scroll, Eli's card opens his transaction with "Venus: 140.00 U withdrawn", Ben's opens his with no amount in it; both cards with every node blocked; the button, its place, the wallet chooser behind it, and its other wording. The face-cam box is clear on home and `/replay` (`shell.spec`); with Eli's card open the card starts at y = 320 on both.

Not done here: the look at the deployed site (it needs the merge), and golden path x3 as a run of its own. No transaction on any public chain; round 47 is untouched. Nothing installed beyond the lockfile.

## W4. "Who can open this?" (improve cycle 1, 28 December 2026, branch `w4`)

Built: a button on the explorer card of a sealed payment. It asks Zama's access list (`persistAllowed` and `isAllowedForDecryption`, contract 0x9Ada…ac36) about that amount for the payer, the payee, the contract that holds the amount, one member with no part in the payment, our keeper, our deployer, anyone, and any address typed in. `readAccessList` in `acl.ts` puts all of it into one Multicall3 request, so every answer is from one block, which the panel names with its time. If anything is missing the whole reading fails: "no answer", never "no". `explainTx` returns the handle (`payment`) only for a transaction that is one sealed payment.

**First hour, by a script with plain `eth_call`, before anything was built:** the home page's payment (`staged-01`, 0x8eb8f0a4…, handle 0x4f0ba646…): Ana yes, Ben yes, pool balance contract yes; Cy, Dee, Eli, pool, keeper, deployer, both house wallets no; public no. The other 12 recorded payments follow the same rule: payer, payee and contract only. So the panel can be shown.

Limits, said in the panel: we hold Ana's and Ben's keys (for a guest wallet: its key is published); the list does not cover what can be worked out from public figures, or a wallet that somebody on it lets read for them (Zama's contract allows such a delegation; the panel does not ask about it).

Where this differs from the package:
- For a payment that is in none of our recordings, "another member" is a house wallet, named as ours.
- The mock build shows no keeper and no deployer: their addresses are known for BSC testnet only.
- No sentence is about a round, so `status.ts` and `docs/STATES.md` are unchanged.
- `private-network.spec.ts` is W2's. It was changed only after W2 was merged, by the one step that puts this read into the real mixnet run, as the tech lead asked. Against a site without this branch that step fails.

Fixed on the way, in `ExplorerCard.tsx`: the card was emptied for a moment when the names of the guest wallets loaded after it, which closed the panel.

**P2 from QA 0 (R2), "Finish" while Zama is silent keeps Rescue disabled: found by reading the code, not fixed, not W4's files.** `finishRound` (`features/round/finish.ts`) waits in `firstOf(decryptNet, …)`, which ends early only when the round is settled, not when Rescue opens. Meanwhile `next.tsx` has `disabled={!!task}`. The tries stop after `PATIENCE_MS` (3 min, `session.ts`), repeated once or so by `decryptNet` in core (3 min), so usually it frees itself after some minutes; but one request that is never answered has no limit of its own, and then only a reload helps. Suggested fix, about 30 minutes with a test: let the watcher in `firstOf` also resolve to null when `rescueOpen` is true; `finishRound` then goes on to its Rescue part by itself.

### Checks

| Command | Result |
|---|---|
| core tests, after rebasing on W2 and W3 | 55 passed |
| `pnpm test`; scripts, keeper tests (before the rebase) | 34; 39, 24 passed |
| `pnpm build`, check-dist, check:commits, typecheck of root, web, e2e (after the rebase) | OK |
| `VITE_FLOAT_CHAIN=local pnpm e2e` on a fresh local chain, before the rebase | 100 passed, 96 skipped, 0 failed |
| the same on another fresh local chain, after the rebase | 99 passed, 102 skipped, **1 failed**: `actions` "slow state" read 119 s of block time where it wants at least 120. W4 does not touch that path; the page counts by its own clock and the test by the last block |
| `VITE_FLOAT_CHAIN=local pnpm e2e actions who-can-open`, after it, same chain | 13 passed, that test included. The full suite was not repeated a third time |
| `pnpm e2e who-can-open private-network shell clarity truth replay ux` on chain 97, read only, before the rebase | 112 passed, 36 skipped, 0 failed |
| `pnpm e2e private-network who-can-open` on chain 97, after it, real mixnet included | 17 passed, 2 skipped, 0 failed |

At 1920 x 1080 with `?capture=1` the card and its panel stay below y = 300, also when scrolled. No sideways scroll at 1366 and 390 px.

Not done here: the look at the deployed site (it needs the merge), golden path x3. Part of the runs overlapped with other agents' suites on other ports. No transaction on any public chain; round 47 is untouched. Nothing installed beyond the lockfile.

### W4 after QA (28 December 2026)

| Finding | Status | Now |
|---|---|---|
| W4-1 (P1) "yes" for the contract under "Who may open it" | FIXED | The caption asks only what the chain answers: "Who is on Zama's access list for this amount". The contract that holds the amount says "on the list", not green, also when its address is typed. Under the table: "A wallet on the list can open the amount with its key. A contract on the list can compute with it, but has no key to open it with." QA's "computes only" was not used: a contract on the list can also let others read. A payer or payee that is a contract still says "yes" (it is on the list); the page does not read whether an address is a contract, so the sentence covers it. Tested with a payment to a contract on the mock chain |
| W4-2 (P2) "no" from a node behind the payment | FIXED | `readAccessList` takes the payment's block and throws `NodeBehind` for an earlier one. After the retries: "not read yet" in every row, "The node answered from block …, before this payment's block …. Ask again" |
| W4-3 (P2) docs/PRIVACY.md | FIXED | Both sentences |
| W4-4 (P2) the report's "Covered here" | FIXED in the generator, `private-network.spec.ts`: "..., and the access list of one recorded payment read." The published report in `evidence/nym/` is unchanged: its run did not read the list. Its request counts are therefore not comparable with later ones |

Checks: `pnpm test` 34, core 55, scripts 39, keeper 24 passed; `pnpm e2e who-can-open` on chain 97, read only, 8 passed, 2 skipped; `VITE_FLOAT_CHAIN=local pnpm e2e who-can-open golden-path` on a fresh local chain 12 passed, 8 skipped; build and check-dist OK. Not repeated: the full suite, and `private-network` on the real mixnet (only the text of its report changed). No transaction on any public chain.
## W5: README (28 December 2026, branch `w5` from 4602ea8, not merged)

Status: done, except that nobody has run `docs/OPERATIONS.md` from a fresh clone.

**What moved.** The README runs: headline, cover, live link, the recorded round of 380 U in and out and 220 U net, the problem, how it works, what is new, "For judges" (with "Try it in two minutes" under it), Zama, Nym, limits, the two lines that run the site. `docs/OPERATIONS.md` (new) has the addresses, "What is running, and when it stops", W1's paragraph on the judging window, how to check a run, and the way from a fresh clone. `docs/SAFETY.md`: the link to the moved heading. Its "twelve refills" is right (`GUEST_PRIVATE_DAILY` = 12) and stays.

**Sentences changed because they promised or were out of date**

- A visitor "can finish a round": now "can try to". Whether it settles depends on Zama's network and Venus; the same change in three more places in the moved text.
- The keeper: switched off on 27 December 2026, planned from 13 January 2027 through judging. No sentence says it runs today.
- "Of the hourly starts we have seen one": GitHub's list now shows four, the last three skipped.
- Dropped: "about 0.0007" test BNB for a visitor's own wallet, because no file in the repository backs it; and "30 seconds", "a minute and a half" for the steps to try.

**Checks**

| Check | Result |
|---|---|
| Links and anchors of `README.md` and `docs/*.md` (a script outside the repository, code blocks left out) | 10 files: 129 local links, 26 with an anchor, 0 broken; 36 web links, 17 answered 200. The others answered 403 to the script: BscScan and one npm page |
| Those BscScan links, asked at a BSC node instead | 13 of 13 transactions found and successful, 5 of 5 addresses have code. The npm page was not checked |
| Judges' table: the ten quoted questions against `intel/brief.md` | all ten found word for word |
| Judges' table: each number read at its link | 80 U: the Transfer event of that transaction. One approval, four transactions, one signature, 15.8 s and 14.7 s: `docs/NUMBERS.md`. Eight ways around: the report of 28 December. Three joins, two take-backs, three payments: `docs/NYM.md` section 7. 30, 25, 25, 20%: the brief, not a link |
| Commands in `docs/OPERATIONS.md` | all 15 `pnpm` names are in `package.json` or pnpm's own, the script files behind them exist, and the flags are in the code |
| Operator commands left in the README | none; only the two lines to run the site |
| Words (`wc -w` way of counting) | README words: 2242 in all, 813 before the judges' table, 516 in it, 913 after it. Before this: 3,724 in all |

**Not run:** any step of `docs/OPERATIONS.md`, the local chain, the browser tests, build and unit tests (no code changed). QA has to run the fresh clone. No transaction, no change to variables or workflows, nothing installed.

**For others:** the first comment in `pages.yml` says "the README says how to take the site down", and the app says of the funded accounts of the local chain "the README says how" (`AppPage.tsx`). Both texts are now in `docs/OPERATIONS.md`, which the README links to. "Who can open this?" is not mentioned; its line comes after W4 is merged.

### W5 after QA (qa-5.md: 1 P0, 1 P1, 4 P2)

| Finding | Status |
|---|---|
| W5-1 (P0) "you are the third" | FIXED in the README as QA proposed. "A new round needs two more people" beside it is gone too: it now says that a round needs three members |
| W5-2 (P1) `pnpm walkthrough` fails | FIXED in `e2e/specs/walkthrough.spec.ts`, one line. Not with the line QA proposed: the visitor is a member of that round, so its sentence stands in the strip at the top (`next-step`), not in the round's panel (`inStrip` in `features/round/index.tsx`) |
| W5-3 (P2) pointers to the README | FIXED in `AppPage.tsx`, `truth.spec.ts` and `keeper.test.ts`. **Left:** `.github/workflows/pages.yml:3`, "the README says how to take the site down"; workflows were off limits. The text is in `docs/OPERATIONS.md`, "What is running, and when it stops" |
| W5-4 (P2) table headed "On" | FIXED as proposed |
| W5-5 (P2) dRPC is not BNB Chain's | FIXED as proposed |
| W5-6 (P2) "No outside member" | FIXED in the README and `docs/LIMITS.md`, with a date and round numbers instead of "so far", which would go stale: every member of rounds 1 to 47 was a test wallet of ours; the guest keys are public, so the chain cannot show who used one. The line "no outside users yet" above the judges' table stays, as the package asks for it; the chain cannot prove it |

| Command | Result |
|---|---|
| `pnpm walkthrough <folder>`, whole, on a fresh mock chain on port 8750 | 8 passed (4.2 min), 38 pictures |
| `pnpm e2e truth.spec.ts`, only the test of the changed sentence, same chain | 1 passed |
| `keeper/test/keeper.test.ts` | 24 passed |
| `membersOf` for rounds 1 to 47 on BSC testnet, against the wallets in `evidence/` and the guest file | 55 addresses, all ours |
| links and anchors, as above | 129 local links, 26 with an anchor, 0 broken |
| typecheck of web and e2e | OK |
| README | 2,266 words in all, 813 before the judges' table, 530 in it |

Not run: the rest of the browser suite, and `pnpm walkthrough` on the default port 8545. No transaction on a public chain.

### W5 re-test (one P0)

"No outside users yet" now reads "no outside user that we know of" in `README.md:57` and `web/src/components/Demand.tsx:35`, with `e2e/specs/ux.spec.ts:32`, which quotes it. This replaces the note in the W5-6 row above that the README line stays. A search of README, docs, web, e2e, scripts, packages, keeper and contracts found no other flat form.

Run: that one test on chain 97, read only, 1 passed; typecheck of web and e2e OK. The full suite was not run.

### W5 rebased on main with W4 (d3e3c6f)

The judges' table, row "Confidentiality design", now says how to check one payment with "Who can open this?" and links to the card of a recorded one (`#/?tx=0x8eb8f0a4…58cf`, Ana's payment in `staged-01`). `?tx=` opens the card on any page (`web/src/app/card.tsx`); the panel needs one press.

| Check | Result |
|---|---|
| The link on the live site after W4's deployment, read only, no wallet, button pressed | the panel opens: Ana yes, Ben yes, contract "on the list", Cy, keeper, deployer and anyone no |
| Links and anchors | 10 files: 130 local links, 26 with an anchor, 0 broken; 37 web links, 18 answered 200 (the rest: BscScan and one npm page, 403 to scripts) |
| Typecheck of web and e2e | OK |
| Words | README words: 2344 in all, 817 before the judges' table, 604 in it, 923 after it |

The rebase had left the W5 line twice in `AI_USAGE.md`; the older one is removed. No browser suite was run after the rebase.

### W5-ci: the red `e2e` job on main (run 52294467147, branch `w5-ci` from 4b64064, not merged)

"The app is about two screens long" measured 2.23 with a wallet; without one it was 1.81, as before. W5's two sentences are not on the page with a funded wallet. What differs is the wallet: each run makes a random one, its whole address stands in the `.signer` line in a proportional font, and a wide address pushes "Public dollars" onto a second line, 26 px. About 6% of 6,000 random addresses were at least as wide as the one of that run.

- `styles.css`: the address is set at 75% width instead of 85%. The limit of 2.2 is as it was.
- `ux.spec.ts`: checks that line with a narrow address, the one of the failed run and the widest of 6,000.
- As asked, two sentences are no longer than before W5: "we found no BNB user asking for private yield, and know of no outside Float user." and "Use one of the funded test accounts of the local chain (docs/OPERATIONS.md)." This did not cause the failure.

| CI on Linux, started by hand on this branch | Line's height for the three addresses | Result |
|---|---|---|
| 52302978413, the new check without the fix (1f84f31) | 27, 53, 53 px | `e2e` failed on it, 1 failed, 100 passed |
| 52303159910, with the fix and the sentences (6f04c05) | 27, 27, 27 px | all four jobs passed; e2e 101 passed, 103 skipped |
## W6: outside round, ready to publish (28 December 2026, branch `w6` from 4602ea8)

Built the part that needs no testers. No run file of outsiders is committed: the invented one lives in the test harness only.

- A wallet may be `ours: false`: no label of ours (`castFromRuns` skips it), no `disclosedByUs` allowed for it, and the rule that wraps are all the same amount is for our wallets only.
- `tsx scripts/record-independent.ts <round> [--dry-run]` writes `evidence/runs/independent-01.json` from the pool's events and the members' test-dollar transfers. Members are "Member 1", "Member 2" and so on. No amount.
- Home: one line, only while `independent-01.json` is there and every member of its round is not ours. It also keeps the top bar from calling everything on the page ours. Replay: the run is in the main list and says "The members are people we asked. We sent them test BNB. We do not know their amounts."
- `/replay` intro now reads "Three steps, each a transaction that a wallet of ours sent on BSC testnet." (no test quoted the old one).
- Session sheet: HQ `improve/cycle-1/session.md`.

| Acceptance now | Command | Output |
|---|---|---|
| With an invented file: line and replay, no "ours" label, no amounts; without a file, neither | `FLOAT_PREVIEW_PORT=4196 pnpm --filter ./e2e exec playwright test independent replay.spec clarity shell.spec` (chain 97, read only) | `13 skipped, 102 passed (3.1m)`; the 4 of `independent.spec` among them |
| the same on the local mock build (what CI builds) | `VITE_FLOAT_CHAIN=local ... playwright test independent` (node requests dropped, no chain started) | `4 passed` |
| The recorder refuses round 46 | `tsx scripts/record-independent.ts 46` | `REFUSED: round 46 has 3 of our own wallets in it: House 1 (0x1f79...), House 2 (0x8678...), Guest 1 (0x4dA9...). Nothing written.` exit 1 |
| All 29 runs still pass | `pnpm verify:run <file> --observer`, each file of `evidence/runs/` | 29 of 29 `exit 0`, each `ok` |
| The recorder's writing path | a temporary copy that forgets the members are ours, on round 46, written outside the repo, then removed; `verify:run` on the result | 8 steps written; `8 of 8 transactions re-checked`, `independent-01: ok` |
| Unit tests | `pnpm compile`; `pnpm --filter @float/core test`; `node --import tsx --test keeper/test/keeper.test.ts scripts/test/{film,observer,seats,status,waiting}.test.ts`; `tsc --noEmit` for root, web, e2e | 55 of 55; 52 of 52; no errors (`scripts/test/{stage,safety}` not run here: they start a chain) |

**Left for others.** Once the file exists, two sentences stop being true, and neither file is in this package: README "All wallets in them are ours", and the limits page "Every wallet with a name on this site is ours" (`components/LimitsPanel.tsx`; the testers show as "Member 1" and so on). Both are noted in the session sheet. The recorder cannot tell a tester from a stranger who joined the same round: the sheet has the list of funded addresses compared first. No script sends test BNB to an address that is not in `evidence/wallets.json`.

Not run: the full browser suite, golden path x3, a look at the deployed site. No transaction on any chain; round 47 is untouched.

## W6 follow-up: the P2s of the QA pass (branch `w6`)

- W6-1, W6-2, W6-3: `validateRun` refuses a run of outside wallets whose round is not three or more of them, or that names an amount (public figures, notes, checks), and refuses broken entries. `oursAmongOthers` finds a wallet of ours marked as not ours. The site does not show such a file, `verify:run` fails on it, and the core test fails in CI for a committed one; the site build itself does not fail.
- W6-4: the replay of such a run has its story line. `clarity` holds with the file or without it (run count, top bar on home); `independent.spec` now tests the real file once it is there.
- W6-5: `verify:run` says "no amount of ours to test against in this run".
- W6-6: the round's total stays on the replay; the consent sentence in the session sheet says so. W6-7: the sheet says an agent runs every command, and lists the other sentences to correct.

Tests: core 59/59; `independent replay.spec clarity shell.spec ux truth` on chain 97, read only, 109 passed, 34 skipped; `independent` on the local build (no chain) 8 passed. With a simulated file put in `evidence/runs/` and the our-wallet filter off for the run (every real round so far is ours), the same specs passed, except one that failed because the copy reused round 43's number and passed once renumbered. File and edit removed. Not run: the full suite, the 29 `verify:run` calls again (the core test validates all 29 files).

## W6 last fix round: the re-test at 8cd9917

- W6-8: an outside run's public figures are allowed by kind of step (faucet, wrap, head count, the round's net, a name), whoever sent the transaction. A round a member finished can be recorded.
- W6-9: the site loads `guest-wallets.json` with a glob again, so without the file it builds and runs; the core test reads it only if it is there, and a test keeps a static import out of `web/src`.
- W6-11: an amount under any other public key, and a `team` or `role` that is not text, are refused.
- W6-10, left as it is: a bad run file is hidden by the site and fails `verify:run` and the core test, not the build. Making the build fail means loading core's TypeScript in `web/vite.config.ts`, too much for a last round. The session sheet now says to look at the home line after the deploy.

Tests: typecheck root, web, e2e; core 64/64; 29 of 29 `verify:run --observer`; `independent replay.spec clarity` on chain 97, read only, 92 passed, 14 skipped. Recorder copy with the "ours" refusal off, `--dry-run`: rounds 27 (a member finished), 43 and 46 pass. With the guest file moved away: `pnpm build` ok, home, replay and app load. Temporary files removed; nothing sent. Not run: the full suite (main's `ux.spec.ts:233` is being fixed elsewhere).

## W7: guest's first screen (28 December 2026, branch `w7` from 4602ea8, not merged)

Layout of `/app` only. No change to `status.ts`, docs/STATES.md or `Home.tsx`; every test id is kept.

- **Three steps in one row.** On a phone only the current one, "Step 2 of 3", with its name. Without a wallet a phone still lists all three.
- **The guest warning is one line**, and the only new sentence: "Anyone can open and spend this. Never send real funds." The tag beside the address still says "shared guest wallet, not private"; that we hand out the key is said in the wallet chooser and in the round's panel.
- **The sealed balance is one row** with "Show my balance", above the tabs for every wallet. Opened, or for somebody who was paid, the card is as before.
- **The "Next" box**: headline and button in one line, the whole sentence of `status.ts` under them, on the page. Scrolled away, only headline and button stay at the top. While a field is where they would be, they are not there. If the button is pressed from further down and fails, the page scrolls to the box, where the reason is.

**Two choices.** The button stands before the headline in the page's code and after it on screen, so that a screen reader (and the existing tests) meets headline and sentence as one text. The strip is placed by a script (`Strip` in `next.tsx`), because a sticky box cannot leave its sentence behind or give way to a field.

### Measured, top and bottom in px, nothing scrolled

Live chain, read only, Guest 1 (not in round 47) and Guest 3 (in it, with the long "Do not wait for it" sentence). On the phone the button "What an outsider sees" begins at 780. "Before" is the live site.

| Window | Guest | Sealed | Show my balance | Next action's button |
|---|---|---|---|---|
| 1366x768 | not in the round | 313 to 345 | 308 to 351 | Add to the pool 628 to 685 |
| 1366x768 | in the round | 488 to 520 (before 1058) | 483 to 526 (before 1075) | Finish this round 307 to 350 (before 518) |
| 390x844 | not in the round | 339 to 365 (before 1040) | 374 to 417 (before 1146) | Add to the pool 710 to 758 (before 891) |
| 390x844 | in the round | 626 to 653 (before 1464) | 661 to 705 (before 1570) | Finish this round 341 to 382 (before 899) |

The strip is 64 px high at 1366 and 61 at 390, and overlaps no field at any scroll position (steps of 15 px, all three forms). `?capture=1` at 1920x1080: nothing in the face-cam box with no wallet, Guest 1 or Guest 3.

Pictures (not in the repo): `D:/hack-scratch/bnb/build/w7-out/shots/`, `new-*` and `old-*` for the same wallets and windows, `w7-*` from the local chain.

### Checks

| Command | Result |
|---|---|
| core tests, after rebasing on W2 and W3 | 55 passed |
| `pnpm test`; scripts, keeper tests (before the rebase) | 34; 39, 24 passed |
| `pnpm build`, check-dist, check:commits, typecheck of root, web, e2e (after the rebase) | OK |
| `VITE_FLOAT_CHAIN=local pnpm e2e` on a fresh local chain, before the rebase | 100 passed, 96 skipped, 0 failed |
| the same on another fresh local chain, after the rebase | 99 passed, 102 skipped, **1 failed**: `actions` "slow state" read 119 s of block time where it wants at least 120. W4 does not touch that path; the page counts by its own clock and the test by the last block |
| `VITE_FLOAT_CHAIN=local pnpm e2e actions who-can-open`, after it, same chain | 13 passed, that test included. The full suite was not repeated a third time |
| `pnpm e2e who-can-open private-network shell clarity truth replay ux` on chain 97, read only, before the rebase | 112 passed, 36 skipped, 0 failed |
| `pnpm e2e private-network who-can-open` on chain 97, after it, real mixnet included | 17 passed, 2 skipped, 0 failed |

At 1920 x 1080 with `?capture=1` the card and its panel stay below y = 300, also when scrolled. No sideways scroll at 1366 and 390 px.

Not done here: the look at the deployed site (it needs the merge), golden path x3. Part of the runs overlapped with other agents' suites on other ports. No transaction on any public chain; round 47 is untouched. Nothing installed beyond the lockfile.

### W4 after QA (28 December 2026)

| Finding | Status | Now |
|---|---|---|
| W4-1 (P1) "yes" for the contract under "Who may open it" | FIXED | The caption asks only what the chain answers: "Who is on Zama's access list for this amount". The contract that holds the amount says "on the list", not green, also when its address is typed. Under the table: "A wallet on the list can open the amount with its key. A contract on the list can compute with it, but has no key to open it with." QA's "computes only" was not used: a contract on the list can also let others read. A payer or payee that is a contract still says "yes" (it is on the list); the page does not read whether an address is a contract, so the sentence covers it. Tested with a payment to a contract on the mock chain |
| W4-2 (P2) "no" from a node behind the payment | FIXED | `readAccessList` takes the payment's block and throws `NodeBehind` for an earlier one. After the retries: "not read yet" in every row, "The node answered from block …, before this payment's block …. Ask again" |
| W4-3 (P2) docs/PRIVACY.md | FIXED | Both sentences |
| W4-4 (P2) the report's "Covered here" | FIXED in the generator, `private-network.spec.ts`: "..., and the access list of one recorded payment read." The published report in `evidence/nym/` is unchanged: its run did not read the list. Its request counts are therefore not comparable with later ones |

Checks: `pnpm test` 34, core 55, scripts 39, keeper 24 passed; `pnpm e2e who-can-open` on chain 97, read only, 8 passed, 2 skipped; `VITE_FLOAT_CHAIN=local pnpm e2e who-can-open golden-path` on a fresh local chain 12 passed, 8 skipped; build and check-dist OK. Not repeated: the full suite, and `private-network` on the real mixnet (only the text of its report changed). No transaction on any public chain.

### W7, second round: rebased on 4b64064

- **"Who can open this?"** (QA's W4-5): "A wallet on the list can ask Zama's key network to open the amount for it, with its key. A contract on the list can compute with it, but has no key to open it with." QA proposed "can have Zama's key network open"; "can ask" promises no answer. README.md does not quote it.
- **A notice on a phone.** The two notices above everything keep all their words and take less room (16 px text, less padding). At 390x844, above the button at 780: with "You could not finish a round here right now", its main button "Watch a real round (no wallet)" is at 239 to 288 and "Show my balance" at 715 to 759 (787 to 830 before); with "out of test BNB", "Show my balance" is at 666 to 709. **"Add to the pool" stays below the first screen in both** (1076, 1002): that would need the warning folded away, which was not done. Measured on chain 97 with the answers for round 47's members, or for the balances of our wallets, replaced in the browser.
- **The test "after joining, the next step is in view"** failed once: it looked in the same frame as it scrolled, and the strip follows the scroll event one frame later. The test now allows for that; five runs in a row pass.

| Command | Result |
|---|---|
| `VITE_FLOAT_CHAIN=local pnpm e2e ux actions golden-path who-can-open shell.spec` | 51 passed, 8 skipped, 1 failed (the test above; corrected) |
| `VITE_FLOAT_CHAIN=local pnpm e2e ux -g "after.joining\|strip\|stays.at" --repeat-each 5` | 20 passed |
| `pnpm walkthrough` | 8 passed |
| `pnpm e2e who-can-open`, chain 97, read only | 8 passed, 2 skipped |
| core, scripts, keeper tests; typecheck of root, web, e2e, test; `check:commits` | 55, 39, 24; ok; OK |

Pictures for a blind comparison, Guest 1 on the same state of chain 97: `D:/hack-scratch/bnb/build/w7-out/blind/{main,w7}-{1366,390}.png`.

### W7, third round: the notes of the blind comparison (kept 3 of 3 on both sizes)

- **The guest warning says which wallet and why**: "This guest wallet's key is published on this site: anyone can open and spend it. Never send real funds." One line at 1366; on a phone two lines of 16 px, as large as on a laptop (it was 14 px). It replaces the sentence of the first round.
- **"you" in the outsider's column**, beside the connected wallet's own line under "Public" (`OutsiderPanel.tsx`), as "What can be worked out" already had it.
- At 390x844, above the button at 780: "Show my balance" 386 to 430 and "Add to the pool" 718 to 765; with "You could not finish a round here right now" "Show my balance" is at 727 to 770, with "out of test BNB" at 677 to 721. At 1366x768 nothing moved.

Left for a later cycle, as asked: a guest wallet arrives with a history that is not the visitor's (step 1 ticked, "joined round 46"), and "You made 300.00 private, and that figure is public. Do not join with all of it." is hard to follow.

Checks: `VITE_FLOAT_CHAIN=local pnpm e2e ux actions golden-path visitor shell.spec` on a fresh local chain: 52 passed, 0 failed. Typecheck of root, web, e2e and test; core, scripts and keeper tests 55, 39, 24. No transaction on a public chain.

### W7, fourth round: rebased on 819c8a6, and a shorter page

`/app` was at the limit of the test "about two screens long" (2.2): 2.10 screens without a wallet, 2.20 after a settled round. Less space between and inside the panels and under the page; no words or sizes changed: **2.04 and 2.13**. Five runs before and five after gave the same figures, except the first run of each five, which read 1.46 and 1.40 without a wallet: the test measured before the page had finished loading. That can hide a page that is too long; the test was not changed. The limit stays 2.2.

| Command | Result |
|---|---|
| CI on Linux, started by hand on a503f12: run 52311205457 | success: build, test, sim, e2e (112 passed, 104 skipped). Page length there: 2.00 without a wallet, 2.13 after a settled round |
| typecheck of web, e2e, test, root; core, scripts, keeper tests | OK; 64, 39, 24 passed |
| `VITE_FLOAT_CHAIN=local pnpm e2e ux actions golden-path who-can-open shell.spec`, fresh local chain | 52 passed, 8 skipped, 0 failed |
| `pnpm walkthrough` | 8 passed |

No transaction on any public chain. Only this log changed after a503f12.

## W7b: three P2s of the W7 gate (28 December 2026, branch `w7b` from 6f06b9e, not merged)

| Finding | Status | Now |
|---|---|---|
| W7-1 after a rescue: "Step 3 of 3 Finish the round" | FIXED | The step is "Add to the pool" again, and under the steps: "Round 31 was rescued: nothing is left to finish in it." (`nothingToFinish` in `status.ts`, section in `docs/STATES.md`). It goes once the wallet joins the open round. Tested in `hardening.spec.ts`: before and after the rescue, after a reload, with two seats taken, and after joining again |
| W7-2 the page length test read too low | FIXED | It settles a round first and measures once the height has been the same for 500 ms, both times. Limit still 2.2. Five runs on Windows: 2.04 without a wallet, 2.13 after a settled round, all the same; on Linux 2.06 and 2.13 |
| W7-3 a notice pushes "Add to the pool" below the first screen, also at 1366 px | OPEN, for a later cycle | Left as it is. For the film: test BNB in the wallets and the house seated, so that no notice shows |
| W7-4 the outsider's "you" tag, contrast 4.07 | FIXED | White on blue, 7.69; tested, 4.5 or more |

| Command | Result |
|---|---|
| typecheck of web, e2e, test, root; core, scripts, keeper tests | OK; 64, 39, 24 passed |
| `VITE_FLOAT_CHAIN=local pnpm e2e ux actions golden-path states hardening`, fresh local chain | 54 passed, 0 failed |
| CI by hand on 0a7e4a1, run 52332029103 | **failed**: 111 passed, 1 failed (`shell-local`). The new rescue test left an open round with three members, and that spec needs an empty one. The test now finishes its round |
| `pnpm e2e hardening independent member states shell-local`, fresh local chain, after it | 27 passed, 2 skipped |
| CI by hand on c30ece3, run 52334684910 | success: build, test, sim, e2e (112 passed, 104 skipped) |

No transaction on any public chain. Only this log and `AI_USAGE.md` changed after c30ece3.

## N3: private mode, labels first (28 December 2026, branch `n3` from 28f214a, not merged)

What held the page back, seen in the page's own list of requests: who joined or left waited for the block of each member's transaction (up to 190 KB in one answer), a round's state for the receipt of a redeem, and the small questions travelled in the same request as the one about old rounds (95 KB up, 43 to 50 s).

| Change | Where |
|---|---|
| `readMemberKinds`: joined or left in one question. The transaction is looked up when "Receipt" is pressed, private mode only | `packages/core/src/reads.ts`, `queries.ts`, `RoundPanel.tsx` |
| A redeem's net is shown from the round's own rate, "about", until its receipt is read, private mode only | `readRound(…, { receipt: false })` |
| The question about old rounds leaves a second later, so that nothing small travels with it | `useOlderRounds` |
| Rounds before the last three, usual times and redeem receipts are read once the first reads are in, or when "Earlier rounds" is opened | `useRest` |
| The reading line also waits for how long a round has been ready (QA's Q1: the keeper sentence no longer changes after the line is gone) | `FIRST_READS` |
| The times in the app are those of the whole app page; "direct HTTPS connections" | `PrivateNetwork.tsx`, `docs/NYM.md` sections 7 and 8 |

**Different from the batch text:** rounds before the last three are also read without opening their fold, at the end. Otherwise "What can be worked out" would leave out wallets that the direct mode lists.

**One line outside the package's files:** `packages/core/src/times.ts` no longer reads the receipts of redeems, which it never used. The result is the same in both modes.

**Measured**, five loads of `#/app` each, builds in turn, no wallet, site served by the same computer, medians: labels 108.7 s before, 43.2 s after; round status 50.6 and 35.7; reading line gone 139.0 and 85.6; everything 141.0 and 117.7. Ranges and conditions in `docs/NYM.md` section 7, raw figures in `evidence/nym/app-loads-20261228.json`. Later than before: the times of recent rounds (median 52.4 s before, 112.0 after). After the measured build only the "Earlier rounds" fold and the text with these times changed.

| Command | Result |
|---|---|
| typecheck of web, e2e, root; `core.test.ts` | OK; 29 passed |
| `pnpm e2e private-network`, real mixnet, chain 97, read only | 11 passed, 1 skipped (mock build only) |
| `pnpm e2e golden-path`, fresh local chain | 10 passed |
| CI by hand on 6e6d22c, run 52356212493 | success: build, test, sim, e2e (105 skipped 112 passed) |

Not checked: the live site with this build, a first visit that also downloads Nym's client, phones, Firefox, Safari. No payment or join was sent through the mixnet with this build. The page's reading line still says "who joined or left" will appear after it has; its text is in `AppPage.tsx`, which is N2's. The README still says "about 23 seconds to the first figures", which is N4's.

No transaction on any public chain. Only this log and `AI_USAGE.md` changed after 6e6d22c.
## N1: one line for a waiting round, less text around it (28 December 2026, branch `n1` from 28f214a, not merged)

| Asked for | Now |
|---|---|
| The text for a round that can close | In view: "It has 3 members, and nobody has closed it for 19 h. Anyone can. Once it closes, nobody can take their part back." (30 words at most in every row of `docs/STATES.md`, tested). For the first 30 minutes, or while the time is not read: "It has 3 members, so it can close, and anyone can do it. Once it closes, ..." |
| Keeper and rescue | In the fold "What if it gets stuck?" (`stuck` of `Status`; empty in every other state). The keeper sentence no longer says "probably not running": "While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it." |
| Nothing about the keeper until `ready` is read | Tested in `states.spec.ts` with that read held back. A closed round had the same change of claims and says nothing about the keeper until its close time is read |
| "Why this matters" | The repeating paragraph is gone. Under `house-truth` stays what the lines above do not say: the net is public, and we can subtract what our wallets moved. The guest-key sentence moved here |
| "What can be worked out" | Wallets of rounds without a panel on the page are in the fold; its title is "N other wallets", with ": nothing yet" only while that is so for all of them |
| "median 18 s" | "From close to settled, recent rounds: median 18 s, worst 22 s (last 20, read from chain)." |
| Not asked for | "Independent members: N of 3" stands on the line about the house. Without it the page-length test still read 2.13: none of the folded texts is on that page |

Page length, 1440x900, five runs each on Windows, all the same: **before 2.04 without a wallet and 2.13 after a settled round; after 2.04 and 2.10**. Linux: 2.06 and 2.13, now 2.06 and 2.10. With a round that has been ready for 40 min: member 2.25 to 2.21, no wallet 2.20 to 2.13; words on the page 690 to 603 and 795 to 712.

Tests outside the owned files whose words changed: `clarity.spec.ts`, `visitor.spec.ts`; also `scripts/test/states.ts`, which writes the table, and `round.css`. In `ux.spec.ts` one test scrolled to a fixed 500 px; on the shorter page the amount field is at the top of the window there, where the strip rightly gives way. It scrolls past the field now.

| Command | Result |
|---|---|
| typecheck of web, e2e, root; `scripts/test` status, film, seats, waiting, stage, observer | OK; 33 passed |
| `pnpm e2e states.spec truth actions clarity ux.spec golden-path`, local chain on 8645 | 66 passed, 44 skipped |
| `pnpm e2e ux.spec -g "after.joining\|strip\|stays.at" --repeat-each 5`, after the scroll change | 20 passed |
| CI by hand on d092839, run 52348764993 | success, 113 passed; page length still 2.13 |
| CI by hand on the next commit, run 52354993851 | **failed**: 112 passed, 1 failed, the fixed 500 px above |
| CI by hand on the commit after it, run 52358534934 | success: build, test, sim, e2e (113 passed, 104 skipped) |

`?capture=1` at 1920x1080 with the fold closed and open: nothing in the face-cam box. The page was also looked at once against BSC testnet, read only, without a wallet: "nobody has closed it for 21 h". No transaction on any public chain; round 47 is untouched.
## N5: the full path over the mixnet, script (28 December 2026, branch `n5` from 28f214a, not merged; the real run is later)

`e2e/specs/private-send.spec.ts` pays 1 U, joins, finishes the round (close, open the net, settle, pay out) with the published guest wallets. Skipped unless `FLOAT_NYM_DRY=1` or `FLOAT_NYM_SEND=1` (and `FLOAT_SITE_URL` outside the mock chain). Everything that sends goes through one function that throws in a dry run. It stops before the first transaction on: round 47 without `FLOAT_NYM_ROUND=47`, a named round that is not the open one, test BNB short (says how much), no balance, under 25 private U for a join, under 1 U in the pool to pay from.

The list the numbers are counted from is committed with the report: each request the browser started (method and address without query, cut from Chromium's net log; the full log holds this computer's addresses and is deleted) and each request the page counted. `node tools/nym-count.mjs <file>.json` recounts it; the report embeds that output. A real run that sent something writes to `evidence/nym/`, everything else to `out/nym-send/`.

Our address: "ours, not recorded" unless `FLOAT_SHOW_DIRECT=1`, then the first two parts. Also in the report of `private-network.spec.ts`.

The real run, on 10 January, after funding and the coordinator's word (PowerShell or sh; `FLOAT_KEYS_DIR` unset):
`FLOAT_SITE_URL=https://leonardoryuta.github.io/float-pool/ FLOAT_SITE_COMMIT=<sha of the last pages run> FLOAT_NYM_SEND=1 pnpm e2e private-send` (add `FLOAT_NYM_ROUND=47` to use round 47). Do not add `--retries`: a retry would send again. Then: remove "on earlier builds" and "not yet exercised" only for what the report shows.

| Command | Result |
|---|---|
| mock chain (port 8746), `FLOAT_NYM_SEND=1 pnpm e2e private-send` | 3 passed: full path, 9 transactions with successful receipts in the first full run; with empty wallets it stopped before the first one, naming the missing amounts, nonces unchanged |
| mock chain, `FLOAT_NYM_DRY=1` | passed, no transaction |
| no variables | 1 passed (the address test), 2 skipped |
| live site at 28f214a, `FLOAT_NYM_DRY=1`, real mixnet | passed: connected, balance opened, forms filled, finish button for round 47 there, nothing pressed. 42 requests of the page all through the mixnet; the browser itself asked the site and Nym's directory and opened a gateway. It says a real run would stop: round 47 not named, and Guest 1 is 0.0001047919 test BNB short |
| live site, `pnpm e2e private-network -g "everything goes through"` | 1 passed, direct address not recorded |

Not verified: any real send over the mixnet, `/v2/public-decrypt` over the mixnet, a join by the other two guests on chain 97, the masked row on a live run. `FLOAT_NYM_SEND=1` was never set against chain 97. No transaction on any public chain; round 47 untouched.

### N5 after QA (qa-n5.md: 2 P0, 2 P1, 9 P2), rebased on de82031

| Finding | Status | Test |
|---|---|---|
| P0-1 the send flag beat the dry flag | FIXED: any `FLOAT_NYM_DRY` other than empty or 0 wins, and the run says so | "a dry run wins over the send flag"; mock chain with both set: dry report, no transaction |
| P0-2 a wrong commit was printed as fact | FIXED: the newest `github-pages` deployment must be that commit and have succeeded, and the served page's Last-Modified must fit it; checked before the browser starts and again at the end. Public site only. Also used by `private-network.spec.ts` when a commit is given | "a commit the site was not built from stops the run"; live dry run with 28f214a stopped |
| P1-1 an empty record passed | FIXED: readable log, site, directory, gateway, a counted request on every page, all `mixnet` or `site`; nothing is sent unless the log is being written | "a route with nothing recorded..."; live dry run with the log switch and the page's hook removed (temporary edit) failed with four reasons |
| P1-2 sockets were not checked | FIXED: every `ws`/`wss` host must be an entry gateway in Nym's directory | the same test; live dry run passed with its real gateway |

P2 taken: 1 (worded "got a response"), 2 ("none listed by the app", nonce counts), 3 (the site is asked first, so a wrong address fails at once), 4 (block times, block order), 5 (sentence), 7 (`retries: 0`), 8 (wording). Skipped: 6 (netlog size on a long run; it now fails loudly through P1-1), 9 (no change asked). Not done, outside the findings: the round is still read once before the balances are opened.

Commands: `pnpm e2e private-send` without flags 4 passed, 2 skipped; live dry run at de82031 passed; mock chain `FLOAT_NYM_SEND=1` 6 passed; typecheck of e2e OK. Not run against chain 97: real mode. No transaction on any public chain.

## N5, wiring test and golden-path A6 (2026-12-28)

- `private-send`: new test "the run uses the guards" starts the spec again with other variables. Shown to fail with each of the three wirings reverted (send flag, commit check, final verdict); the verdict one is read from the source, since a private run cannot be had without the mixnet. 5 passed, 2 skipped with all wired; mock chain only, no transaction.
- `golden-path`: rows of the cast are picked by the whole label (CI run 52381416584 attempt 1: "Cy" also matched an address ending c2cyou). Mock chain: 10 passed.

## N2: a guest starts with a payment (28 December 2026, branch `n2` from ca52e7b, not merged)

| Asked for | Now |
|---|---|
| Guest with a pool balance lands on Pay | "Pay someone" is open with another guest wallet and 10 U. Above it: "Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent." Without a pool balance it opens on "Add to the pool" |
| After the payment | The main button is "Who can open this?". It opens that payment's card with the panel open (`&who=1`). Not in capture mode |
| Three steps | Only for an empty wallet of the visitor's own: "Get test dollars", "Join a round", "Finish the round" |
| "You could not finish a round here right now" | For a guest with a pool balance: one line (`openNote`) |
| "Finish this round" at the top | Not for a guest who has sent nothing, also when an earlier visitor left the wallet in the round. The button is on the round's card. A round counts as this visitor's only once this browser has joined or left with that wallet; a payment does not change that |
| "Add to the pool" for a guest | States the round and, if it can close, that the visitor can finish it (`joinNote` in `status.ts`, section in `docs/STATES.md`) |
| Order of the rounds | For a new guest the open round with members is above the settled one |
| Quotes | On home only |

| QA item | Status |
|---|---|
| N3-1 reading line | DONE. For example: "Still reading through the mixnet: 41 s. Not here yet: earlier rounds and how long rounds take." It goes a second after the last read is in |
| N3-2 no keeper sentence before `ready` is read | Was already so after N1; now also a row of `docs/STATES.md`, so every sentence test covers it |
| P2-2 "Independent members" | DONE: "Members not known to be ours: 0 of 3." |
| P2-3 one member short | DONE: "One more member and it can close. Once it closes, nobody can take their part back." |
| P2-1 page length | DONE. A second test: a ready round (two house, one guest) above a settled one, three cases, height still for one second. Limit 2.2 as before |

Page length, 1440x900. Live is BSC testnet as it stood (round 47 ready, 46 settled), read only, three loads each after the change, all the same; one load before.

| Case | Live, main 28f214a | Live, N1 | Live, now | Mock, now |
|---|---|---|---|---|
| no wallet | 2.33 | 2.24 | **1.77** | 1.73 |
| guest who is not in the open round (Guest 1; Guest 2) | 2.45; 2.07 | 2.30; 1.98 | **1.98; 1.98** | 2.05 |
| guest left in it (Guest 3) | 2.19 | 2.12 | **1.99** | 2.08 |

The mock reads higher because both its rounds have joins only, which takes a longer sentence. The older test: 1.57 without a wallet and 2.12 after a settled round.

Words in view on `/app`, live, against 28f214a: no wallet 910 to 632 (31% fewer), Guest 1 819 to 587 (28%), **Guest 2 722 to 595 (18%) and Guest 3 707 to 590 (17%), short of the 20% asked for a new guest**. For Guest 1 more goes, because the settled round used to be open in full.

Also cut: "Wallets with a name are ours." from the line at the foot (the top bar says it), and the line about the house in a settled round that an earlier visitor sat in.

| Command | Result |
|---|---|
| typecheck of web, e2e, test, root; `pnpm test`, core, keeper, scripts | OK; 34, 65, 24, 42 passed |
| `pnpm e2e`, fresh local chain on 8771 | 115 passed, 105 skipped |
| `pnpm e2e golden-path --repeat-each 3`, fresh local chain | 30 passed |
| `pnpm walkthrough`, fresh local chain | 8 passed |
| `pnpm e2e private-network who-can-open clarity shell.spec` against chain 97, real mixnet, read only | 76 passed, 1 failed: a new assertion of this package compared a class with a trailing space. Corrected; that test alone then passed |
| CI by hand on 1549d86, run 52395744852 | success: build, test, sim, e2e |

`?capture=1` at 1920x1080 against BSC testnet: same layout, face-cam box free; it differs from 28f214a by what is listed above. Not checked: a guest's payment on BSC testnet, the deployed site, Firefox, Safari. No transaction on any public chain; round 47 is untouched.

### N2 after QA (29 December 2026, rebased on 3deb3f9; QA passed 3cb046c with 4 P2)

| Finding | Status | Now |
|---|---|---|
| P2-1 "Who can open this?" hidden after paying | FIXED | It is scrolled into view once per payment, clear of the bar on a phone. Mock chain, outside the round and left in it: y 716 to 764 of 780 at 390x844, 694 to 752 of 768 at 1366x768. Without the scroll the new check in `ux.spec.ts` ("a guest's sealed balance and next step share the first screen at ...") fails at both sizes |
| P2-2 the mixnet line names what is on the page | FIXED | Reads about unpaid members of earlier rounds count as "earlier rounds". Once a round is read, only what it still lacks is named, such as "how long a round has waited". `missing.ts`, tested in `scripts/test/missing.test.ts` (in CI) and in `private-network.spec.ts` "who joined or left shows before ..." (chain 97 only; failed with the old reads) |
| P2-3, P2-4 | OPEN | Left for later, as ruled |

Page length unchanged. Mock: 1.73 without a wallet, 2.05 and 2.08 for a guest outside and in the round; 2.12 after a settled round. Live, read only: 1.77, 1.98, 1.99.

| Command | Result |
|---|---|
| typecheck of web, e2e, test, root; `pnpm test`, core, keeper, scripts | OK; 34, 65, 24, 45 passed |
| `pnpm e2e`, fresh local chain | 120 passed, 107 skipped |
| `pnpm e2e golden-path --repeat-each 3`, fresh local chain | 30 passed |
| `pnpm e2e private-network clarity who-can-open` against chain 97, real mixnet, read only | 63 passed |

QA's five loads through the mixnet were not repeated with a stopwatch. No transaction on any public chain; round 47 is untouched.
## N4: README, the simpler option and what a round adds (improve cycle 2, branch `n4` from 28f214a, not merged)

Status: done, except two edits that wait for others: step 2 of "Try it in two minutes" (pay first) follows N2, the waiting time in the Nym section follows N3. Expect a rebase.

- README: "Why not something simpler?" (98 words) replaces "Why not send a confidential token…" and "Why rounds?". Under "What is new" the joins of others cover a lone leaver "unless one person holds all those seats". Finding 2 has "in the same block".
- `docs/PRIVACY.md`: "What it costs to single out one member", new. "Can you do without a round?" now says that taking the money out alone is public too.
- `docs/FINDINGS.md` 2: "in the same block", what a handle is made of, and that this is how Zama's contracts are meant to work.

**Different from BATCH.md:** the cost is 3,014,521 gas from recorded receipts (join 1,223,583 twice, close 567,355) instead of 3.07 million from the simulation, because recorded figures were asked for. The draft's "cannot do it once an honest third member is in" is worded as what the attacker still gets: the sum.

| New statement | Where it can be checked |
|---|---|
| Wrapping vU and paying without a round; what was wrapped is public | `test/unit/members.test.ts`, "vU supplied at Venus alone can be wrapped…", on the mock chain |
| Whoever fills the other seats learns the amount; nothing stops them | `FloatPool.close` (open to anyone, only counts members); `contracts/LIMITS.md` 2 and 3; safety test "two seats work out the third" |
| A seat with an encrypted zero | `contracts/LIMITS.md` 2; simulation "a join larger than the balance counts as zero" |
| The gas of the dearest join and close | `gasUsed` over all files in `evidence/runs/` (59 joins, 21 closes); both receipts read again on BSC testnet, 0.1 gwei each |
| What a handle is made of | `FHEVMExecutor.sol`, `_unaryOp` and `_binaryOp`, in `@fhevm/host-contracts-cleartext` 0.14.1. The contract deployed on chain 97 was not compared |

| Check | Result |
|---|---|
| Links and anchors (the script used for W5) | 10 files: 134 local links, 29 with an anchor, 0 broken; 39 web links, 18 answered 200 (the rest: BscScan and one npm page, 403 to scripts) |
| Words | README words: 2344 in all, 816 before the judges' table, 604 in it, 924 after it |

Not run: any test, build or chain; only text changed. No transaction.

### N4 on top of N1, N2, N3 and N5 (29 December 2026, rebased on cf15a5c)

| For | README and `docs/PRIVACY.md` now say |
|---|---|
| N2 | "Try it": first pay (the page opens on "Pay someone" for a guest with a pool balance, another guest and 10 U filled in, then "Who can open this?"), then join and try to finish. That this order was tested on the mock chain only. PRIVACY: the same button stands under the form after a payment |
| N1, N2 | PRIVACY: "Members not known to be ours" counts addresses, not people |
| N3 | The whole app page took 83 to 123 seconds in five loads, about 3 directly (`evidence/nym/app-loads-20261228.json`: 82.7 to 123.2; 2.5 to 3.4) instead of "about 23 seconds to the first figures" |
| N5 | Judges' table: no round has been closed or settled over the mixnet yet. The script is described in `docs/NYM.md` |

To keep the README at 2,344 words or fewer, the sentence with the two recorded visits (25 and 35 seconds) is out; the times stay in `evidence/timings.md`.

**Left, not in this package's files:** N3-3 of QA (the commit of the measured "after" build and what changed after it) belongs in `evidence/nym/app-loads-20261228.json` and `docs/NYM.md`; that file still says "branch n3".

10 files: 134 local links, 28 with an anchor, 0 broken; 39 web links, 18 answered 200 (the rest: BscScan and one npm page, 403 to scripts). README words: 2343 in all, 816 before the judges' table, 614 in it, 913 after it. Not run by hand: any build, test or chain; CI is started on this commit. No transaction.

### N4 after QA (qa-n4.md on 5f4bb95: 0 P0, 3 P1, 5 P2; 29 December 2026)

| Finding | Now |
|---|---|
| N4-1 (P1) | "Try it", step 3, names the wallet's test BNB as a third condition and says what Guest 2's covers: paying, joining and closing, not settling. Basis: 0.000374537 test BNB (`eth_getBalance`, 29 December); `guest-01.json` at 0.1 gwei: pay 611,296 to 652,274, a guest's join 1,161,984, close 543,083, so 0.000139 to 0.000143 is left; settle 1,253,351 with the quarter that `actions.ts` adds to the gas limit needs 0.000157. A sum, not a run. The guest wallets were not refilled |
| N4-2 (P1) | A round hides what goes into or out of Venus, from outsiders; what is made private before and cashed out after is public |
| N4-3 (P1) | README and FINDINGS name the 0.11.1 that OpenZeppelin's package declares (npm registry, `peerDependencies` of 0.6.0-rc.0) |
| N4-4 to N4-8 (P2) | All taken. The load time is now 75 to 113 seconds to the last figure (`recent`: 74.7 to 113.0), linked to its raw file, the same end point as the direct loads. `docs/NYM.md` keeps 83 to 123, which also waits for the last request |

Cut from the README to stay within 2,344 words: "nothing in the contract stops them" (in PRIVACY), "No round needed" (step 4 of "How it works" says it), "does not cover MetaMask" (in the judges' table), "nobody has audited this code" under Limits (in the judges' table, twice), "the page shows who sits in it", and shorter wordings in steps 1 and 3, the guest paragraph and the last two sections.

Links: 0 broken (136 local). No build, test or chain run by hand; only text changed. Balances were read, nothing was sent.

### N4 after the re-audit (qa-n4.md on df69626: 1 P1, 2 P2; 29 December 2026)

| Finding | Now |
|---|---|
| N4-9 (P1) | "A round nets your amount with the other members': outsiders see only the net". The next sentence but one names who still learns the amount: whoever fills all other seats, or knows those amounts (PRIVACY, "What can be worked out"; LIMITS). `docs/LIMITS.md` still has the older wording; it is not this package's file |
| N4-10 (P2) | The README gives 83 to 123 seconds again, as the site and NYM.md do, and names the end point (last request included). The direct figure is to the last figure shown, and says so |
| N4-11 (P2) | No dated balance. Gas per step from `guest-01.json`, all by Guest 1: pay 652,274, join 1,161,984, close 543,083, settle 1,253,351; 3,610,692 in all, 0.00036 test BNB at 0.1 gwei. A sum, not a run. Pay-outs, cash-out and the spare quarter in the site's gas limits are not in it. This replaces the N4-1 wording above |

Cut to stay within 2,344 words: "how we operate the site" and "in one list". Links: 0 broken. Only text changed; nothing run by hand, no transaction.

## N6: a second reader for a pool balance (29 December 2026, branch `n6` from cf15a5c, not merged)

Rebased on c5ef897 (N4) after these runs. N4 changed documents only, so the code is the code that was tested; CI ran again on the final head.

**Feasibility: GREEN with the contracts as deployed.** Three things were checked before any page was written.

| Question | Answer |
|---|---|
| Does the deployed contract allow it? | Yes, and it takes no part. Zama's access list (`ACL.sol`) lets a reader open a handle if its owner **and** the contract are on the list for it, and the owner has named the reader for that contract until a date. `ERC7984._update` puts owner and contract on the list for every new balance and for every amount moved. On chain 97 both are true for Guest 1's balance today (read, not sent) |
| Does Zama's network do it? | Yes, read only, 29 December: Hal's wallet, with the permission Gus gave on 26 December on the spike contracts (it runs until 2 January), opened Gus's balance (60.01 U, 4.3 s) and the amount of a transfer to Gus (2.8 s). `evidence/first-proofs/delegated-read-20261229.json`. That transfer came from the spike pool; a payment between two people has the same entries on the list, but was read this way only on the mock chain |
| Can the mock chain show it? | Yes, against what BATCH.md expected. The SDK's cleartext relayer calls `delegatedUserDecryptV1` on the mock verifier, which asks the mock access list. So nothing is stubbed in the tests |

| Built | Where |
|---|---|
| Permission, stop, the state on the access list, reading for somebody | `packages/core/src/reader.ts` |
| `#/reader`: let somebody read (address, 7 or 30 days, stop it), read for somebody. What it gives away stands above the button | `web/src/features/reader/` |
| One link in "Who can read what", inside its fold | `web/src/components/DecryptTable.tsx` |
| Docs: "Not built" is gone; what was shown on which chain | `docs/PRIVACY.md`, `LIMITS.md`, `ARCHITECTURE.md`, one sentence of `README.md` (2,343 words) |

Outside the files BATCH.md names, because it cannot work without them: `decryptFor` in `packages/core/src/zama.ts` and its mock counterpart in `web/src/app/zama.ts`, one `export` in `acl.ts`, one line in `index.ts`, one row of `docs/ARCHITECTURE.md`, and in `golden-path.spec.ts` the expected words of the row that said "Not built".

Found on the way:
- For a permit from a fast clock the relayer has other words on this path (`startTimestamp`, not `requestValidity`), so our retry and our sentence about the clock would have missed it. Provoked on purpose on chain 97; `decryptFor` turns it into the known case.
- The access list takes one change per block for a pair of wallets. A stop right after a permission waits for the next block.
- A permission for every contract at once, made elsewhere, would survive our stop. The page looks for it and says so.

| Command | Result |
|---|---|
| typecheck of web, e2e, test, root | OK. `packages/core` has two type errors in old test files, the same on cf15a5c |
| `pnpm test`, core, keeper, scripts (status cells among them) | 34, 66, 24, 45 passed |
| `pnpm e2e`, fresh local chain on 8791 | 125 passed, 108 skipped |
| `pnpm e2e golden-path --repeat-each 3`, fresh local chain | 30 passed |
| `reader.spec.ts` with the route taken out | 5 failed, as it should |
| `reader.spec.ts` against chain 97, read only | the private-mode test passed |
| CI by hand, run 52434867522, before the rebase | success: build, test, sim, e2e |

Page length of `/app`, 1440x900: live chain 97, read only: 1.77 without a wallet; 1.98, 1.98, 1.99 for Guests 1 to 3. Mock: 1.73, 2.05 and 2.08, and 2.12 after a settled round; the same as before. Nothing was added outside the fold.

**The real demonstration needs two transactions,** both from Guest 1 (`0x4dA9…8Bc3`) to Zama's access list `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`, on the page itself:
1. "Let them read", Guest 2 as reader: 56,471 gas estimated by the node.
2. "Stop it": 38,289 gas, estimated for Gus's permission on the spike contracts.

Together about 0.00001 test BNB at 0.1 gwei. Guest 1 holds 0.00078, so no funding is needed. The reader sends nothing. Neither touches round 47. Before the stop, Guest 2 should also open one payment of Guest 1's. How long Zama's network still answers after the stop needs a script: the page and the SDK ask the access list first and would refuse by themselves.

Not checked: any of this on the pool of the site; the time after a stop; a payment between two people on chain 97; the mixnet; a real MetaMask. No transaction was sent on any public chain; round 47 is untouched.

### N6, fix round after QA (29 December 2026)

QA failed bbcf616: two sentences understated what a reader gets, and a panel answered "no" for a wallet that could open the amount. The entry above says "what it gives away stands above the button"; it did not say all of it.

**What a permission opens, measured on the mock chain** over every sealed amount of one wallet (`chain.test.ts`, "what a permission covers"):

| Opens | Stays closed |
|---|---|
| Every balance in the pool, also from before the permission | Private dollars: the balance and every amount moved |
| Every payment, both ways | A join while it waits |
| What the wallet leaves with, from the moment it is sent, so also while it waits in a round | The pool's own copy of a waiting join or exit, asked for at any contract |
| What a round pays in shares. With the public rate that is the join, to within a cent | |

Zama's list takes a date for a whole contract only, so this cannot be made narrower. Shares that come back from a take-back, and shares burnt in a public exit, follow the same rule in the code; no test opens those two.

| Finding | Fix | Test that failed before |
|---|---|---|
| QA-N6-1 (P0), waiting exits | Page and `PRIVACY.md` say what is in the table above | `chain.test.ts` "what a permission covers: ..."; `reader.spec.ts` "a guest lets another guest read, ..." |
| QA-N6-2 (P0), a published guest key as reader | Said above the button; a second press for an own wallet; no press before the published keys are known. A guest is told that its own key is published | `reader.spec.ts` "a published guest key as the reader: ..." |
| QA-N6-3 (P1), the other side's reader | Said in the table on `/app`, `PRIVACY.md`, `ARCHITECTURE.md`, `LIMITS.md` | `shell.spec.ts` "app: two columns, outsider panel, ..." |
| QA-N6-4 (P1), "Who can open this?" said "no" | It also asks the list whether the payer or the payee lets that wallet read, and says which. For the fixed rows and a typed address | `who-can-open.spec.ts` "somebody whom a side lets read gets yes and by whom, ..." |
| QA-N6-5 (P1), old amounts | "from before the permission and until it ends" | the two of QA-N6-1 |
| QA-N6-6 (P1), after a reload | Readers are remembered per wallet in the browser, their state is read from the chain, each has its own "Stop it". The page says that others are not listed | `reader.spec.ts` "after a reload an own wallet still sees everyone ..." |
| P2: N6-7 | The button names reader and days. Addresses without a key (the wildcard, the chain's own functions) are refused; other contracts are not | `reader.spec.ts` |
| P2: N6-8, N6-9, N6-10 | "Not yet tried with this pool on BSC testnet", "It does not update by itself", and words for a permission Zama's network does not know yet | none: the first and the last cannot be shown on the mock chain |

The new reading was also run against the real access list, read only: for the transfer of `delegated-read-20261229.json` it answers that Gus lets Hal read, and nothing for a stranger.

| Command, on the fixed code | Result |
|---|---|
| typecheck of web, e2e, root | OK |
| `pnpm test`, core, keeper, scripts | 34, 67, 24, 45 passed |
| `pnpm e2e`, fresh local chain | 128 passed, 108 skipped |
| `pnpm e2e golden-path --repeat-each 3`, fresh local chain | 30 passed |
| the new and changed tests against bbcf616's pages, before the fix | 7 failed in e2e, 1 in core (on the missing words of `PRIVACY.md`; what it opens was the same before) |
| `who-can-open.spec.ts` and the private-mode test against chain 97, read only | 9 passed |

Page length of `/app` is unchanged: live 1.77, 1.98, 1.98, 1.99; mock 1.73, 2.05, 2.08, and 2.12 after a settled round.

Still not checked: a permission, a read and a stop on the pool of the site, and the time after a stop (the two transactions above, about 0.00001 test BNB from Guest 1). Once that is done the line "We have not yet tried any of this with this pool on BSC testnet" on the page and the last table row in `PRIVACY.md` must change. No transaction was sent on any public chain; round 47 is untouched.

### N6, the run on BSC testnet and two P2s (29 December 2026)

QA passed 7d236eb. The run that BATCH.md asks for was approved for exactly two transactions from Guest 1, and that is what was sent. Record and pictures: `evidence/reader/`.

| Step | Result |
|---|---|
| 1. Guest 1 opens its own balance | 140.01 U |
| 2. Guest 2 tries to read it | refused, "No permission from this wallet to yours ..." |
| 3. Permission for 7 days | `0xdb66ebd010e334a8ea3642e3e3221981edd31f353d9617a6eb642db2f27fee9a`, block 151253295, 55,667 gas |
| 4. Guest 2 reads | 140.01 U in 6.1 s; by script both wallets get 139815427 share units |
| 5. An older payment, and the private dollars | the payment opens, the same amount as for its payer; the dollars are refused by the SDK and, asked directly, by Zama's relayer |
| 6. The card of that payment, about Guest 2 | "no" before, "yes ... the payer lets it read" with the permission |
| 7. Stop | `0x0e265437217a730734b9d3bc7e0b5bcecbba9671f0c8665300ca828c4dea41ca`, block 151253472, 37,923 gas |
| 8. Page and card afterwards | refused; "no" |
| 9. Relayer asked directly after the stop | refused from the first request, sent 1.5 s and answered 5.2 s after the time of the stop's block. 20 refused, none opened; 12 more say nothing, because the relayer did not accept the timestamp of the signature (our clock was slightly fast) |

Guest 1: 0.0007802081 test BNB before, 0.0007708491 after; the difference is exactly the gas of the two transactions, and its nonce went from 14 to 16. Round 47 was open before and after.

- QA-N6-11: the warning about a published key now also uses the list that is built into the site, so a broken `guest-wallets.json` does not remove it. Without any answer the button stays off and the page says why. Test: "the list of published wallets does not load: ...". Failed before.
- QA-N6-12: a second press within a second of the last one does not count. Test: "a published guest key as the reader: ...". Failed before.
- `guestFile` in `web/src/app/cast.tsx` is exported for this; nothing else there changed.
- QA-N6-13 to 15 are left, as asked.

### T1: text pass before the recording (29 December 2026, branch `t1` from 207276d)

Text, and one run on BSC testnet. No contract and no workflow changed.

**The run.** Step 2 of "Try it in two minutes" on the live site (207276d), driven by a browser script. Record and pictures: `evidence/guest-pay/`.

| | |
|---|---|
| Transaction | `0xc9e4a8c8a1c777b6eaaea805aaecd3b9c073501e2d9d7508f39bcac6407bbf26`, block 151262891, 611,332 gas at 0.1 gwei |
| Guest 1 saw | "Sent 10.00 U to Guest 2"; under "Who can open this?" yes for both guests, "on the list" for the contract, no for House 1, our keeper, our deployer and anyone |
| Guest 2 saw | "Received from Guest 1: 10.00 U" |
| Guest 1's test BNB | 0.0007708491 before, 0.0007097159 after: exactly the gas. Nonce 16 to 17. Pool balance before: 140.01 U |

The site picks a guest by chance, so the script pressed "Disconnect" and chose again until it had Guest 1. The script lets one transaction out, only a payment from Guest 1 to Guest 2. Round 47 was open with the same three members before and after.

**Text, from the list in the review:**

| Where | Now |
|---|---|
| Home | "The same amount, paid in Float"; also in the replay's text for `plain-01` |
| The range in "What can be worked out" and "Why this matters" (`inference.ts`) | "at most 80.00 U above or below the round's net into Venus (below zero if money came out)"; for two house joins "80.00 to 240.00 U less than the round's net". Beside it: it holds if each house wallet moved 40.00 to 120.00 U, as our published rule says. Before, the page called the range certain, which the chain cannot show |
| Under "Hidden" | Guest wallets are the exception |
| "Add to the pool" | The pool lends your money out on Venus. A loss there is a loss for every member |
| `#/reader` | The page shows the reader the balance only; other software can open the rest |
| Replay | "Three moments from our recorded runs" |
| Limits page and `LIMITS.md` | What a round does and does not do, as in the README; "Zama says" for Q1 2027 |
| README | Step 2 with its transaction; gas with three payouts; "Would the application break", "Use case", first Nym row |
| `SAFETY.md`, `NYM.md` | `release` does not check its burn; the service worker, read and not measured; why the panel can show a longer median |

`docs/STATES.md` does not hold the range, so it did not change.

**Not done:** a row for the Zama App under "What is new" (a new claim about another product, to be checked first); folding "What can be worked out" (no warning goes into a fold); a paragraph in the README about what comes after testnet.

| Command | Result |
|---|---|
| typecheck of web, e2e, test, root | OK |
| `pnpm test`, core, keeper, scripts (status tests for each cell included) | 34, 67, 24, 45 passed |
| `pnpm e2e`, fresh local chain | 128 passed, 108 skipped, 1 failed: "A9 ..." still asked for the old sentence about Zama's mainnet. It now asks for the whole new one |
| `pnpm e2e golden-path --repeat-each 3` after that, fresh local chain | 30 passed, A9 included |
| Page length of `/app`, limit 2.2 | mock 1.73, 2.05, 2.08, and 2.16 after a settled round (2.12 before); live, read only, 1.77, 1.98, 1.99, unchanged |
| Links | 10 files, 148 local links, 0 broken; BscScan and one npm page answer 403 to scripts |
| README words | 2,343 in all, 819 before the judges' table |

Two earlier runs failed because the scripts tests and `pnpm local` ran at the same time: both use `packages/core/deployments/31337.json`, and the tests delete it when they end. Run them one after the other. One transaction was sent on a public chain, the one above.

### T1 after QA (qa-t1.md on 9fe9f47: 0 P0, 1 P1, 4 P2; 29 December 2026, docs only)

| Finding | Now |
|---|---|
| F1 (P1), `PRIVACY.md` called the range certain | It holds if both house wallets kept to the rule, which the chain cannot show |
| F2, "In every round" | Names the exceptions, read from `memberInfo` for all 47 rounds: both left in 13, 28, 37 and 41 (our script), both joined in 6, 25, 34, 40 and 44 (only the keeper beside them). QA's text did not have the second group |
| F3, who made the run | README: "Our script ran this once" |
| F4, the sentence on `#/replay/plain-01` | Open: a string on screen, not in this round |
| F5, "5 seconds" without a source | The figure is out of `NYM.md` |

No transaction, no code changed.
## F1: a frame, a window or a worker in a private tab (29 December 2026)

Claim of two reviewers: in private mode a WebSocket taken from an iframe reaches a BSC node directly. **True**, reproduced on the live site and a local build of `207276d`, read only: `wss://bsc-testnet.drpc.org` answered `0x61` to an empty frame, `srcdoc` and sandboxed frames, an empty window, blob workers and shared workers. Speculation rules (loading an address ahead) got out over HTTPS too. No code of the app or of Nym's client was seen doing it.

- Fix in `web/index.html`: `connect-src wss:` is now `wss://*:9001`, and `script-src` has no `'unsafe-inline'`. In Nym's directory all 575 entry gateways with a `wss` port offered 9001.
- Still open, now in `docs/NYM.md`, section 5: any host on port 9001, WebRTC from a frame or window, leaving the page or opening another site, a new window with a plain file of this site. Not shown: preconnect and dns-prefetch. QA found two more, see below.
- One sentence of the private-network strip and two of `docs/NYM.md` said more than was true and are changed.
- Test: "a frame, a window or a worker brings no direct WebSocket to a BSC node" (private-network.spec.ts). Before the fix all six attempts went out; after it none. The same six run in the test over the real mixnet: 12 passed, 1 skipped (the mock build's).
- Typecheck clean (web, e2e, test, root). Unit: 34 test, 67 core, 24 keeper, 0 failed; scripts: pass 45 fail 0 . Full browser suite on the local mock chain: 129 passed, 109 skipped. Golden path three times: 39 passed.

### F1, fix round after QA (29 December 2026)

- QA-F1-1: closed. A worker started through a frame from this site's file of Zama's encryption code had no policy. Reproduced under `/float-pool/` with the service worker on: `0x61` from a BSC node over HTTPS and over WebSocket, and an answer from Zama's relayer. With `worker-src blob: <address of coi-serviceworker.min.js>` all of them end in "worker error" and the network log holds none of the requests; the service worker is in control, the tunnel comes up and the self-test encrypts through the mixnet (56.8 s, then 31.5 s; 0 sends). The attempt is now the seventh in the test and goes out without the fix.
- QA-F1-2: open, documented. `<link rel="prerender">` reached our listener in the full Chromium 161, not in the headless shell the tests use. The strip now says only what the app does.
- QA-F1-3, 4, 5 and 7: texts corrected. QA-F1-6 (the raw gateway error at the end of the strip) is left; it is older than F1.
- Still open for code put into the page: any host on port 9001, WebRTC (UDP and TCP), prerender, leaving the page or opening another site, a new window with a plain file of this site. Not shown: preconnect and dns-prefetch.
- Real mixnet spec: 12 passed, 1 skipped. Typecheck clean (web, e2e, root).

### F2: Zama's encryption worker starts again in private mode (29 December 2026)

- QA-F1-8, caused by the `worker-src` change of F1: our worker started from a blob with a static `import` of our own file, which the narrower policy refuses. Zama's SDK then encrypted in the page. Reproduced under `/float-pool/`, service worker on, real mixnet: longest stop of the page 4,361 ms, with the SDK's warning. After the fix 325 ms, no warning (58.3 s, then 20.3 s for the two encryptions; 0 sends). Playwright's Firefox: 945 ms, no warning.
- Fix in `encryptWorker()` (`web/src/app/route.ts`): the blob loads the file with `import()` and gives it the first message again. The policy itself is unchanged.
- Still closed: the worker from a file, through a frame (QA-F1-1). A blob worker that loads the same file with `import()` keeps the page's policy: it refuses to make a function from text, and nothing is in the network log.
- Test: "an encryption runs in Zama's worker, not in the page, which stays usable" (private-network.spec.ts). It fails without the fix on the SDK's warning; the page stopped for 11.6 s there and 0.3 s with the fix (no service worker in these tests, so one thread).
- Why nothing caught it: the SDK falls back by itself, so the encryption succeeds. The tests in private mode encrypted nothing, the mock chain has no such worker, and the self-test runs of F1 looked only at the result.
- Real-mixnet spec: 13 passed, 1 skipped. Not shown: Playwright's WebKit on Windows. Its page crashes in the private self-test, with this fix and without it alike; the direct self-test passes there.
## T2: round line, payment times, top of the README (29 December 2026)

- `NetLine.tsx`: "300.00 in, 80.00 out, Venus saw 220.00.", still computed. Checked against `evidence/runs/netted-07.json`: joins 60 + 40 + 200, exit 80, net 220.001595.
- `evidence/timings.md`: four payments of 32.5, 32.8, 37.7 and 38.2 s added in a table of their own, each read at its source. The first three sources (`cuts.json` of the recordings) are not in this repository. "Every run is counted" was not true and now speaks only of what the browser tests wrote; changed in `e2e/timings.ts` too, which writes that section.
- Top of `README.md` replaced with the text of the pitch stage, each sentence checked. Two differences from that text: the Zama App links to Zama's post about it, because the linked page did not show "send" and "swap"; GhostLend opens the net "and its direction", as its contract does.
- T2, fix round after QA: the README says again that what you make private before a round is public (`FloatWrapper.wrap` takes the amount in clear and adds it to `publicIn`) and that a round does not protect you from someone who knows the others' amounts; the two Zama vault pages are linked where each network is named; GhostLend's members take their amounts back themselves (`quit` in `GhostGate.sol`).

### T3: comparisons with other projects (29 December 2026)

- Read, not run: Lattice at `6b9374a`, Antiphase at `b53b47c` (both still the newest commit), GhostLend's `GhostGate.sol`.
- Cut from the README: "New, as far as we know, ..." and "As far as we know, yes, on BNB Chain". Lattice takes deposits and withdrawals to the same Venus market in batches (`VenusBatcher.sol`), and its share is OpenZeppelin's wrapper unchanged (`LatticeWrapper.sol`), so it can be sent. Its app calls no plain transfer.
- Added: a row for Lattice in the README and on the site, Antiphase's `abortStaleEpoch` after `DECRYPT_TIMEOUT = 1 hours`, and the date. The site's table no longer says "What is new here", nor that GhostLend refunds by itself.

### T4: small open items (29 December 2026)

- Four wordings from the QA of T3. The README section is now "What other projects do, and what Float does"; the old anchor `#what-is-new` still works.
- `AI_USAGE.md` and `tools/check-commits.mjs` say that AI agents wrote the code and also made commits, and that the owner asked for no attribution lines.
- Licence notices added: `encrypted-types` 0.0.4 (MIT, read in its LICENCE file) and `@openzeppelin/contracts-upgradeable` 5.6.1 (MIT in its package.json; the npm package holds no licence file, so the copyright line is from the LICENSE of the same version on GitHub).
- QA-F1-6: without a connection to the Nym mixnet the strip says how often it tried; the raw error is in a fold. Test: "without a connection the strip says so in plain words, and the raw error is in a fold" (chain 97 build, skipped on the mock).
- judge-eye-26: nothing changed. A typed address that is not on the list already gets "no" and "Not on the list for this amount", with time and block. That is the access list's answer, not a refused attempt to decrypt.

### R1: skeleton of the redesign (30 December 2026)

- Every address of the route map opens (`web/src/app/App.tsx`, `app/paths.ts`), with today's parts inside. `/app` is still the page with everything on it (`pages/Entry.tsx` hands on to `AppPage.tsx`); leading on to `/received`, `/pay` or `/add` belongs to R8.
- Old addresses: `?tx=0x…` behind any page, with `&who=1`, leads to `/tx/0x…` with `replace`; what stands before the hash stays. The receipt was a dialog and is now the page `/tx/:hash`. "Close" goes back, or to the page the old address named.
- Theme layer `web/src/skin/`, parts `web/src/ui/`, frame `ui/Page.tsx`: whose view, menu on the left (none for an outsider), connection, reminders, the step of an action whose form is not on the page, foot. Nothing right of x = 1440. Font: Hepta Slab instead of Archivo, notices changed.
- `scripts/test/skin.test.ts` fails on a colour, a font family or a font size outside `skin/`. Tried with planted ones: thirteen in CSS and five in TSX in the test itself, and one put into `pages/home.css` by hand.
- Results of actions are kept in memory beside the errors (`useResult`), for each wallet; after a reload the form is empty.
- Splits without a change of behaviour: `features/actions` into `add`, `pay`, `take-out`, `cash-out`, `unfinished` (what they share is in `forms.ts`); `features/balance` into `lead`, `received`, `position`; `features/safety` into `worked-out`, `if-fails`, `recent-rounds`; `styles.css` into one file per feature. The parts of `AppPage` that other pages need: `features/round/panels.tsx`, `features/wallets/signer-line.tsx`, `components/ChainDown.tsx`.
- Gone from the screen: the outsider's column and its button on a phone (now `/outside`), the heading "What you see", the layout of `?capture=1` (the address still works).
- New test ids: `viewer`, `viewer-note`, `menu`, `foot`, `how-link`, `outside-link`, `task-line`, `round-reminder`, `unfinished-reminder`. None renamed. The class `drawer-toggle` and the `dialog` are gone.

Tests: 240 in 18 files before. A test that moved kept its title, unless the last column says otherwise. Changed in what they assert, because the thing is gone or has moved:

- "capture mode keeps the tabs and is larger": `?capture=1` has no layout any more. Replaced by the menu on every page.
- "1920 px: the replay and the limits stand in the middle ...": they stand in the left column now, and the corner is free.
- "capture: nothing under the face cam ...": now without `capture`, on every route, as a visitor and as a guest.
- "P1-2: the caption appears ...": the receipt no longer lies beside the round, so the check that it leaves the line readable is replaced by closing it and finding the line again.
- "home: headline ...": subhead and trust line are read on `/how`; golden beat A1 still reads them on home.
- Whatever looked at the outsider's column opens `/outside` first (`e2e/pages/outside.ts`).

| Old file | Title | New file | New title |
|---|---|---|---|
| actions.spec.ts | own pending: your row is opened, too much is refused before sending | pay.spec.ts | same |
| actions.spec.ts | cash out: the warning, both steps, and public dollars arrive | cash-out.spec.ts | same |
| actions.spec.ts | reveal guard: Ben is stopped from giving his pay away | cash-out.spec.ts | same |
| actions.spec.ts | public exit: a lone leaver needs nobody | take-out.spec.ts | same |
| actions.spec.ts | house truth: the page says what we can work out | add.spec.ts | same |
| actions.spec.ts | slow state: the message and the rescue time after two minutes, and a refresh resumes | round.spec.ts | same |
| actions.spec.ts | my payments: the list and the CSV | wallet.spec.ts | same |
| actions.spec.ts | found tx: a payment and a settlement this wallet did not send | tx.spec.ts | same |
| actions.spec.ts | moved versus seen: only for amounts we disclosed that match the chain | round.spec.ts | same |
| actions.spec.ts | 390 px and capture: the forms fit | entry.spec.ts | 390 px: the forms fit |
| clarity.spec.ts | a settled round is not called closed, and paying out is offered at once, as the second thing | round.spec.ts | same |
| clarity.spec.ts | the outsider column never says joined of someone who left, and a settlement moves the pool's total with it | outside.spec.ts | the outsider's page never says joined of someone who left, and a settlement moves the pool's total with it |
| clarity.spec.ts | while a new balance is opened the old one is dimmed and called old | wallet.spec.ts | same |
| clarity.spec.ts | somebody who has money never sees the first steps, also while the page loads | entry.spec.ts | same |
| clarity.spec.ts | interest: what is waited for is said until a cent is there, then the cent is shown | wallet.spec.ts | same |
| clarity.spec.ts | capture mode keeps the tabs and is larger | shell.spec.ts | the menu is on every page of a member, on the left, and none on an outsider's |
| clarity.spec.ts | a round of only joins, or only exits, says that its total is public; on camera only the staged cast is listed | outside.spec.ts | same |
| clarity.spec.ts | the limits do not promise that more members hide an amount from someone who knows the others | limits.spec.ts | same |
| clarity.spec.ts | with nobody to finish a round with, the page says so before anything is added, and stops when the house is there | round.spec.ts | same |
| clarity.spec.ts | keeper off: a guest joins beside the seated house, is told at once to finish, and does; the next one is told that he cannot | round.spec.ts | same |
| clarity.spec.ts | the limits say that guest keys are shared only where guest wallets are set up | limits.spec.ts | same |
| clarity.spec.ts | a bare refusal of the contract is said in words, not in its bytes | add.spec.ts | same |
| clarity.spec.ts | a guest whose pool balance is empty: the form says why, and nothing is sent | pay.spec.ts | same |
| clarity.spec.ts | a guest pays another guest and sees it as the person paid | pay.spec.ts | same |
| clarity.spec.ts | Watch a real round lands on the netted round as a story, the result first | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-02: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-03: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-04: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-05: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-06: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | cashout-07: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | guest-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | guest-02: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | held-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-02: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-03: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-04: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-05: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-06: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | netted-07: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | plain-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | proof-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | publicexit-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | redeem-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | rescue-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-01: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-02: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-03: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-04: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-05: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-06: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | staged-07: the result first, and no code names | replay-runs.spec.ts | same |
| clarity.spec.ts | redeem-01: what Venus saw is the figure in the receipt, and an all-public run has no amounts to disclose | replay-runs.spec.ts | same |
| clarity.spec.ts | home says whose wallets are on it before anything is opened | home.spec.ts | same |
| clarity.spec.ts | with nobody to finish a round with, watching a recorded one is the first thing to do | entry.spec.ts | same |
| clarity.spec.ts | no node answers: the recorded figures stay and are called recorded, and no sentence ends twice | home.spec.ts | same |
| clarity.spec.ts | no node answers: the replay does not say that it read the chain | replay-runs.spec.ts | same |
| clarity.spec.ts | the home page: what moved and what Venus saw on the first screen, why there are rounds, and that it earns | home.spec.ts | same |
| clarity.spec.ts | alone beside round at 1366 px: both cards on home and in the replay, and each opens its own transaction | home.spec.ts | same |
| clarity.spec.ts | alone beside round at 390 px: both cards on home and in the replay, and each opens its own transaction | home.spec.ts | same |
| clarity.spec.ts | no node answers: the two cards stand, as recorded figures | home.spec.ts | same |
| clarity.spec.ts | on a full screen no address and no seal on /app is smaller than 18 px | entry.spec.ts | same |
| clarity.spec.ts | the list of runs tells them apart in plain words | replay-runs.spec.ts | same |
| clarity.spec.ts | 390 px: the button that closes the explorer card is on one line, whatever the title | tx.spec.ts | same |
| clarity.spec.ts | 1920 px: the replay and the limits stand in the middle, and not in the recording layout | shell.spec.ts | 1920 px: the pages of reading stand in the left column, and the corner is free |
| clarity.spec.ts | the site goes on when the first node does not answer | shell.spec.ts | same |
| golden-path.spec.ts | A1 the same amount, paid in public and in Float | golden/a1-home.spec.ts | same |
| golden-path.spec.ts | A2 Ana pays Ben 80 and his phone reads it | golden/a2-pay.spec.ts | same |
| golden-path.spec.ts | A3 300 in, 80 out, and Venus sees 220 | golden/a3-round.spec.ts | same |
| golden-path.spec.ts | A4 the settlement and Ben's leave on the explorer, and the technical details | golden/a4-tx.spec.ts | same |
| golden-path.spec.ts | A5 Dee leaves alone: the round is held | golden/a5-held.spec.ts | same |
| golden-path.spec.ts | A6 what an outsider sees matches the chain | golden/a6-outside.spec.ts | same |
| golden-path.spec.ts | A7 the aged position | golden/a7-position.spec.ts | same |
| golden-path.spec.ts | A8 Ben takes out 30, not 80, and Ana keeps her own list | golden/a8-cash-out.spec.ts | same |
| golden-path.spec.ts | A9 if something fails, the limits, and the replay link | golden/a9-limits.spec.ts | same |
| golden-path.spec.ts | A9 the proof links include the privacy page | golden/a9-limits.spec.ts | same |
| shell.spec.ts | home: headline and both cards with numbers | home.spec.ts | same |
| shell.spec.ts | home: the proof line is built from a netted run and its round on chain | home.spec.ts | same |
| shell.spec.ts | app: two columns, outsider panel, who can read what, limits | outside.spec.ts | app and outside: the outsider's page, who can read what, limits |
| shell.spec.ts | explorer card: a settlement is one Venus row and 3 internal moves | tx.spec.ts | same |
| shell.spec.ts | 390 px: no horizontal scroll, the outsider view is a drawer | shell.spec.ts | 390 px: no horizontal scroll, the outsider view is a page of its own |
| shell.spec.ts | capture: nothing under the face cam, also after scrolling | shell.spec.ts | nothing in the corner of the camera, also after scrolling, on any route: a visitor |
| shell.spec.ts | signers: no wallet in this browser is said in plain words | entry.spec.ts | same |
| shell.spec.ts | signers: a wallet on another network gets a way on | entry.spec.ts | same |
| shell.spec.ts | signers: the test key and an injected wallet | entry.spec.ts | same |
| truth.spec.ts | P0-1: money you were paid is never shown as interest | wallet.spec.ts | same |
| truth.spec.ts | P0-1: a join from outside this browser is not interest either, unless we disclosed it | wallet.spec.ts | same |
| truth.spec.ts | the keeper's stand-in house wallets are labelled as ours without any staging file | round.spec.ts | same |
| truth.spec.ts | P0-2: 'all wallets are ours' only while no other wallet is on screen | shell.spec.ts | same |
| truth.spec.ts | P0-3, P0-4, P2-5: no 'only you', no 'never decrypted', and the join note goes when the money does | round.spec.ts | same |
| truth.spec.ts | P1-2: the caption appears on a round made in the page, from this browser's own wallets | round.spec.ts | same |
| truth.spec.ts | P1-5: with a slow connection a round that closes is never shown twice | round.spec.ts | same |
| truth.spec.ts | P2-1: a wallet short of gas is told so | add.spec.ts | same |
| truth.spec.ts | P2-4: an amount or address the form refuses is explained | pay.spec.ts | same |
| truth.spec.ts | QA2 N4: once the round is closed the house statement says so, in words a first visitor can follow | round.spec.ts | same |
| truth.spec.ts | QA2 N9: a wallet without gas gets a whole sentence | add.spec.ts | same |
| truth.spec.ts | P1-1: a rescued round says so and offers no button | round.spec.ts | same |
| ux.spec.ts | ux: headline, line under it, both cards and the buttons share the first screen at 1366 x 768 | home.spec.ts | same |
| ux.spec.ts | ux: headline, line under it, both cards and the buttons share the first screen at 390 x 844 | home.spec.ts | same |
| ux.spec.ts | ux: home says who needs this, with sources; the app does not repeat it, and every limit is one click away | home.spec.ts | same |
| ux.spec.ts | the figure on top is everything the wallet holds hidden, before and after it leaves the pool, and says how it earns | wallet.spec.ts | same |
| ux.spec.ts | money from a house wallet is said to be a demo payment of ours | received.spec.ts | same |
| ux.spec.ts | a round with one house wallet on each side says so, and that both are ours | round.spec.ts | same |
| ux.spec.ts | the page says how often a member's own wallet will ask, and the wallet asks that often | actions.spec.ts | same |
| ux.spec.ts | a guest wallet is not an independent member and its amount is not called hidden | add.spec.ts | same |
| ux.spec.ts | a round with only joins, or only exits, does not call its public total sealed | round.spec.ts | same |
| ux.spec.ts | after joining, the next step is in view and does it | round.spec.ts | same |
| ux.spec.ts | a guest's sealed balance and next step share the first screen at 1366 x 768, and the strip covers no field | pay.spec.ts | same |
| ux.spec.ts | a guest's sealed balance and next step share the first screen at 390 x 844, and the strip covers no field | pay.spec.ts | same |
| ux.spec.ts | the button that stays at the top finishes the round, and a failure is said where it can be read | round.spec.ts | same |
| ux.spec.ts | the app is about two screens long while a round that can close waits above a settled one | entry.spec.ts | same |
| ux.spec.ts | the app is about two screens long, with and without a wallet | entry.spec.ts | same |

Same file, same title: actions.spec.ts (2), confirmed.spec.ts (5), hardening.spec.ts (14), independent.spec.ts (9), member.spec.ts (1), private-network.spec.ts (15), private-send.spec.ts (7), reader.spec.ts (9), replay.spec.ts (40), shell-local.spec.ts (1), shell.spec.ts (5), states.spec.ts (5), visitor.spec.ts (2), who-can-open.spec.ts (11).

New: "nothing in the corner of the camera, also after scrolling, on any route: a guest" (shell.spec.ts); "every route opens for a visitor, with the frame around it" (shell.spec.ts); "every route opens for a guest, with the frame around it" (shell.spec.ts); "every old address leads to its page, and what stands before and after the hash is kept" (shell.spec.ts); "a payment from an address: nothing is sent for it, its step is said on other pages, and its result is there again until a reload" (shell.spec.ts); "a round of your own that waits for a press is said on every other page, and the line leads to it" (shell.spec.ts).

Known gaps: `docs/PRIVACY.md` and `docs/STATES.md` still speak of the outsider's column; `scripts/capture.ts` (R9) expects it on `/app`; the reading line of private mode on `/app` still names "earlier rounds" and "the rest of what can be worked out", which are shown on `/outside` now (`app/missing.ts`, R6).

Runs for R1: CI skips 111 tests on the mock chain. Of those, 107 ran on BSC testnet by hand (`private-network`, `who-can-open`, `replay`, `replay-runs`, and the testnet halves of `home`, `entry`, `shell`, `tx` and `reader`; none of them sends a transaction). One failed there, "1920 px: the pages of reading stand in the left column": the test waited for a menu that an outsider's page does not have. The test is corrected and passes. Not run: `member` and `private-send` (three tests; they send transactions), and one test of `independent` that waits for a run file nobody has recorded yet. `independent.spec` looks for "All wallets on this screen are ours" in the foot now, where that sentence stands; in the bar on top it could no longer fail.
## R9: film tools of the redesign (30 December 2026, branch rd9)

- Built: `scripts/film-stage.ts` (dry run unless `--send`; `check`, `fund`, `joins`, `members`, `close-47` behind `--close-47`, and `rehearsal` on the mock chain only), `scripts/record-film.ts`, `scripts/lib/film.ts`, and `scripts/capture.ts` rewritten to the nine shots of the video plan. The recording section of `docs/OPERATIONS.md`.
- Removed with the old recording, as planned: the "wait cut" stamps, the phone pane and the BscScan shot, with their two unit tests in `scripts/test/film.test.ts` ("a long wait is cut and stamped", "overlapping waits are one wait"). Waits now fall between shots, so nothing is cut out of one. Replaced by tests of the take and of the shot files. In `stage.test.ts` capture's "cannot start" now asks for the take's cast instead of Fay.
- `pnpm capture` no longer starts a keeper and no longer needs `demo:stage`: Ben's own browser closes, settles and pays out.
- Checked: `tsc -p tsconfig.json`; `scripts/test/film.test.ts` 6 of 6; the new whole-take test and the 8 safety and staging tests of `stage.test.ts` and `safety.test.ts` named in the report. On the mock chain shots 3 and 9 were recorded once from today's pages (routes patched by hand, not committed). On BSC testnet: `check`, and dry runs of `close-47` and `fund`. No transaction on any public chain.
- Waits for R10: the routes and the words "Use …" and "Ask again" in `PAGE` of `capture.ts`; shots 1, 2 and 4 to 8 have never run; the rehearsal video. Today's numbers give "Use 40.00", not the 30 of the video plan.

## R9 QA fixes

R9-1, R9-2, R9-3, R9-4 fixed on rd9; R9-5 left for the R10 rehearsal. Mock chain only, nothing sent on 97 or 56.

## R1b: cover and on-chain parts

Built: the cover on the left of every page (name, address, Disconnect, menu, rosette, network, last block read; full, front and slim; dashed for an outsider, on the entry page and for a wallet elsewhere), the contracts in the foot, the viewer `elsewhere` with one button that asks for the switch, `useLastBlock`, `useTxBlock`, `usePendingHandles`, `useTrail`, and the parts `Steps`, `Handle`, `TxLine`, `Money unit`, `Row aside`. The step list stands next to the button of every action; for the finishing of a round only its current step, because that button is in the strip that stays at the top.

- `/selftest?round=N` shows the pending handles of a round and asks for the last block on request. No page uses those two yet; the tests need a place that does.
- A failed transaction, a receipt that is late, and a node that is silent are made in the tests by changing the node's answer on its way to the page: the mock node gives out no hash for a transaction that fails. The page's code is the same for both.
- Requests about a payment (receipt 2, transaction 1, estimate 1, sent 1) were counted on ecf33c7 first, in the same way; the test holds the new build to these numbers. The cover adds one question of its own to every page, `eth_blockNumber` on the timer of the regular reads. It is not part of a payment and that test does not count it.
- Files of other packages, small edits: `cover` on ten pages; `signer-line.tsx` lost its "Disconnect" (the cover has it, twice was ambiguous); on Home the testnet line moved up under the two cards, because the page got narrower and it had left the first screen, and the second card got a little wider, because the seal reached into the corner of the camera.
- Tests: the menu no longer has the name of the product in it (it is on the cover); the entry page says "No wallet" and has no note; Home has no name on it for a visitor. The corner test is unchanged.
- On BSC testnet, by name, read only: `private-network`, `chain-parts`, `home` and `shell`. One test of `shell` failed first: it wanted the reading pages to begin left of x = 300, where the slim cover stands now. It measures against the cover's edge instead (300 px, page at most 80 px beside it) and has "beside the slim cover" in its name.

### R1b after QA

- A receipt that comes after the page stopped waiting carries its status: a failed one is called failed, in the words of one that came in time. `useTxBlock` returns `{ block, failed }` now, not a number.
- Wallet on another network: one sentence and one button in the frame, on `/round` and `/reader` too. The wallet chooser does not stand below it; "Disconnect" leads back to it. A refused switch is said. The sentence names the button that is there ("press Switch to BSC testnet").
- The hash of a failed transaction stands once in the steps and once in the line below. On a phone the cover says "block N". Every outsider's page says "Connect wallet". The self-test of a round says "none", and "does not exist".
- The count of requests about a payment includes the polls for the receipt without an answer: 14 receipts (12 held back by the test), 1 transaction, 1 estimate, 1 sent, on ecf33c7 and here. The page's own regular reads are not counted.
- Run: `pnpm walkthrough` on a fresh mock chain, 8 passed; `chain-parts`, `shell`, `entry`, `hardening`, `reader`, `confirmed` and `outside` on the mock chain, 65 passed; `chain-parts`, `shell`, `who-can-open`, `private-network` and `home` on BSC testnet, read only, 49 passed.

## R4: seen from outside

Built: the page of a payment says "Ana paid Ben", sealed, with the ciphertext handle and the transaction line; "Who can open this?" is its main button and opens on the same page three rows (payer, payee, anyone) and a field for any other address, in one screen at 1920x1080 and 1440x900. The contract, keeper, deployer and the other member are behind "The contract that holds it, and the others we asked about". `/outside` shows the pool total, the last rounds and what is hidden; what can be worked out is a click away. In private mode no address in the panel of `/tx` leads to BscScan. (This said the same of `/outside`, which was not true then: only the signed-in wallet's own line was unlinked. Fixed after QA, below.)

- Outside the owned files: `ui/parts.tsx`, one optional prop `linkTestId` on `TxLine`, so that the specs of other packages still find the BscScan link of a receipt.
- Renamed or removed: the button "Open on BscScan" on the card is the "View on BscScan" of the transaction line now (same test id `explorer-open-bscscan`). "Block N." left the card's last sentence; the block stands in the transaction line. The who-can-open table is a list (`who-list-name` is its caption).
- `node_modules` of this worktree are junctions into `wt-rd1b` (same commit and lockfile): four installs at once did not finish.

### R4 after QA

- Who paid whom stays on one line; only "sealed" goes below it. Two unnamed wallets are set smaller. The guest payment's page is one screen at 1920x1080 with the answers open (on a wide screen "Close" takes no line of its own).
- The typed address is written out in full under the field. Two guests: "The keys of ... are published, so anyone can use them to open this amount."
- In private mode no address on `/outside` or in the page of `/tx` leads to BscScan. The transaction's link and the foot's three contract links stay, and the foot says that they open outside the mixnet.
- A payment's page without a node says "The RPC did not answer." with "Ask again"; no card is spoken of.
- "Close" of a payment stands beside the handle now: on its own height-less line, "sealed" covered it on Ana to Ben at 1920. The layout test holds the two apart at 1920, 1440 and 390.
## R2: Pay and Received

Built: `/pay` and `/received` for film shots 1 and 2. `/pay` shows one thing at a time: the balance and the form, then the steps while the payment runs ("You are paying Ben" until the amount is read back), then "You paid Ben", with the handle from the payment's own event, what is left, the transaction and its block. Failed, moved nothing and no confirmation each have their own heading; declined, refused and offline bring the form back with what was typed. `/received` opens with who paid and how much.

- The form of `/app` and the one of `/pay` share their checks and their sending (`useForm` in `features/actions/pay.tsx`). `/app` looks as before; its rendering `Pay` goes when that page goes.
- `#pay-to` shows the name of a known address, and the address itself while the field has the focus. What is sent is always the address; the test reads the receiver from the event.
- "on Venus" is said only of an opened balance above zero. A sealed one is "in the pool", because it may be zero.
- What was asked for (receiver and amount) is kept in memory by wallet, not in the browser's storage: after a reload `/pay` shows the form.
- `e2e/specs/shell.spec.ts` (not of this package) has two changed expectations, the name in the field and the new sentence.
- The mock node gives out no hash for a transaction that fails, so "failed" and "no confirmation" are tested by changing the node's answer on its way to the page, as in R1b.
- Run: `pay` and `received` on the mock chain, 17 passed; the whole browser suite on the mock chain, 157 passed, 1 failed; `pnpm walkthrough` on a fresh mock chain, 8 passed; `received`, `shell`, `chain-parts` and `private-network` on BSC testnet, read only, 31 passed.
- The one that failed is "the handles that wait in a round…" of `chain-parts.spec.ts` (R1b): its helper notes a request before it has the answer, and reads "Block NaN" when the page is quicker. Alone it passed 3 times out of 4 here; it passed in CI. Neither the test nor its page was changed in this package.

### R2 after QA

- `/pay?to=…` with the receiver changed: what became of the payment is shown. The page remembers the link a press was made under, not the address that was paid.
- A receipt that comes after the page stopped waiting and says success: "Your transaction to Ben is in a block", its block, and that its amount was not read. The same heading stands over a payment whose read-back failed. "You paid" is only said of an amount that was read back.
- Once something was sent, on `/pay` and on `/app`, the form comes back without the amount.
- A reload while a payment waits: the tab keeps its hash and receiver (sessionStorage, no amount) until the receipt is read, and `/pay` shows the transaction instead of the form.
- `/received`: "Received from Ana. Worth now: 80.00". The chain holds shares; what they were worth when they were sent needs Venus's rate at that block, and the two BNB nodes this page asks first answer "missing trie node" for a block three days old. `/app`, `/wallet` and `/cash-out` say it in the same words.
- "In the pool, on Venus." only while the opened pool balance has at least as many shares as the payment.
- Nothing moved: the cause that was a guess is gone; "This happens when the wallet holds less than the amount" is a rule of the token.
- The guest's payment, the refusals and the hints are tested on `/app` as well as on `/pay`, as long as `/app` has a form.
## R1c: a suite that holds under load

- Cause of most of the flakes: this machine's disk. A program that is started for a test (keeper, staging script, a second Playwright run) reads a few thousand files first, up to two minutes while other builds run, and the tests counted that as part of what they waited for.
- `e2e/clock.ts`, `offTheClock`: the start of a keeper, a staging script and the two nested runs of `private-send.spec.ts` have a limit of their own (15 minutes, then they count as hanging) and take nothing from the clock of the test.
- `withKeeper` waits for the keeper's first "pass start" before the test's own waits begin, and says how long that took. A keeper that ends before its first pass fails the test at once, with the exit code.
- `scripts/test/stage.test.ts`, the keeper with three visitors: one clock over the whole became a limit for each wait and each script that it runs; a script that hangs is named.
- `chain-parts.spec.ts`, the block of "Ask again": the helper notes a question before its answer has arrived, so the test polls for the answer. "Block NaN" came from the test, not from the page.
- `home.spec.ts`, two cards side by side: both measured in one look. Between two looks the page above them may move by 2 px.
- In the page: a declined switch is forgotten on Disconnect, also when the refusal arrives after it. Once a late receipt says that a transaction went through, "may have gone through" is not said any more. The sentence about another network uses one name for ours, that of the button.

## R5: Cash out and Leave the pool

Built: `/cash-out` (film shots 6 and 7) and `/take-out`, one view at a time.

- `/cash-out`: balance in a sentence, amount, one warning sentence, "Use …" with the figure core works out, "Cash out anyway" (second press; a double click is not one). Then the steps, then "public" and "sealed to others" with the new balance's handle ("being opened" until that balance is read).
- `/take-out`: "Take out in a round", quietly "Leave now, in public", what alone would show before the press.
- A transaction sent whose receipt was not read is kept as hash and kind in sessionStorage (`float.sent.<chain>.<wallet>`), no amount: waiting, failed or late success, also after a reload. The record of an unfinished cash-out (`member.ts`, unchanged) still holds the asked amount, as before.
- The panel of `/app` keeps its own forms (`CashOut`, `Leave`), on the same checks and sending.
- `ui/Page.tsx`, one line: no reminder of an unfinished exit on `/take-out`, which has the box.
- On the mock chain the film's amounts give a balance of 79.998400 U and "Use 30.00"; a balance of exactly 80.00 is offered 40.00.
## R7: Home, How this works, reading pages (branch `rd7`)

Built: Home is one screen: the recorded payment ("Ana paid Ben", sealed) with its transaction line and the receipt's block, the switch "as read by" BscScan or Ben (Ben's side says that we chose and published the amount), the headline, the approved "who it is for" line, "Try it" as the one main button, the replay, and "Check this payment yourself" (the payment's page with "Who can open this?" open). `/how` has the subhead first, six short parts (two beside each other from 1200 px), and what Home gave up: the public payment, "Why a round?", the net line, the interest line, the live figures, the trust line, the quotes (folded) and every contract address. The replay, the limits and the reader's page are unchanged.

- On the mock build no run is bundled: Home shows the illustration and says so. `sessionStorage["float.fixtureRuns"]` (e2e only, labelled on screen) feeds it a payment, as it already fed the net line.
- Lines that come late have their room before they come: the block in the transaction line, the line under the switch, the net line.
- Specs of other packages with small changes, because what they looked for moved from Home to `/how` or the order of the buttons changed: `shell`, `tx`, `who-can-open`, `private-network`, `visitor`, `walkthrough`. No assertion was removed.
- Found on the testnet build only, and fixed: `/how` was 2.34 screens at 1440x900 (now 2.18: two details folded); Home jumped 25 px on a phone when the block arrived (lines reserved; `home.css` also reserves the second line of the cover's foot on a phone, a frame class styled from the page's file).
- Lengths on BSC testnet: Home 1.00 screen at 1920x1080, 1440x900, 390x844. `/how` 2.59 / 2.18 / 4.03. The plan's limit of 2.2 is set at 1440x900. `/limits` and `/replay` are excepted by the plan.
- Runs. CI on `8f008bc`: green (run 52906656490). `pnpm walkthrough` on a fresh mock chain: 8 passed. BSC testnet, read only: `home`, `how`, `shell`, `private-network` 57 passed; `who-can-open`, `replay`, `independent` passed before the last layout commits. Web typecheck clean.
- Not run to the end locally: the whole mock suite (stopped after 95 tests with no failure, the machine was too loaded; CI runs it whole) and the script tests (59 of 60 in the time given, one killed by the time limit; CI runs them). `golden/a1-home` and `a9-limits` are skipped on the testnet by their own setup.

### R7 after QA (qa-r7.md)

- F1: no "just now" on the page. The figures say how long ago they were read, counted on; after a question without an answer they say that too (`components/ReadAge.tsx`; `/how`, the interest line, the live rate on `/app`). A test cuts the node after a good load.
- F2, F6: Home with the real payment is one screen at 390x844, and with no node at 1920x1080 and 1440x900.
- F3: lines that come late have their words' room, unseen, before they come; tested with a slow node at three sizes.
- Lengths of `/how` on BSC testnet: 2.18 screens at 1920x1080, 1.78 at 1440x900, 1.70 at 390x844 with the long parts closed (they are closed on a phone until pressed, and stay open across a visit to another page). Little is spare at 1920.
- F4 and F7 reworded. Not changed: F5 (a phone with the outsiders' line or a guest signed in is more than one screen; it needs a choice of what to drop), F8 (`docs/PRIVACY.md`, S3), F9 (dated and linked comparison, older than this package).
## R3: Round

Built: `/round` and `/round/N` are a page of their own now (`features/round/page.tsx`), and `/round/N/details` is what stood on the card: receipts, steps, whose wallets and why that matters, both totals with the live check, recent times, the comparison with other projects. The page has the round line, one row per person with the sealed amount's name on the chain, one button, and after the settlement in, out and what Venus saw as a sum with the transaction's line. The details page has no buttons.

- `/round` without a number opens the round that comes first (`pickRound`), or the one before the open one while it waits, or the open one. The choice is made once and kept until the page is left, so that nothing else is under the pointer when somebody presses; from the press on the number stands in the address. A result that was old already when the page opened gives way: right after a join elsewhere the first reading may still show the round before.
- The sentences come from `status.ts`. New there, each with its reason in `docs/STATES.md`: what stands beside the button (`FINAL`, `THEN`, `PRESS`), "putting in" and "taking out" (`moving`), "2 of these 3 are ours" (`whose`), the one-sided round (`oneSided`, moved from the card), "300 and 80 are amounts we chose, not readable on chain." (`notOnChain`). `Status.waited` is how long a round that can close has waited, once that is half an hour.
- "In" and "out" are figures only where this browser knows every member's amount and they add up to the net on chain. Otherwise they are "sealed", and only once Zama's access list has said that neither total was opened. A round with one side has only the net and the sentence for it.
- Not taken away: the box at the top of `/app` with the part that stays while the page scrolls. `/app` is there until R8, `pay.spec.ts` (R2) tests that part, and the round's own page has none of it. "Finish this round" is still the name of the button there; on the round's page it is "Close the round" while the round is open and "Finish this round" once it is closed.

| Test ids on the page of a round | |
|---|---|
| kept | `round-id`, `round-state`, `round-members`, `round-status`, `round-net`, `member-row`, `own-pending`, `moved-vs-seen`, `disclosed-label`, `one-sided`, `rescued-note`, `round-held`, `take-back`, `finish-round`, `rescue-round`, `next-balance`, `slow-state`, `no-company` |
| `close-round` | on this page the button of every open round, also of one that can close; on `/app` as before only of one that has too few members |
| new | `round-page`, `round-headline`, `round-needed`, `round-ours`, `round-details`, `round-back`, `round-wallet`, `other-round`, `moving`, `show-mine`, `show-mine-failed`, `settled-block` |

Tests: the five of `states.spec.ts` run on the round's page now, with the steps and the net read on the details page. No test was taken away. Changed with a reason: "rescue is one press away" is "rescue is on the details page", because the fold is a link there; after one of two waiting rounds is finished the page stays with it and the other one is a link, where the box went on to the next by itself. New in `round.spec.ts`: seven on the mock chain and two that read chain 97. `golden/a3-round` looks at the sum on the page as well, for Ana and for a stranger; `golden/a5-held` presses "Close the round" there.

Outside the package: `e2e/local.ts`, one line, `finish()` presses "Close the round" on the round's page.

### R3: fixes after QA (qa-r3.md)

- F1, F2: the sentence under in and out is chosen from what happened (`Source` in `status.ts`): "we chose", "disclosed by us", or how many members' amounts the wallet read here and how many we disclosed. It says that only the sum was checked. Published amounts that do not add up to the net are refused with a sentence (`not-adding`, new id).
- F3: of the amounts kept in this browser a page uses only that of the wallet in use; without one, none. What is stored has not changed.
- Ruling after that: on the round's page in and out are figures only for a member. Whoever is not in the round, or has no wallet, sees the net; what we published stands on the details page.
- F4: less than half a cent is shown in full; a net of zero "nothing went to Venus", also in the steps of the details page.
- F5, F6: the button in `docs/STATES.md`; the whole page of a refused round, with its button, has to be inside the window again.
- F7: `session.ts` (R1b's), own commit: an error that the node gives to the sending itself is "No confirmation of the last step came from ...".

Tests changed, with the reason: P1-2 and `golden/a3-round` read the caption from amounts that two wallets had opened in one browser. That is what F3 ends, so both first check that the caption is absent, then disclose the amounts of the test's own wallets. `walkthrough.spec.ts` (own commit) discloses them too. New: three tests in `round.spec.ts` and two in `status.test.ts`. The zero net is simulated by changing the node's answer; the mock chain always rounds up a little.

R1 of the re-check: under a result of our own wallets the page says which figure it was given and which it read. All given: "300 and 80 are amounts we chose and gave to this page; it did not read them from the chain. It has checked only ...". Ben, who is the whole of one side and opened his: "80 is this wallet's own amount, read here. 300 is an amount we chose and gave to this page ...". Somebody who shares a side: "300 and 80 are made of amounts we chose. This wallet's own amount, 200, was read here; we gave the others to this page ...". "Disclosed by us" stays for the rest, and so do the details page's words. Changed for it: the sentence in `golden/a3-round`, `round.spec.ts` and `status.test.ts`.

R2 of the re-check: a member who opened their own amount still sees it after the settlement. On the result it is one row (`member-row`, `own-pending`), left out where the sentence names the amount already, so that Ben's page keeps three figures; all rows did not fit one screen (78 px too long with three). On the details page it is the member's row, the others stay sealed. `/app` is as it was. New test in `round.spec.ts`; the partly read result there may have four amounts now, because a guest's round is not filmed.
## R6: private network page

Built: `/network` says On or Off, how many answers came through the mixnet since the page was loaded (the length of the page's own list of requests, without failed ones and those under way), the same for BNB Chain's node and for Zama's server, what is reached directly, and "Ask again", which sends one real `eth_blockNumber`. `/network/details` has everything that stood in the fold: what it hides, measured times, the table of hosts, and the way to turn it off.

- The strip on top of every page is out of sight once the connection stands. It stays in the page with `data-phase`, which other spec files wait for. While it connects and when it stops it shows on every page, with the button that turns the mode off.
- The fold in the wallet chooser is a link to `/network` now, `data-testid="network-choice"` as before.
- Before an answer a server's line says "nothing asked yet", "waiting for an answer" or "no answer", never a way that was not used. A server that Zama's library asks besides these two is named in a line of its own, because the total counts it.
- `app/missing.ts` no longer names "the rest of what can be worked out" on `/app` (it is on `/outside`), and names "earlier rounds" only while the page waits for them.
- Tests: helper `e2e/pages/network.ts` with a stand-in for Nym's client; three new tests in `private-network.spec` (count against the requests the stand-in was given, the three states on every page, one screen and free corner). In the old ones the mode is turned off from the strip or the details page instead of the fold; one check that the chain is read again looks at the last block instead of the rate on `/app`. No test was removed.
- The page keeps the last 2,000 requests (`route.ts`, not touched), so the count stops rising there.
- Runs on `7c62f94`: `private-network` on BSC testnet through the real mixnet, read only, 17 passed, 1 skipped (mock only). An earlier run of it had one failure: Nym's network reported a mixing layer without nodes, and the page said "failed" as it should; the same test passed minutes later. The real run also showed that a count of two digits dropped below its line, which the stand-in had not shown; fixed, with a test. Mock chain: whole suite 148 passed, 115 skipped; `pnpm walkthrough` 8 passed; unit tests all green. `who-can-open`, `shell` and `chain-parts` on BSC testnet, read only: 24 passed, 18 skipped (mock only).
- Not run: `member` and `private-send` (they send transactions).

### R6 after QA

- Turning it on: the page that is left asks no other host any more and waits for what is under way, at most 5 s (`app/leaving.ts`). A test with the site's service worker allowed holds this. Without the wait it finds requests that end about 0.5 s after the private page was asked for, and without the module also new ones to the second node.
- A node that refuses (HTTP 429, JSON-RPC -32005): one press was some sixty requests, because viem's repeats, two addresses and the page's own repeats multiply. In private mode a read is given to each address once and viem tries it there twice; after a refusal the reads rest for 10 s (`app/calm.ts`, used in `env.ts`; `useLastBlock` does not repeat, `queries.ts`). A press is 4 requests now. Actions and transactions keep their patience, and so does the direct mode.
- "Ask again" says "The node is at block N.", the number on the cover, or "BNB Chain's node gave no block." until a later block came. From 10 s on it says for how long there has been no answer.
- The count is kept apart from the list of the last 2,000 requests. The Off page says what the servers see with it on. "failed" names no gateway. Failed and stopped fit one screen at 1920x1080 and 1440x900.
- Runs on `f8436cd`: `private-network` on BSC testnet through the real mixnet, read only, 20 passed, 1 skipped (mock only); `who-can-open`, `shell` and `chain-parts` there, 24 passed, 18 skipped; whole suite on a fresh mock chain, 148 passed, 118 skipped; script tests 54 passed.
- What is left of the switch: with `?route=nym` typed over an open page, up to two direct requests ended at most 0.46 s after the private page was asked for (node slowed by 0.4 s, four times); none began after it. Closing that needs `route.ts` or the service worker, which are frozen.

### R6, second round after QA

- "failed" said that only this site had been reached, also when Nym's directory had answered. It says now that the page cannot tell. Seen at a proxy: with the directory out of reach no gateway is asked for, so the sentence does not say either that gateways were tried. A test blocks everything but the directory.
- A switch that brings no page: after eight seconds the old page gives that load up, asks what it had held back, and the button is free. It gives the load up first, so that it cannot come through while direct requests are under way again. The press stays remembered: a reload opens the private page.
- "The last block read is N."; failed and stopped show the link to the details once, so stopped fits one screen with a third server listed; `docs/NYM.md` has QA's figures for the typed address.
- One mistake of the round: the step that lists a third server first went into the wrong test, where it proved nothing. The picture showed it.

### R6, third round after QA

- The test of the count past 2,000 failed now and then: it read the expected number once and then waited for the page to equal it, while the page's own reads went on. It reads both in each look now. The count was right.
- A switch that brings no page is given up after twenty seconds instead of eight, for slow connections. The page says "Loading the private page." while it waits and "The private page did not load. Private network is Off." after that, also to a member who was on another page meanwhile. Once the private page begins to arrive the old one is gone and cannot give it up; a test has it arrive after 14 s.
- Failed and stopped fit one screen also with the box about the lost connection on top, stopped with a third server listed too: closer together in that case, main figure 84 px.

## S2a: the look on the frame (Passbook)

- `web/src/skin/`: colours, sizes, two self-hosted fonts (Hepta Slab, Courier Prime for what comes from the chain), the mark, the cover. `web/src/ui/ui.css`: rows, sums, form, steps, answers, "sealed". `web/public/`: favicon, logo, mark.
- Panels of the old pages keep their denser sizes through one rule in `skin.css` ("legacy scale"). It goes when `/app`, home, `/replay`, `/limits` and `/reader` are replaced.
- The name on a cover is as large as its longest word allows (`--letters` in `ui/Page.tsx`), so no name breaks.
- Outside the theme layer, for one screen at 1920x1080: `components/{who-can-open,explorer-card,private-network}.css`, `pages/pay.css`, `features/round/round.css`. `/tx` writes blocks with thousands separators.
- The cover has two states and neither is told by colour alone: issued is filled, "Outsider" and "another network" are dashed and empty.
- New: `e2e/specs/look.spec.ts` with `e2e/pages/look.ts` (contrast, whole names, fonts from this site, a visible focus).
- Chromium on Linux rounds the width of each letter up to a whole pixel. Three layouts that fitted on Windows did not fit in CI; an address of 42 characters needs room for that.
- Seen in CI once, not caused by the look and not fixed here: on `/pay?to=…` a payee that the test typed was "Ben" again (`pay.spec`, "somebody else paid: declined is shown").
- Not done here: `cover.png` and its alt texts, the pages' own classes (S2b).
## R8. Way in, Put money in, Wallet (branch rd8)

- `/app` is the way in only: three rows (one line, one button) without a wallet; with one it leads to `/received` (opened with `?paid=1`), `/pay` (money in the pool) or `/add`. `AppPage.tsx` and the old panels (`features/actions/index.tsx`, the strip in `round/next.tsx`, `RoundPanels`, the `Pay` panel) are gone.
- `/add`: amount and one button; a join that was sent and has no receipt has its own view, survives a reload as a hash only, and the form comes back empty.
- `/wallet`: name, whole address, kind, balances, public dollars, Disconnect; position, activity, payments and CSV behind a click.
- `Disconnect` also clears the waiting records of pay and add (`app/signer.tsx`). The round details page says what is still being read through the mixnet.
- Tests of the old `/app` were moved to the pages that hold the behaviour now; `chain-parts` pays on `/pay`, which asks for the receipt once more than the old panel did (BEFORE is 15, was 14).
- For integration: `cash-out`, `take-out` and `golden/a8` were only adapted to the missing `/app`; where R5 rewrote them, take R5's.
## R5: QA fixes

Merged `redesign` (Round, Private network). A press that cannot be taken back (`features/actions/press.ts`) sends only as a click on its own button, after what stands beside it has stood 600 ms; Enter in a field submits nothing; double clicks and key repeats are ignored; one send per confirmation. Used by cash-out, both ways of leaving and "Finish it". A payment that cannot be read is now said before the press and asks for the second one.

### S2a, QA fixes and merge

- Merged `redesign` (Cash out, Take out, Home, How this works).
- `/tx` closed: the button has the kit's space above it, and so has the line under the ink. `who-can-open.spec.ts` measures both against `--space-6`.
- One screen at 1920x1080 and 1440x900, corner free: the round while sealed, closing and being paid out; Cash out while sealed; Pay after a refusal in the wallet (steps above the form); the network page while it connects, failed and stopped; Home without a node. `/how` is within 2.2 screens on testnet too.
- The specs that need chain 97 do not run in CI. Run against a testnet build they showed five layout faults that the mock chain hid. Run `home`, `how` and `private-network` that way after every change of the look.
- Two small edits of markup: a span about the figure and its comma in `features/actions/cash-out.tsx`, a span about "chain N" and the rosette of Home's cover in `ui/Page.tsx`. No text changed.
- "The payee went back to Ben": `openPay()` typed into the form of `/app`, which has the same test ids and was about to go. It waits for the form of `/pay` now.
- `hardening.spec.ts`, "refresh while a round is being finished": the test took the missing button for the end. It is also missing between "settled" and the answer who is still unpaid. With that answer held for three seconds the old test failed 2 of 2 and the new one passed 2 of 2.
## R8. QA fixes and merge (branch rd8)

- Merged `origin/redesign` (rd5, rd7, rd-fix1). The twelve tests that failed after it drove the cash-out and leave panels of the removed `/app`; they go through `/cash-out` and `/take-out` now, and the unused panels are deleted.
- Product: Disconnect also clears the in-memory waiting record of add and pay; a lost answer empties the amount; a decline keeps it; "Pay someone" and "Leave the pool" on the wallet page are links; no "Connect wallet" for a connected wallet on an outsider's page.
- Proof on the merged tree: `pnpm e2e` on a fresh mock chain 225 passed, 129 skipped; `pnpm walkthrough` 8 passed; contracts 34, core 67, keeper 24, script tests 65, `check:commits` OK; chain 97 read only (private-network, entry, shell, who-can-open) 53 passed, 19 skipped.

## S2b. The look finished (branch rd-skin2)

- Merged `origin/rd8` (the way in, put money in, wallet) into `redesign`. One conflict, `hardening.spec.ts`: both sides' assertions kept.
- CSS only. The way in, put money in (form, waiting, done, declined) and the wallet are one screen at 1920x1080 and 1440x900 with the corner free, and so are Pay after "declined" with a sealed balance, Cash out when it asks once more or has a payout to come, and a round that is closed or whose close failed.
- A button that ignores presses for its first 600 ms (`aria-disabled`) is drawn like a disabled one. The guard is unchanged.
- Shorter on a phone: `/replay`, `/replay/<run>`, round details, network details, reader. `/limits` stays long: it is content.
- New checks in `pay.spec.ts`, `cash-out.spec.ts` and `round.spec.ts` for one screen after "declined" and when asked once more, and for the refused close at 390 px.

### S2b, QA fixes

- The word "decrypting" was set as large as the figure and reached into the camera's corner at 1920x1080 (S2b-1), and over the edge of a phone (S2b-2). It is set smaller now: its block starts where "sealed" stands, is no wider and as high, at every size.
- `e2e/specs/passing.spec.ts` (new): the pages that are filmed, on a slow node and slow keys, each state that passes held and looked at. The page also watches the corner itself all the time (`watchCorner`). It found one more: "Close" on `/tx` stood in the corner until the receipt was read. `FLOAT_BROWSER=firefox` or `webkit` runs it in another browser.
- `scripts/capture.ts`: `openBalance` waits for the opened figure; before the cash-out shot the private dollars are opened off camera.
- Correction: the check for the refused close at 390 px that S2b named was never committed. It is in `round.spec.ts` now, with one's own amount open and sealed. On a phone the message comes right under the button.
- One screen at 1920x1080: a round after a refused press, open or closed; `/round` on the wrong network; a cash-out typed under a line about a round, and its second step. Round details are shorter.
- `/add`, beside a join while a round can close: "..., or press "Finish this round" on its card below." is gone, because the card is not on that page. It ends "You can join it first."

## R10. Integration of the redesign (branch rd10)

- Sentences that said what the page cannot know: a cash-out warning says what anyone can see and what this page sees it match, not what others know; "sealed to others" is not said of a guest wallet, whose key is published; an unfinished cash-out "may not be finished" until the last step is seen; 300 "adds up amounts we chose". `docs/STATES.md` regenerated.
- One transaction for one confirmation: `usePress` is on every button that sends (Pay, Put money in, the faucet, Close, Finish, Rescue, Take it back, and the cash-out and leave buttons that had it). Enter in a field sends nothing. When the sending of a payment got no answer, the amount is emptied, and a second payment to the same address asks once more and says that it may pay twice; the tab keeps the address for that, not the amount.
- A signed-in wallet keeps its menu and a link back on `/outside` and `/tx`; what somebody without a wallet sees there is unchanged. "You paid" links to Add.
- Layout: a result with payouts to come and a browser wallet (56 px over before), the refused "Finish this round" on a phone, a transaction that is no payment, the double-payment warning: each on one screen and off the corner, each with a test. Text on filmed pages is 24 px or more. The colour names from before the redesign are gone.
- Film tools: every frame of a finished shot is checked for anything in the camera's corner; while recording the page names what stands there, icons and links too. A failure off camera marks the shot it cost. The pointer rests on empty ground. The browser may hand over a picture after a later one, and the old one then stood on the film until the page changed (1.5 s in a rehearsal): `capture` now puts the pictures in the order of their own times.
- New specs: `film-frames` (the nine pages, and every hash, block and handle on them against the chain), `lengths` (every page for a visitor, a guest and a member; phone width; keyboard), `send-once`, `tools` (the tests' own helpers). The two-minute wait in `round.spec` moves the clocks instead.
- `/network` waits 25 s before it says that a press did nothing.
- From the press on "Close the round" to the result the page keeps one story. Between two steps it had gone back to "You are taking out" for a moment, with the step in a column of letters; frame by frame through the rehearsals this was seen, and a test now looks at every frame.
- Just after a round was finished, `/round` could open on that round again instead of the next one that waits, because the list of older rounds was read later than the round. The run now ends after both are read. CI found it.
- Browser tests in CI: two halves side by side (`e2e/run.mjs`), each with its own mock chain and site. One run alone had reached the 25-minute stop of the job. No test was taken out.
- Known: the private network cannot be rehearsed on the mock chain (shot 8 shows that it is not offered there); it was looked at on the testnet, reading only. The film itself needs the testnet cast and waits for its day.

### R10, fixes after the code review of c6bb7b1

- Take out: an empty field is no amount. Everything is asked for by its own button ("All of it"), each time, and the button that sends names what goes ("Take out 30.00 in a round", "Take out all 100.00 in a round"). Before, a declined or refused part came back as an empty field, which meant everything, with the button ready. A step that was not sent gives the typed amount back; one that was sent, or may have been, leaves the field empty. "Leave now, in public" follows the same choice.
- What is handed to the wallet or the node is written down before the answer (`float.asked.<chain>.<wallet>:<action>`, and the payee of a payment as before), no amount: after a reload in between the form says that it may have gone through.
- A transaction replaced in the wallet: sped up, the page goes on with the new hash; anything else in its place, the page says so and waits for nothing. After a reload in the middle the page has only the first hash and cannot tell; the sentence of an unfinished cash-out says that now.
- Disconnect also forgets the opened figures and what the last steps did. The wait for a payment or a join goes too, on purpose: it belongs to the wallet that left.
- An own amount in a round is kept with the sealed amounts it was opened from, and dropped when two reads in a row show others there.
- Smaller: a browser wallet on another network is not asked to switch while another wallet is in use; a guest's late join does not fill its form again; a press on Pay is tied to what was typed, not to the interest.
- `e2e/specs/after-failure.spec.ts`: one test for each, all failed on c6bb7b1 (two of them after the test itself was corrected).

### R10, fixes after the full QA of c6bb7b1

- Pay keeps everybody whose payment got no answer, not the last one, and for every tab of the browser: a list of addresses in localStorage (`float.lost.<chain>.<wallet>`), no amount, as the list of payments beside it. An address leaves it when a payment to it gets its hash.
- `/replay`: 2.15 screens at 1920 x 1080 (2.25 before): less space between its parts, no word changed. Measured by a test on the testnet build; `lengths.spec` now measures at 1920 too, and no longer exempts it.
- The line of a round says "closed" once the run of this page has read that, and not "open" beside "The round is closed now".
- Film, shot 4: the camera starts once "Close the round" can be pressed.
- The wallet buttons are one column; a guest's `/round` in private mode is one screen; `docs/NYM.md` says twenty-five seconds, as the code.

### R10, fixes after the re-check of a9ed912

- What chooses an amount and what sends it have separate places. `/take-out`: "All of it" stands at the end of the field's label line, the send button below the field has one size for all its words. `/cash-out`: "Use 30.00" stands beside the field (above it on a phone), not before "Cash out". The confirmation of an exit in public does not come where "Leave now, in public" stood, and on a phone "Pay" stays where it is when another guest is chosen. On top of that `press.ts` takes no click while the pointer rests where it last pressed another control. Measured and clicked at 1920, 1440 and 390 in `e2e/specs/places.spec.ts`.
- What was sent counts as unanswered until its receipt is read, not until it has a hash: payments in `float.lost`, the other forms in `float.asked`. Reload, another tab or "Back to the form" change nothing about that; the form then says what may have gone through and asks twice. A receipt that comes late takes the mark away.
- `/add` has "Back to the form" while it waits. The waiting headlines say what the page saw, and name the other hash and the balance.
- An exit in public cannot be confirmed before its figure and its warnings are read, also from a held round, and it sends no more than the figure that was named.
- The first step of a cash-out that is not found under its hash is not forgotten; its owner can put it aside.

### R11, polish before the release

- "May have gone through" is said only of a send whose answer or receipt this page has not read. A refusal in the wallet, a revert, and a first step that "Finish it" finds refused are said as such, and the form does not warn after them. Steps of the same run that are in a block are called that.
- The mark of an unanswered send (`float.asked`) holds for every tab of the browser. A receipt counts once, and says nothing about another send.
- `/cash-out`: "Use 30.00" stands at the end of the label's line below 1440 px, and right of the field from there on. `places.spec.ts` looks at what chooses and what sends in 65 windows from 320 to 2560.
- The exit from a held round sends the amount its page names, or nothing.
- A first step that was changed in the wallet can be finished with the hash it has there.
- Film: shot 1 types at about 8 s and pays at about 12 s, shot 8 is 20 s with one "Ask again" at about 13 s.

### R12, faults seen on the pictures of the release candidate

- "Worth now" stands only while all of what arrived is still in the pool, counted in shares. After that the wallet page and `/received` say "Not all of it is in the pool any more." and no amount.
- Film, shot 8: Ben has cashed out by then, so `/received` has no figure of his. The capture takes the sentence above as the sign that the amounts were opened; without that it waited five minutes and failed.
- `/received`: who, "Worth now:" and the figure stand under each other at every width.
- A settled round: "Venus saw" with "went in", "came out" or "nothing went in or out".
- `/add`: the button is filled and stands beside the field, as on Pay. It is outlined only while the page says that a join would only wait, or an older round is to be finished before it; then the other thing is the main one.
- "Finish it" with another hash: it is taken only if this wallet sent it under the number (nonce) of the first step that waits. Otherwise the page says so and goes on waiting for its own.
- The page of a transaction has "Close" only when it was opened from another page of the site.
- Smaller: the wallet page has the wide cover, the narrow cover's line has room above "Float", `/outside` is one screen at 1440 x 900, no double lines on a phone's `/how`.

### R12, a transaction that another one replaced

- A speed-up or a cancel in the wallet was looked for by viem in each new block, and blocks that came while it still waited for an answer were passed over. The page then said "Waiting for a block" until it gave up after three minutes, and never that the payment was cancelled or had gone through under another hash.
- `features/actions/replaced.ts` asks for the wallet's count of transactions instead, and finds the block in which it went past the number of this one. It says nothing without the other transaction in hand.
- Tests: `scripts/test/replaced.test.ts` on a made-up chain; in `after-failure.spec.ts` the same two tests again with blocks that are slow, which failed every time before.
