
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
