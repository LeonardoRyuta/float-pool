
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
