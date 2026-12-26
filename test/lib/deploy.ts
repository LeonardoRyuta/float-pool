// Deploys the mocks and the three Float contracts. Shared by the unit tests and `pnpm local`.
import { readFileSync } from "node:fs";
import { getAddress, type Abi, type Hex, type PublicClient, type WalletClient } from "viem";

export const PARAMS = { minMembers: 3, rescueDelay: 3600, bufferPpm: 20 } as const;

type Artifact = { abi: Abi; bytecode: Hex };
const json = (url: URL) => JSON.parse(readFileSync(url, "utf8")) as Artifact;
/** Float contracts: the output of `pnpm compile`, the bytes that go to the public chain. */
export const floatArtifact = (name: "FloatWrapper" | "FloatPool") =>
  json(new URL(`../../contracts/out/${name}.json`, import.meta.url));

export type Mocks = Record<"MockDollar" | "MockVToken", Artifact>;

/** `market`: an existing mock market to share, as every pool on the public chain shares Venus's. */
export async function deployFloat(
  pc: PublicClient, wc: WalletClient, mocks: Mocks, params: { minMembers: number; rescueDelay: number; bufferPpm: number } = PARAMS,
  market?: { underlying: Hex; vToken: Hex },
) {
  const txs: Hex[] = [];
  const account = wc.account!;
  const chain = wc.chain;
  const receipt = async (hash: Hex) => {
    const r = await pc.waitForTransactionReceipt({ hash, pollingInterval: 50 });
    if (r.status !== "success") throw new Error(`deployment transaction ${hash} reverted`);
    txs.push(hash);
    return r;
  };
  let deployBlock = 0;
  const deploy = async (artifact: Artifact, args: readonly unknown[] = []) => {
    const hash = await wc.deployContract({ abi: artifact.abi, bytecode: artifact.bytecode, args, account, chain });
    const r = await receipt(hash);
    deployBlock ||= Number(r.blockNumber);
    return getAddress(r.contractAddress!);
  };

  const underlying = market?.underlying ?? (await deploy(mocks.MockDollar));
  const vToken = market?.vToken ?? (await deploy(mocks.MockVToken, [underlying]));
  const wrapper = floatArtifact("FloatWrapper");
  const dollars = await deploy(wrapper, [underlying, "Float Private Dollar", "cU"]);
  const shares = await deploy(wrapper, [vToken, "Float Pool Share", "cvU"]);
  const pool = await deploy(floatArtifact("FloatPool"), [
    dollars, shares, params.minMembers, params.rescueDelay, params.bufferPpm,
  ]);
  for (const token of [dollars, shares])
    await receipt(
      await wc.writeContract({ address: token, abi: wrapper.abi, functionName: "setPool", args: [pool], account, chain }),
    );
  return { underlying, vToken, dollars, shares, pool, deployBlock, deployTxs: txs };
}
