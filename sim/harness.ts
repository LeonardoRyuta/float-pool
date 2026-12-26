// Runs transactions with eth_simulateV1 on top of live chain 97 state. Nothing is broadcast and no key is needed.
//
// Real: Venus, U, Zama's ACL, executor, input verifier, and every encrypted input (made by the SDK, signed by Zama's
// relayer). Seeded: Venus's supply cap, set so that there is always the same room under it. Replaced: the code of Zama's KMS verifier, by YesKMS, because a simulated ciphertext can never get a real
// decryption proof. `kms: "real"` keeps the real verifier.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ZamaSDK } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import {
  createPublicClient, createWalletClient, decodeErrorResult, decodeFunctionResult, encodeAbiParameters, encodeDeployData, encodeFunctionData,
  getAddress, getContractAddress, http, keccak256, maxUint256, parseAbi, parseEther, parseEventLogs, toHex, type Abi, type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { poolAbi, testDollarAbi, vTokenAbi, wrapperAbi } from "../packages/core/src/abi/index.js";
import { replay, type RawLog } from "./fhe.js";

const RPC = process.env.FLOAT_RPC_URL || "https://bsc-testnet-dataseed.bnbchain.org";
export const U: Hex = "0x180Bc1a9843A65D4116e44886FD3558515a56A49";
export const VU: Hex = "0x93969F17d4c1C7B22000eA26D5C2766E0f616D90";
// Zama's addresses on chain 97 (@fhevm/solidity 0.14.9, config/ZamaConfig.sol)
export const ACL: Hex = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";
const EXECUTOR: Hex = "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08";
export const KMS: Hex = "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB";

export const DOLLAR = 1_000_000n; // one dollar in dollar units; one share in share units
/**
 * What Venus's vU market can still take, in U, at the start of every session. Test U is free, so how full the market is
 * on chain 97 is up to strangers; the simulation sets the cap itself so that no case depends on it.
 */
export const VENUS_ROOM = BigInt(process.env.FLOAT_SIM_VENUS_ROOM || 20_000_000);
const SUPPLY_CAPS_SLOT = 39n; // mapping(vToken => cap) in Venus's Comptroller, checked against the getter before use
const comptrollerAbi = parseAbi([
  "function supplyCaps(address) view returns (uint256)",
  "function comptroller() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
]);
export const PARAMS = { minMembers: 3, rescueDelay: 3600, bufferPpm: 20 };
const E18 = 10n ** 18n;

const artifact = (name: string) =>
  JSON.parse(readFileSync(new URL(`../contracts/out/${name}.json`, import.meta.url), "utf8")) as {
    abi: Abi; bytecode: Hex; deployedBytecode: Hex;
  };
export const aclAbi = parseAbi([
  "function persistAllowed(bytes32,address) view returns (bool)",
  "function isAllowedForDecryption(bytes32) view returns (bool)",
]);
export const kmsAbi = parseAbi([
  "function getThreshold() view returns (uint256)",
  "function verifyDecryptionEIP712KMSSignatures(bytes32[] handlesList, bytes decryptedResult, bytes decryptionProof) returns (bool)",
]);
const errorAbi = [
  ...poolAbi, ...wrapperAbi,
  ...parseAbi([
    "error KMSInvalidSigner(address signer)", "error KMSSignatureThresholdNotReached(uint256 count)",
    "error EmptyDecryptionProof()", "error DeserializingDecryptionProofFail()",
  ]),
].filter((x) => x.type === "error");

// ---------------------------------------------------------------- people and addresses

// Made-up addresses with no key anywhere. The deployer is a fresh address so that its nonce is 0.
export const person = (name: string) => getAddress(`0x${keccak256(toHex(`float sim ${name}`)).slice(26)}`);
export const [ana, ben, cy, dee, eli, stranger] = ["ana", "ben", "cy", "dee", "eli", "stranger"].map(person) as [Hex, Hex, Hex, Hex, Hex, Hex];
const wallet = privateKeyToAccount(generatePrivateKey()); // the SDK wants a signer object; it never signs here
const deployer = wallet.address;
const created = (nonce: bigint) => getContractAddress({ from: deployer, nonce });
export const [dollars, shares, pool] = [created(0n), created(1n), created(2n)];
const loneMember = created(5n); // after the three contracts and the two setPool calls

