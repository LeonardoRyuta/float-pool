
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
