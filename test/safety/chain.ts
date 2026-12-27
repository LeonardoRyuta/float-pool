// A throwaway local mock chain for the live tests of packages/core: `node hh.mjs run safety/chain.ts` with
// FLOAT_TEST_PORT set. Unlike `pnpm local` it writes no file and uses its own port. Prints one line, the deployment as
// JSON, and stays up until it is killed.
import hre from "hardhat";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { hardhat } from "viem/chains";
import { setAhead } from "../lib/clock.ts";
import { deployFloat, PARAMS, type Mocks } from "../lib/deploy.ts";

const port = Number(process.env.FLOAT_TEST_PORT);
if (!port) throw new Error("set FLOAT_TEST_PORT");
const mocks: Mocks = {
  MockDollar: (await hre.artifacts.readArtifact("MockDollar")) as unknown as Mocks["MockDollar"],
  MockVToken: (await hre.artifacts.readArtifact("MockVToken")) as unknown as Mocks["MockVToken"],
};
const server = await hre.network.createServer("node", "127.0.0.1", port);
await server.listen();
const transport = http(`http://127.0.0.1:${port}`);
const pc = createPublicClient({ chain: hardhat, transport, pollingInterval: 50 });
const accounts = (await createWalletClient({ chain: hardhat, transport }).getAddresses()).slice(0, 6);
const d = await deployFloat(pc, createWalletClient({ account: accounts[0]!, chain: hardhat, transport }), mocks);
for (const account of accounts) {
  const wc = createWalletClient({ account, chain: hardhat, transport });
  const hash = await wc.writeContract({ address: d.underlying, abi: parseAbi(["function faucet(uint256)"]), functionName: "faucet", args: [1000n * 10n ** 18n] });
  await pc.waitForTransactionReceipt({ hash });
}
// A block every second even when nobody sends anything. Decryption permits start at the wall clock and the mock ACL
// compares them with the latest block, so on an idle chain every user decryption would be refused. And the clock is set
// ahead first: a chain that started slowly would stay behind.
await setAhead(pc);
await pc.request({ method: "evm_setIntervalMining", params: [1000] } as never);
const deployment = {
  generation: 1, purpose: "main", label: "Test chain", pool: d.pool, dollars: d.dollars, shares: d.shares, underlying: d.underlying,
  vToken: d.vToken, deployBlock: d.deployBlock, deployedAt: new Date().toISOString(), ...PARAMS, verified: false,
};
console.log(`READY ${JSON.stringify({ deployment, accounts })}`);
await server.afterClosed();
