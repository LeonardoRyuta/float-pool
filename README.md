# Float

Pool dollars into Venus, earn its interest and pay each other, with each member's amount encrypted on chain using the Zama Protocol. BSC testnet only; test dollars, not real money.

Status: work in progress. The repository currently holds the workspace skeleton and a browser self-test page; the contracts and the app are being built.

## Run

Needs Node 22.12 or newer and pnpm 10.

```bash
./init.sh            # install, build, then serve the app (in a terminal)
pnpm preview         # http://localhost:4173/#/selftest
pnpm check:commits   # commit hygiene and key scan
```

## Credits and disclosure

- [AI_USAGE.md](AI_USAGE.md): how AI was used.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): third-party licenses.
- License: MIT, see [LICENSE](LICENSE).
