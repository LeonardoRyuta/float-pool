// One Hardhat connection with Zama's cleartext stack, one Float deployment, and a snapshot to restore before each test.
// Encrypted inputs, the ACL checks, user decryption and the signed public decryption are the mock stack's own; `clear`
// reads its cleartext database and ignores the ACL, so it is only used to check amounts.
import assert from "node:assert/strict";
import hre, { network } from "hardhat";
import {
  BaseError, ContractFunctionRevertedError, encodeAbiParameters, getAddress, maxUint256, parseAbi, parseEventLogs,
  type Abi, type Address, type Hex,
} from "viem";
import { poolAbi, testDollarAbi, vTokenAbi, wrapperAbi } from "../../packages/core/src/abi/index.ts";
import { deployFloat, floatArtifact, PARAMS, type Mocks } from "./deploy.ts";

export { PARAMS, poolAbi, wrapperAbi };
export const DOLLAR = 1_000_000n; // one dollar in dollar units; one share in share units
export const RATE_SCALE = 1_000_000_000n;
export const DOLLAR_RAW = 10n ** 12n; // raw U per dollar unit
export const SHARE_RAW = 100n; // raw vU per share unit
export const convert = (x: bigint, rate: bigint) => (x * rate) / RATE_SCALE;

export const mockVTokenAbi = [
  ...vTokenAbi,
  ...parseAbi([
    "function setExchangeRate(uint256)",
    "function setFailCode(uint256)",
    "function setFeePpm(uint256)",
  ]),
] as const;

export const connection = await network.create();
export const { viem, fhevm, provider } = connection;
export const pc = await viem.getPublicClient();
export const wallets = await viem.getWalletClients();
export const [deployer, ana, ben, cy, dee, eli, stranger] = wallets.map((w) => getAddress(w.account.address)) as [
  Address, Address, Address, Address, Address, Address, Address,
];
export const EVERYONE = [ana, ben, cy, dee, eli];

const mocks: Mocks = {
  MockDollar: (await hre.artifacts.readArtifact("MockDollar")) as unknown as Mocks["MockDollar"],
  MockVToken: (await hre.artifacts.readArtifact("MockVToken")) as unknown as Mocks["MockVToken"],
};
const deployed = await deployFloat(pc, wallets[0]!, mocks);
export const underlying = getAddress(deployed.underlying);
export const vToken = getAddress(deployed.vToken);
export const dollars = getAddress(deployed.dollars);
export const shares = getAddress(deployed.shares);
export const pool = getAddress(deployed.pool);

let snapshot = await provider.request({ method: "evm_snapshot" });
/** Back to the freshly deployed contracts. */
export async function reset() {
  assert.ok(await provider.request({ method: "evm_revert", params: [snapshot] }));
  snapshot = await provider.request({ method: "evm_snapshot" });
}

// ---------------------------------------------------------------- transactions

const abiOf = (to: Address): Abi =>
  (to === pool ? poolAbi : to === underlying ? testDollarAbi : to === vToken ? mockVTokenAbi : wrapperAbi) as Abi;
const client = (from: Address) => wallets.find((w) => getAddress(w.account.address) === from)!;

export async function tx(from: Address, to: Address, functionName: string, args: readonly unknown[] = []) {
  const hash = await client(from).writeContract({ address: to, abi: abiOf(to), functionName, args });
  const receipt = await pc.waitForTransactionReceipt({ hash, pollingInterval: 20 });
  assert.equal(receipt.status, "success", functionName);
  return receipt;
}
export const read = async <T = any>(to: Address, functionName: string, args: readonly unknown[] = []) =>
  (await pc.readContract({ address: to, abi: abiOf(to), functionName, args })) as T;

