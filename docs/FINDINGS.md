# What we found in the Zama BNB stack

Three things that cost time while building on BSC testnet (chain 97), each with a command that shows it. Run 1 and 2 in this repository after `pnpm install --frozen-lockfile`, and 3 in an empty directory (bash, npm, Node 22).

## 1. A clock a few seconds fast stops user decryption, under a misleading name

`@zama-fhe/sdk` 3.10.0 stamps a permit with the computer's own clock. The relayer refuses a stamp later than its own time, and the SDK throws that as `NoCiphertextError`, although the ciphertext exists and the wallet may read it. The real reason, `requestValidity`, is only in the message. Reproduced on 2026-12-27 with a published guest wallet; it sends no transaction:

```bash
for s in 0 10 30; do pnpm exec tsx scripts/spike/clock-skew.ts $s; done
```

```text
clock 0 s fast: opened
clock 10 s fast: NoCiphertextError: User decryption: Relayer API error [validation_failed]: Validation failed for 1 field in the request: requestValidity
clock 30 s fast: NoCiphertextError: User decryption: Relayer API error [validation_failed]: Validation failed for 1 field in the request: requestValidity
```

(Each failure also prints its cause, a `RelayerResponseApiError` with the same text.) What we do: ask again with the same permit for about ten seconds, then tell the member that their clock is fast (`whenClockAccepted` in [`zama.ts`](../packages/core/src/zama.ts)). What would help: a stamp a minute in the past, or an error of its own.

## 2. The same operation on the same operands in the same block gives the same handle, and with it the same readers

A handle is worked out from the operation, its operands, the chain, the previous block's hash and the time (`FHEVMExecutor.sol` in Zama's host contracts, read in version 0.14.1), not drawn at random. So the same operation on the same operands in one block gives one handle, with one list of readers. That is how Zama's contracts are meant to work; the mistake was ours. Our pool first wrote `add(pending, amount)` for the member and `add(total, amount)` for the round. While both started from zero these were one and the same handle, so allowing the member to read their pending amount allowed them to read the round's total. For a first or only member that is their own amount, so nothing leaked, but "the total is readable by the pool only" was false. Swapping the operands of the total fixed it ([`FloatPool.sol`](../contracts/src/FloatPool.sol), `onConfidentialTransferReceived`). What stays: a member alone on a side can compute the same sum again in the same block, so they can still publish that side's total, which is their own amount.

To see it, swap the operands back and run the tests; "round totals are allowed to the pool only" fails with `join total is allowed to 0x7099...` (done on 2026-12-27 on Zama's local mock stack):

```bash
sed -i -E 's/_(join|exit)Total\[id\] = _add\(amount, _(join|exit)Total\[id\]\)/_\1Total[id] = _add(_\1Total[id], amount)/' contracts/src/FloatPool.sol
pnpm test
git checkout contracts packages/core/src/abi
```

## 3. OpenZeppelin's batcher 0.6.0-rc.0 does not compile against `@fhevm/solidity` 0.14.9

`BatcherConfidential.sol` in `@openzeppelin/confidential-contracts` 0.6.0-rc.0 stops with `Member "toExternal" not unique after argument-dependent lookup in euint64` (line 201) when built with `@fhevm/solidity` 0.14.9 and solc 0.8.28. The package declares 0.11.1 as its peer dependency, so this is a pair its authors do not promise; `--legacy-peer-deps` below overrides that. We needed 0.14.9 because it lists chain 97. We use 0.5.3, which has no such problem, and wrote the pool ourselves.

```bash
npm init -y
npm i --legacy-peer-deps solc@0.8.28 @openzeppelin/confidential-contracts@0.6.0-rc.0 \
  @fhevm/solidity@0.14.9 @openzeppelin/contracts@5.6.1 encrypted-types@0.0.4
npx solcjs node_modules/@openzeppelin/confidential-contracts/finance/BatcherConfidential.sol \
  --bin -o out --base-path . --include-path node_modules
```

## Setup notes, not faults

- `npm i @fhevm/solidity` installs 0.13.4 (`latest`), whose `ZamaConfig.sol` does not list chain 97. Version 0.14.9 (`next`) does; we pin it.
- The `bscTestnet` preset of `@zama-fhe/sdk` 3.10.0 has no `vaultRouterAddress`; the `sepolia` preset has one.
