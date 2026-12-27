// tsx scripts/spike/clock-skew.ts [seconds]: opens the balance of a published guest wallet on BSC testnet with this
// computer's clock set ahead by that much, through @zama-fhe/sdk alone (docs/FINDINGS.md, item 1). Sends no transaction.
import { readFileSync } from "node:fs";
import { abis, getDeployment } from "@float/core";
import { rpcUrls } from "@float/core/node";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";

const ahead = Number(process.argv[2] ?? 30);
const guests = JSON.parse(readFileSync(new URL("../../web/public/guest-wallets.json", import.meta.url), "utf8")) as { privateKey: `0x${string}` }[];
const account = privateKeyToAccount(guests[0]!.privateKey);
const publicClient = createPublicClient({ chain: bscTestnet, transport: http(rpcUrls(97)[0]) });
const walletClient = createWalletClient({ account, chain: bscTestnet, transport: http(rpcUrls(97)[0]) });
const { shares } = getDeployment("main", 97)!;
const encryptedValue = await publicClient.readContract({ address: shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [account.address] });

const now = Date.now.bind(Date);
Date.now = () => now() + ahead * 1000;
const sdk = new ZamaSDK(createConfig({ chains: [{ ...zamaBscTestnet, network: rpcUrls(97)[0]! }], publicClient, walletClient, relayers: { [bscTestnet.id]: node() } }));
try {
  await sdk.decryption.decryptValues([{ encryptedValue, contractAddress: shares }]);
  console.log(`clock ${ahead} s fast: opened`);
} catch (error) {
  const lines = (e: unknown) => String((e as Error)?.message).split("\n")[0];
  console.log(`clock ${ahead} s fast: ${(error as Error).name}: ${lines(error)}`);
  for (let e = (error as Error).cause; e; e = (e as Error).cause) console.log(`  caused by ${(e as Error).name}: ${lines(e)}`);
}
process.exit(0);
