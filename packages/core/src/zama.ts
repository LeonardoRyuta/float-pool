// One Zama client shape for node, browser and the local cleartext mock. The three entry points differ only in relayer.
import { ZamaSDK } from "@zama-fhe/sdk";
import type { FheChain } from "@zama-fhe/sdk/chains";
import type { PublicClient, WalletClient } from "viem";
import { parseAbiItem } from "viem";
import { abis } from "./abis.js";
import { allDeployments } from "./deployments.js";
import type { Address, Hash, Hex } from "./types.js";

export type ZamaClient = {
  encrypt64(value: bigint, contract: Address, user: Address): Promise<{ handle: Hash; proof: Hex; ms: number }>;
  userDecrypt(handle: Hash, contract: Address): Promise<bigint>;
  /** An amount of `owner` that this wallet may open for them (reader.ts). Takes a signature of its own the first time. */
  decryptFor(owner: Address, handle: Hash, contract: Address): Promise<bigint>;
  /** Whether a stored signature already covers what `userDecrypt` needs for this contract. Never asks the wallet. */
  hasPermit(contract: Address): Promise<boolean>;
  publicDecrypt(handles: Hash[]): Promise<{ values: bigint[]; encoded: Hex; proof: Hex; ms: number }>;
  health(): Promise<{ ok: boolean; publicMs?: number; userMs?: number; detail: string }>;
  close(): void;
};

/**
 * What the Zama SDK reads the host chain through. Given an address, the SDK opens a connection of its own to that one host,
 * and encrypting stops when it is down; this way its reads go through our transport, which asks the next host.
 */
export const overOurHosts = (pc: PublicClient) => ({ request: pc.request }) as unknown as Exclude<FheChain["network"], string>;

const HEALTH_LIMIT_MS = 60_000;
const ZERO_HANDLE = /^0x0{64}$/;
const decryptable = parseAbiItem("event AllowedForDecryption(address indexed caller, bytes32[] handlesList)");

/**
 * The SDK stamps a permit with this computer's clock, and the relayer refuses a stamp later than its own ("requestValidity:
 * Timestamp must not be in the future"). The signed permit is kept, so asking again a few seconds later needs no new
 * signature. A clock more than about ten seconds fast still fails; the caller sees the relayer's message, and the site says that the clock is fast.
 */