// ---------------------------------------------------------------- clients and encrypted inputs

export const pc = createPublicClient({ chain: bscTestnet, transport: http(RPC, { timeout: 60_000, retryCount: 5, retryDelay: 1000 }) });
const wc = createWalletClient({ account: wallet, chain: bscTestnet, transport: http(RPC) });
export const sdk = new ZamaSDK(createConfig({ chains: [{ ...zamaBscTestnet, network: RPC }], publicClient: pc, walletClient: wc, relayers: { 97: node() } }));
export const stop = () => sdk.terminate();

const inputs = new Map<Hex, bigint>();
const encrypted = new Map<string, Promise<[Hex, Hex]>>();
/** A real encrypted input for `user` calling `token`. Cached, because scenarios reuse addresses. */
export function encrypt(token: Hex, user: Hex, value: bigint): Promise<[Hex, Hex]> {
  const key = `${token}:${user}:${value}`;
  let made = encrypted.get(key);
  if (!made) {
    made = sdk.encrypt({ values: [{ type: "euint64", value }], contractAddress: token, userAddress: user }).then((r) => {
      const handle = r.encryptedValues[0] as Hex;
      inputs.set(handle, value);
      return [handle, r.inputProof as Hex];
    });
    encrypted.set(key, made);
  }
  return made;
}

// ---------------------------------------------------------------- Venus's supply cap

/** A state override that leaves VENUS_ROOM U of room under Venus's supply cap, whatever strangers have supplied. */
async function supplyCapOverride(blockNumber: bigint): Promise<[Hex, object]> {
  const read = <T>(address: Hex, functionName: string, args: unknown[] = []) =>
    pc.readContract({ address, abi: comptrollerAbi, functionName, args, blockNumber } as never) as Promise<T>;
  const comptroller = await read<Hex>(VU, "comptroller");
  const slot = keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [VU, SUPPLY_CAPS_SLOT]));
  const [cap, stored, vSupply, rate] = await Promise.all([
    read<bigint>(comptroller, "supplyCaps", [VU]),
    pc.getStorageAt({ address: comptroller, slot, blockNumber }),
    read<bigint>(VU, "totalSupply"),
    read<bigint>(VU, "exchangeRateStored"),
  ]);
  assert.equal(BigInt(stored!), cap, `Venus Comptroller slot ${SUPPLY_CAPS_SLOT} is not supplyCaps`);
  const seeded = (vSupply * rate) / E18 + VENUS_ROOM * E18;
  return [comptroller, { stateDiff: { [slot]: toHex(seeded, { size: 32 }) } }];
}

// ---------------------------------------------------------------- simulation session

type Revert = { name: string; args: readonly unknown[] };
export class Call {
  ok = false;
  gas = 0;
  block = 0n;
  value: any;
  logs: RawLog[] = [];
  error?: Revert;
  expected?: { name: string; args?: readonly unknown[] };
  constructor(readonly label: string, readonly from: Hex, readonly to: Hex | undefined, readonly data: Hex, readonly abi?: Abi, readonly fn?: string) {}
  /** Declares that this transaction must revert with exactly this error. Every other transaction must succeed. */
  reverts(name: string, args?: readonly unknown[]) {
    this.expected = args ? { name, args } : { name };
    return this;
  }
}
type Block = { time: bigint; calls: Call[]; overrides: Record<Hex, object> };
type SimulatedCall = { status: Hex; gasUsed: Hex; returnData: Hex; logs?: RawLog[]; error?: { message?: string; data?: Hex } };

export const gasSeen = new Map<string, number[]>();

export class Session {
  private blocks: Block[] = [];
  readonly clear = new Map<Hex, bigint>();
  private constructor(private base: { number: bigint; timestamp: bigint }) {}