const EXTRA_ERRORS = parseAbi([
  "error KMSInvalidSigner(address signer)",
  "error EmptyDecryptionProof()",
  "error KMSSignatureThresholdNotReached(uint256 count)",
  "error DeserializingDecryptionProofFail()",
]);
/** The call must revert with exactly this custom error. */
export async function reverts(
  from: Address, to: Address, functionName: string, args: readonly unknown[], error: string, errorArgs?: readonly unknown[],
) {
  const abi = [...abiOf(to), ...EXTRA_ERRORS, ...floatArtifact("FloatWrapper").abi.filter((x) => x.type === "error")];
  await assert.rejects(
    pc.simulateContract({ account: from, address: to, abi: abi as Abi, functionName, args }),
    (e: unknown) => {
      const reverted = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
      const data = (reverted as ContractFunctionRevertedError | null)?.data;
      assert.ok(data, `${functionName}: expected ${error}, got ${String(e).slice(0, 600)}`);
      assert.equal(data.errorName, error);
      if (errorArgs) assert.deepEqual(data.args, errorArgs);
      return true;
    },
  );
}

export async function wrapDollars(member: Address, amount = 1000n) {
  const raw = amount * DOLLAR * DOLLAR_RAW;
  await tx(member, underlying, "faucet", [raw]);
  await tx(member, underlying, "approve", [dollars, maxUint256]);
  await tx(member, dollars, "wrap", [member, raw]);
}
export async function fund(...members: Address[]) {
  for (const m of members) await wrapDollars(m);
}

export const encrypt = async (token: Address, user: Address, value: bigint) => {
  const r = await fhevm.helpers.encryptUint64({ value, contractAddress: token, userAddress: user });
  return [r.externalEuint64, r.inputProof] as const;
};
export async function join(member: Address, dollarUnits: bigint) {
  return tx(member, dollars, "confidentialTransferAndCall", [pool, ...(await encrypt(dollars, member, dollarUnits)), "0x"]);
}
export async function leave(member: Address, shareUnits: bigint) {
  return tx(member, shares, "confidentialTransferAndCall", [pool, ...(await encrypt(shares, member, shareUnits)), "0x"]);
}
/** Leaves with everything by passing the balance handle itself: no encryption, no proof. */
export async function leaveAll(member: Address) {
  const handle = await read<Hex>(shares, "confidentialBalanceOf", [member]);
  return tx(member, shares, "confidentialTransferAndCall", [pool, handle, "0x"]);
}
export async function pay(from: Address, to: Address, shareUnits: bigint) {
  return tx(from, shares, "confidentialTransfer", [to, ...(await encrypt(shares, from, shareUnits))]);
}

// ---------------------------------------------------------------- reads

/**
 * User decryption with a permit that is valid on both clocks that check it: the SDK compares its start with the wall
 * clock, the mock ACL with the latest block. The plugin's default start is the wall clock less three seconds, which the
 * ACL refuses (`CleartextErrorStartTimestampInFuture`) whenever the latest block is older than that, for example when a
 * busy machine takes a few seconds between the last transaction and the decryption.
 */
export async function userDecrypt(euint64: Hex, contractAddress: Address, userAddress: Address): Promise<bigint> {
  const block = Number((await pc.getBlock()).timestamp);
  const startTimestamp = Math.min(block, Math.floor(Date.now() / 1000)) - 3;
  return fhevm.helpers.decryptUint64({ euint64, contractAddress, userAddress, options: { validity: { startTimestamp, durationDays: 365 } } });
}
/** The access control list refuses this reader (and nothing else went wrong). */
export const refusesReader = (euint64: Hex, contractAddress: Address, userAddress: Address) =>
  assert.rejects(userDecrypt(euint64, contractAddress, userAddress), /is not authorized to decrypt/);

export const clear = async (handle: Hex) => (BigInt(handle) === 0n ? 0n : fhevm.cleartextDb.readUint64({ euint64: handle }));
export async function balance(member: Address) {
  return {
    dollars: await clear(await read(dollars, "confidentialBalanceOf", [member])),
    shares: await clear(await read(shares, "confidentialBalanceOf", [member])),
  };
}
export async function pending(id: bigint, member: Address) {
  const [j, e] = await read<[Hex, Hex]>(pool, "pendingOf", [id, member]);
  return { join: await clear(j), exit: await clear(e) };
}
export const round = (id: bigint) => read(pool, "rounds", [id]);
export const events = (logs: any[], eventName: string) =>
  parseEventLogs({ abi: [...poolAbi, ...wrapperAbi] as Abi, eventName, logs }) as unknown as { args: any; address: Address }[];