export async function whenClockAccepted<T>(ask: () => Promise<T>, waitMs = 3_000, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ask();
    } catch (error) {
      if (attempt >= tries || !(error instanceof Error && error.message.includes("requestValidity"))) throw error;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

export function zamaClient(sdk: ZamaSDK, pc: PublicClient, wc: WalletClient, acl: Address, logs?: PublicClient): ZamaClient {
  const publicDecrypt: ZamaClient["publicDecrypt"] = async (handles) => {
    const started = Date.now();
    const result = await sdk.decryption.decryptPublicValues(handles);
    const clear = new Map(Object.entries(result.clearValues).map(([h, v]) => [h.toLowerCase(), v]));
    const values = handles.map((h) => {
      const v = clear.get(h.toLowerCase());
      if (v === undefined) throw new Error(`no clear value returned for ${h}`);
      return BigInt(v as bigint);
    });
    return { values, encoded: result.abiEncodedClearValues as Hex, proof: result.decryptionProof as Hex, ms: Date.now() - started };
  };

  /**
   * One signature for everything a member can open here (both balances and the pool's pending amounts), instead of one for
   * each contract as it comes up. The SDK stores it and signs again only for a contract that is not covered.
   */
  let signing: Promise<void> | undefined;
  async function permit(contract: Address): Promise<void> {
    if (await sdk.permits.hasPermit([contract])) return;
    const same = (a: Address) => a.toLowerCase() === contract.toLowerCase();
    const float = allDeployments(pc.chain?.id === 31337 ? 31337 : 97).map((d) => [d.dollars, d.shares, d.pool]).find((all) => all.some(same));
    signing ??= sdk.permits.grantPermit(float ?? [contract]).finally(() => (signing = undefined));
    await signing;
  }

  const userDecrypt: ZamaClient["userDecrypt"] = async (handle, contract) => {
    if (ZERO_HANDLE.test(handle)) return 0n; // never written: there is nothing to decrypt
    await permit(contract);
    const result = await whenClockAccepted(() => sdk.decryption.decryptValues([{ encryptedValue: handle, contractAddress: contract }]));
    const value = Object.values(result)[0];
    if (value === undefined) throw new Error(`no clear value returned for ${handle}`);
    return BigInt(value as bigint);
  };

  const decryptFor: ZamaClient["decryptFor"] = async (owner, handle, contract) => {
    if (ZERO_HANDLE.test(handle)) return 0n;
    const result = await whenClockAccepted(async () => {
      try {
        return await sdk.decryption.delegatedDecryptValues([{ encryptedValue: handle, contractAddress: contract }], owner);
      } catch (error) {
        // For the same refusal of a fast clock the relayer has other words here: "Validation failed ... startTimestamp".
        if (error instanceof Error && error.message.includes("startTimestamp")) throw new Error("requestValidity: the relayer refused the permit's startTimestamp", { cause: error });
        throw error;
      }
    });
    const value = Object.values(result)[0];
    if (value === undefined) throw new Error(`no clear value returned for ${handle}`);
    return BigInt(value as bigint);
  };

  /** The newest handle anyone made publicly decryptable at least a few blocks ago: a fresh ciphertext, at no gas. */
  async function recentPublicHandle(): Promise<{ handle: Hash; age: number } | null> {
    const client = logs ?? pc;
    const head = await client.getBlockNumber();
    for (const span of [2_000n, 4_900n]) { // the logs host refuses more than 5000 blocks
      const found = await client.getLogs({ address: acl, event: decryptable, fromBlock: head - (span < head ? span : head), toBlock: head - 60n > 0n ? head - 60n : head });
      const last = found.at(-1);
      const handle = last?.args.handlesList?.[0];
      if (last && handle) return { handle, age: Number(head - last.blockNumber) };
    }
    return null;
  }

  async function ownHandle(): Promise<{ handle: Hash; contract: Address } | null> {
    const account = wc.account?.address;
    if (!account) return null;
    for (const d of allDeployments(pc.chain?.id === 31337 ? 31337 : 97)) {
      for (const contract of [d.dollars, d.shares]) {
        const handle = await pc.readContract({ address: contract, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [account] });
        if (!ZERO_HANDLE.test(handle as string)) return { handle: handle as Hash, contract };
      }
    }
    return null;
  }

  return {
    async encrypt64(value, contract, user) {
      const started = Date.now();
      const r = await sdk.encrypt({ values: [{ type: "euint64", value }], contractAddress: contract, userAddress: user });
      return { handle: r.encryptedValues[0] as Hash, proof: r.inputProof as Hex, ms: Date.now() - started };
    },
    userDecrypt,
    decryptFor,
    hasPermit: (contract) => sdk.permits.hasPermit([contract]),
    publicDecrypt,
    async health() {
      const notes: string[] = [];
      const out: { ok: boolean; publicMs?: number; userMs?: number; detail: string } = { ok: false, detail: "" };
      try {
        const recent = await within(recentPublicHandle(), HEALTH_LIMIT_MS);
        if (!recent) notes.push("no publicly decryptable handle in the last 20000 blocks, so public decryption was not checked");
        else {
          out.publicMs = (await within(publicDecrypt([recent.handle]), HEALTH_LIMIT_MS)).ms;
          notes.push(`public decryption of a handle ${recent.age} blocks old took ${out.publicMs} ms`);
        }
        const own = await within(ownHandle(), HEALTH_LIMIT_MS);
        if (!own) notes.push("this wallet has no balance handle, so user decryption was not checked");
        else {
          const started = Date.now();
          await within(userDecrypt(own.handle, own.contract), HEALTH_LIMIT_MS);
          out.userMs = Date.now() - started;
          notes.push(`user decryption took ${out.userMs} ms`);
        }
        out.ok = out.publicMs !== undefined || out.userMs !== undefined;
      } catch (error) {
        notes.push(`failed: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
      }
      out.detail = notes.join("; ");
      return out;
    },
    close: () => sdk.terminate(),
  };
}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms / 1000} s`)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