  /** Deploys the three contracts and gives each member 1,000 private dollars, as the demo does. */
  static async open(members: Hex[], opts: { kms?: "stub" | "real" } = {}) {
    const { number, timestamp } = await pc.getBlock();
    const s = new Session({ number, timestamp });
    s.nextBlock(1);
    const o = s.blocks[0]!.overrides;
    const [comptroller, seededCap] = await supplyCapOverride(number);
    o[comptroller] = seededCap;
    if (opts.kms !== "real") o[KMS] = { code: artifact("YesKMS").deployedBytecode };
    for (const a of [deployer, ana, ben, cy, dee, eli, stranger, ...members]) o[a] = { balance: toHex(parseEther("1")) };
    s.deploy("FloatWrapper", [U, "Float Private Dollar", "cU"]);
    s.deploy("FloatWrapper", [VU, "Float Pool Share", "cvU"]);
    s.deploy("FloatPool", [dollars, shares, PARAMS.minMembers, PARAMS.rescueDelay, PARAMS.bufferPpm]);
    s.tx(deployer, dollars, "setPool", [pool]);
    s.tx(deployer, shares, "setPool", [pool]);
    for (const m of members) s.wrapDollars(m, 1000n);
    return s;
  }

  // ---- building

  nextBlock(seconds: number, overrides: Record<Hex, object> = {}) {
    const last = this.blocks.at(-1)?.time ?? this.base.timestamp;
    this.blocks.push({ time: last + BigInt(seconds), calls: [], overrides });
  }
  private push(c: Call) {
    this.blocks.at(-1)!.calls.push(c);
    return c;
  }
  private deploy(name: string, args: unknown[]) {
    const { abi, bytecode } = artifact(name);
    return this.push(new Call(`deploy ${name}`, deployer, undefined, encodeDeployData({ abi, bytecode, args })));
  }
  /** Test-only member contract, for the one case where a member publishes a round total. Call once, after open. */
  deployLoneMember() {
    this.deploy("LoneMember", []);
    return loneMember;
  }
  private static abiOf(to: Hex): Abi {
    if (to === loneMember) return artifact("LoneMember").abi;
    return (to === pool ? poolAbi : to === U ? testDollarAbi : to === VU ? vTokenAbi : to === ACL ? aclAbi : to === KMS ? kmsAbi : wrapperAbi) as Abi;
  }
  tx(from: Hex, to: Hex, fn: string, args: readonly unknown[], label = fn) {
    const abi = Session.abiOf(to);
    // The wrappers overload several functions; the argument list picks the right one.
    const data = encodeFunctionData({ abi, functionName: fn, args } as Parameters<typeof encodeFunctionData>[0]);
    return this.push(new Call(label, from, to, data, abi, fn));
  }
  read(to: Hex, fn: string, args: readonly unknown[] = []) {
    return this.tx(stranger, to, fn, args, "");
  }

  wrapDollars(m: Hex, amount: bigint) {
    this.tx(m, U, "faucet", [amount * E18], "faucet");
    this.tx(m, U, "approve", [dollars, maxUint256], "approve");
    return this.tx(m, dollars, "wrap", [m, amount * E18], "wrap (make private)");
  }
  async join(m: Hex, dollarUnits: bigint) {
    return this.tx(m, dollars, "confidentialTransferAndCall", [pool, ...(await encrypt(dollars, m, dollarUnits)), "0x"], "join");
  }
  async leave(m: Hex, shareUnits: bigint) {
    return this.tx(m, shares, "confidentialTransferAndCall", [pool, ...(await encrypt(shares, m, shareUnits)), "0x"], "leave");
  }
  async pay(from: Hex, to: Hex, shareUnits: bigint) {
    return this.tx(from, shares, "confidentialTransfer", [to, ...(await encrypt(shares, from, shareUnits))], "pay (send shares)");
  }
  close(from: Hex = stranger) {
    return this.tx(from, pool, "close", [], "close");
  }
  settle(id: bigint, net: { supply: bigint; redeem: bigint }, proof: Hex = "0x01") {
    return this.tx(stranger, pool, "settle", [id, net.supply, net.redeem, proof], `settle (${net.redeem ? "redeem" : "supply"})`);
  }
  claim(id: bigint, m: Hex, label = "claim") {
    return this.tx(stranger, pool, "claim", [id, m], label);
  }
  rescue(id: bigint, m: Hex) {
    return this.tx(stranger, pool, "rescue", [id, m], "rescue");
  }

  // ---- running

