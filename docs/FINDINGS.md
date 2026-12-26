# What we found in the Zama BNB stack

Three things that cost time while building on BSC testnet (chain 97). Each was reproduced on 2026-12-26 with the commands shown (bash, npm, Node 22), in an empty directory.

## 1. A plain install of `@fhevm/solidity` has no BSC testnet

`npm i @fhevm/solidity` installs 0.13.4, the version tagged `latest`. Its `ZamaConfig.sol` does not list chain 97. Version 0.14.9, tagged `next`, does. We pin 0.14.9.

```bash
npm view @fhevm/solidity dist-tags
for v in 0.13.4 0.14.9; do
  npm pack --silent @fhevm/solidity@$v
  tar xzf fhevm-solidity-$v.tgz package/config/ZamaConfig.sol
  echo "$v: $(grep -c 'chainid == 97)' package/config/ZamaConfig.sol) checks for chain 97"
done
```

## 2. OpenZeppelin's batcher does not compile against that version

`BatcherConfidential.sol` in `@openzeppelin/confidential-contracts` 0.6.0-rc.0 stops with `Member "toExternal" not unique after argument-dependent lookup in euint64` (line 201) when built with `@fhevm/solidity` 0.14.9 and solc 0.8.28. We use 0.5.3, which has no such problem, and wrote the pool ourselves.

```bash
npm init -y
npm i --legacy-peer-deps solc@0.8.28 @openzeppelin/confidential-contracts@0.6.0-rc.0 \
  @fhevm/solidity@0.14.9 @openzeppelin/contracts@5.6.1 encrypted-types@0.0.4
npx solcjs node_modules/@openzeppelin/confidential-contracts/finance/BatcherConfidential.sol \
  --bin -o out --base-path . --include-path node_modules
```

## 3. The SDK's BSC testnet preset has no vault router

In `@zama-fhe/sdk` 3.10.0 the `sepolia` preset has a `vaultRouterAddress` and the `bscTestnet` preset does not, so code written for Zama's confidential vault on Sepolia has no router to call on BSC testnet.

```bash
npm i @zama-fhe/sdk@3.10.0 viem
node --input-type=module -e '
import { sepolia, bscTestnet } from "@zama-fhe/sdk/chains";
for (const c of [sepolia, bscTestnet]) console.log(c.id, c.vaultRouterAddress);'
```