// ---------------------------------------------------------------- rounds

/** What Zama's key network does off chain: decrypts the two net handles and signs them. */
export async function decryptNet(id: bigint) {
  const r = await round(id);
  const out = await fhevm.client.decryptPublicValuesWithSignatures({ encryptedValues: [r.netSupplyHandle, r.netRedeemHandle] });
  const [supply, redeem] = out.clearValues.map((v: any) => BigInt(v.value ?? v)) as [bigint, bigint];
  const { abiEncodedCleartexts, decryptionProof } = out.checkSignaturesArgs;
  assert.equal(abiEncodedCleartexts, encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }], [supply, redeem]));
  return { id, supply, redeem, proof: decryptionProof as Hex, sharesPerDollar: r.sharesPerDollar as bigint, dollarsPerShare: r.dollarsPerShare as bigint };
}
export async function close() {
  const id = await read<bigint>(pool, "currentRound");
  await tx(stranger, pool, "close");
  return decryptNet(id);
}
export type Net = Awaited<ReturnType<typeof close>>;
export const settleArgs = (net: Net) => [net.id, net.supply, net.redeem, net.proof] as const;
export const settle = (net: Net) => tx(stranger, pool, "settle", settleArgs(net));
export const claim = (id: bigint, member: Address) => tx(stranger, pool, "claim", [id, member]);
export const rescue = (id: bigint, member: Address) => tx(stranger, pool, "rescue", [id, member]);
export async function fullRound(members: Address[]) {
  const net = await close();
  await settle(net);
  for (const m of members) await claim(net.id, m);
  return net;
}
/** Round 1 of most tests: Ana 120, Cy 90, Dee 200, Eli 140. */
export async function fourJoins() {
  await fund(ana, cy, dee, eli);
  await join(ana, 120n * DOLLAR);
  await join(cy, 90n * DOLLAR);
  await join(dee, 200n * DOLLAR);
  await join(eli, 140n * DOLLAR);
}

export async function increaseTime(seconds: number) {
  await provider.request({ method: "evm_increaseTime", params: [seconds] });
  await provider.request({ method: "evm_mine" });
}

/**
 * Both wrappers hold at least what they owe, and the pool holds at least what it owes its members: every unpaid pending
 * amount at the pinned rate if its round is settled, or as an exact return if it is not.
 */
export async function assertSolvent(when: string) {
  const heldU = await read<bigint>(underlying, "balanceOf", [dollars]);
  const heldV = await read<bigint>(vToken, "balanceOf", [shares]);
  assert.ok(heldU >= (await clear(await read(dollars, "confidentialTotalSupply"))) * DOLLAR_RAW, `${when}: dollar wrapper is short`);
  assert.ok(heldV >= (await clear(await read(shares, "confidentialTotalSupply"))) * SHARE_RAW, `${when}: share wrapper is short`);
  const owed = { dollars: 0n, shares: 0n };
  const current = await read<bigint>(pool, "currentRound");
  for (let id = 1n; id <= current; id++) {
    const r = await round(id);
    for (const m of EVERYONE) {
      const p = await pending(id, m);
      const settled = r.state === 2;
      owed.dollars += settled ? convert(p.exit, r.dollarsPerShare) : p.join;
      owed.shares += settled ? convert(p.join, r.sharesPerDollar) : p.exit;
    }
  }
  const held = await balance(pool);
  assert.ok(held.dollars >= owed.dollars, `${when}: pool owes ${owed.dollars} dollar units, has ${held.dollars}`);
  assert.ok(held.shares >= owed.shares, `${when}: pool owes ${owed.shares} share units, has ${held.shares}`);
}
