# AI usage

AI agents wrote the code, tests, documentation and text in this repository under the direction of a human, who chose the idea and approves what is published.

## Code written during the event before this repository

Spike and simulation code written by this team's agents since 2026-12-25 (inside the event window), outside this repository, is imported as packages need it. Each import is listed here.

## Log (append only)

- WP-00 (workspace): AI-generated root configuration, commit checks and hook, CI and Pages workflows, the self-test web page, README stub and notices file. Installed with pnpm from the public npm registry: viem 2.58.15, @zama-fhe/sdk 3.10.0, vite, typescript, tsx, coi-serviceworker, @types/node. The self-test's Zama client setup follows the team's own spike scripts.
- WP-01 (wallets): AI-generated scripts/wallets.ts, scripts/balance.ts, scripts/fund.ts and evidence/wallets.json (testnet addresses only; keys are kept outside the repository).
- WP-02 (contracts, simulation): AI-generated contracts/ (FloatPool, FloatWrapper, interfaces, YesKMS simulation stub, solc-js build) and sim/, starting from this team's own spike (FloatNet.sol, compile.mjs, sim.mjs, written 2026-12-25). Generated ABIs in packages/core/src/abi. Installed from the public npm registry: @fhevm/solidity 0.14.9, @openzeppelin/confidential-contracts 0.5.3, @openzeppelin/contracts and contracts-upgradeable 5.6.1, encrypted-types 0.0.4, solc 0.8.28.
- WP-03 (core library): AI-generated packages/core (reads, breadcrumb lookup, explorer card, cast maths, actions, evidence recorder and verifier, Zama clients for node, web and local mock), its tests and fixtures (one settlement recorded from eth_simulateV1, one real chain 97 block), and the change of the WP-01 scripts to @float/core/node loadKey. No new third-party package beyond those already listed (viem, @zama-fhe/sdk, tsx, typescript).
- WP-04 (mock stack, unit tests): AI-generated test/ (24 unit tests, mock U and vU contracts, the `pnpm local` script) and the CI test job. Installed from the public npm registry as development dependencies, at the versions Zama's Hardhat template resolves: @fhevm/hardhat-plugin-v3 0.14.1, @fhevm/host-contracts-cleartext 0.14.1, @fhevm/sdk 0.14.9, hardhat 3.25.0, @nomicfoundation/hardhat-viem 3.1.1, @nomicfoundation/hardhat-node-test-runner 3.1.3; also solc 0.8.28 and @openzeppelin/contracts 5.6.1.
- Review fixes (contracts): AI-generated changes to FloatWrapper and FloatPool, eight simulation cases and contracts/LIMITS.md, answering an AI code review of the contracts. Nothing new installed.
- WP-20 (web shell): AI-generated web/ (React app, design system, home, /app shell, explorer card, outsider panel, capture and phone layouts) and e2e/ harness. Installed from the public npm registry: react, react-dom 19.3.1, react-router-dom 7.18.8, wagmi 3.7.12, @tanstack/react-query 5.108.10, @playwright/test 1.66.1, @types/react, @types/react-dom. Downloaded the Archivo font (OFL) from Google Fonts.
- WP-06 (safety): AI-generated test/safety/ (seven stated safety tests, a sealed-totals test, a close() cost test, a throwaway test chain), two simulation cases, docs/SAFETY.md, and in packages/core the reveal warnings, inference rules, sealed-totals check, public exit and round times with their tests; a two-line change to FloatPool.sol that keeps the first member of a side from being a reader of the encrypted total. Nothing new installed.
- Contract review 2 fixes: AI-generated wording changes (NatSpec, contracts/LIMITS.md, docs/SAFETY.md), a simulation-only contract (contracts/src/testing/LoneMember.sol, never deployed) and one simulation case. No logic or ABI change. Nothing new installed.
- WP-22 (replay): AI-generated /replay page (web/src/features/replay/), the prebuild check on evidence/runs, e2e/specs/replay.spec.ts and one invented fixture run in e2e/fixtures/replay/ (not a real run; labelled as a fixture wherever it is shown). Nothing new installed.
- WP-23 (keeper): AI-generated keeper/ (one-pass keeper, house members, guest top-ups, hosted stop and start, their tests and the local acceptance script), scripts/guests.ts, scripts/demo-stage.ts, scripts/demo-actors.ts and .github/workflows/keeper.yml (switched off). Nothing new installed.
- WP-21 (web actions, `web/src/features/`, `e2e/specs/actions.spec.ts`): written by Claude and tested on the local mock chain.
- QA round 1 web fixes (`web/`, `e2e/`, two reads in `packages/core`): AI-generated, tested on the local mock chain. Nothing new installed.