  /** Simulates everything queued so far, from the pinned base block, and checks every declared outcome. */
  async run() {
    const { number } = this.base;
    const result = await pc.request<{ Parameters: unknown[]; ReturnType: { number: Hex; calls: SimulatedCall[] }[] }>({
      method: "eth_simulateV1",
      params: [
        {
          blockStateCalls: this.blocks.map((b, i) => ({
            blockOverrides: { number: toHex(number + 1n + BigInt(i)), time: toHex(b.time) },
            stateOverrides: b.overrides,
            calls: b.calls.map((c) => ({ from: c.from, ...(c.to ? { to: c.to } : {}), data: c.data })),
          })),
          validation: false,
        },
        toHex(number),
      ],
    } as never);
    assert.equal(result.length, this.blocks.length, "one result per simulated block");
    this.clear.clear();
    result.forEach((b, i) =>
      b.calls.forEach((r, j) => {
        const c = this.blocks[i]!.calls[j]!;
        c.ok = r.status === "0x1";
        c.gas = Number(r.gasUsed);
        c.block = BigInt(b.number);
        c.logs = r.logs ?? [];
        if (c.ok) {
          replay(c.logs, EXECUTOR, inputs, this.clear);
          if (c.fn && c.abi && r.returnData !== "0x") c.value = decodeResult(c.abi, c.fn, r.returnData);
        } else c.error = decodeRevert(r.error?.data ?? r.returnData, r.error?.message);
      }),
    );
    this.blocks.forEach((b, i) =>
      b.calls.forEach((c) => {
        const what = `${c.label || c.fn} in simulated block ${i}`;
        if (c.expected) {
          assert.ok(!c.ok, `${what} succeeded, expected revert ${c.expected.name}`);
          assert.equal(c.error!.name, c.expected.name, `${what}: wrong revert reason`);
          if (c.expected.args) assert.deepEqual(c.error!.args, c.expected.args, `${what}: wrong revert arguments`);
        } else assert.ok(c.ok, `${what} reverted: ${c.error?.name}(${c.error?.args.join(", ")})`);
      }),
    );
  }
  /** Called once per finished scenario, so that repeated runs of a prefix are not counted twice. */
  recordGas() {
    for (const c of this.blocks.flatMap((b) => b.calls))
      if (c.ok && c.label) gasSeen.set(c.label, [...(gasSeen.get(c.label) ?? []), c.gas]);
  }

  // ---- reading results (after run)

  value(handle: Hex): bigint {
    if (BigInt(handle) === 0n) return 0n;
    const v = this.clear.get(handle);
    assert.notEqual(v, undefined, `no clear value for handle ${handle}`);
    return v!;
  }
  event(c: Call, name: string): any {
    const found = parseEventLogs({ abi: [...poolAbi, ...wrapperAbi] as Abi, eventName: name, logs: c.logs as never }) as unknown as { args: any; address: Hex }[];
    assert.ok(found.length > 0, `${c.label}: event ${name} missing`);
    return found[0]!.args;
  }
  /** The clear net of a closed round: what Zama's key network would publish for the two handles. */
  net(close: Call) {
    const e = this.event(close, "RoundClosed");
    return { supply: this.value(e.netSupplyHandle), redeem: this.value(e.netRedeemHandle), sharesPerDollar: e.sharesPerDollar as bigint, dollarsPerShare: e.dollarsPerShare as bigint, id: e.round as bigint };
  }
  /** Clear confidential balances of `who` on both wrappers, as of the last queued block. */
  async balances(...who: Hex[]) {
    const reads = who.map((a) => [this.read(dollars, "confidentialBalanceOf", [a]), this.read(shares, "confidentialBalanceOf", [a])] as const);
    await this.run();
    return reads.map(([d, s]) => ({ dollars: this.value(d.value), shares: this.value(s.value) }));
  }
}

function decodeResult(abi: Abi, fn: string, data: Hex) {
  try {
    return decodeFunctionResult({ abi, functionName: fn, data } as Parameters<typeof decodeFunctionResult>[0]);
  } catch {
    return data; // overloaded names; no check reads these
  }
}
function decodeRevert(data: Hex | undefined, message = ""): Revert {
  if (!data || data === "0x") return { name: `no data: ${message}`, args: [] };
  try {
    const { errorName, args } = decodeErrorResult({ abi: errorAbi, data });
    return { name: errorName, args: args ?? [] };
  } catch {
    return { name: data.slice(0, 74), args: [] };
  }
}
