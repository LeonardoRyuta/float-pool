// Who can read a round's totals, asked of Zama's access control list itself.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { parseAbi, type Address, type Hex } from "viem";
import * as f from "../lib/harness.ts";

const { ana, ben, cy, dee, eli, stranger, deployer, pool, dollars, shares, underlying, vToken, DOLLAR } = f;
// Zama's access control list on chain 31337 (@fhevm/solidity 0.14.9, config/ZamaConfig.sol).
const ACL: Address = "0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D";
const aclAbi = parseAbi([
  "function persistAllowed(bytes32,address) view returns (bool)",
  "function isAllowedForDecryption(bytes32) view returns (bool)",
]);
const OTHERS = [deployer, ana, ben, cy, dee, eli, stranger, dollars, shares, underlying, vToken];

async function assertSealed(id: bigint, when: string) {
  const [joins, exits] = await f.read<[Hex, Hex]>(pool, "totalsOf", [id]);
  for (const [name, handle] of [["join total", joins], ["exit total", exits]] as const) {
    if (BigInt(handle) === 0n) continue;
    const allowed = (who: Address) => f.pc.readContract({ address: ACL, abi: aclAbi, functionName: "persistAllowed", args: [handle, who] });
    assert.equal(await f.pc.readContract({ address: ACL, abi: aclAbi, functionName: "isAllowedForDecryption", args: [handle] }), false, `${when}: ${name} is public`);
    assert.equal(await allowed(pool), true, `${when}: the pool cannot use the ${name}`);
    for (const who of OTHERS) assert.equal(await allowed(who), false, `${when}: ${name} is allowed to ${who}`);
  }
  return { joins, exits };
}

describe("safety: sealed totals", () => {
  beforeEach(f.reset);

  it("round totals are allowed to the pool only and the pool never publishes them, also with a single member on one side", async () => {
    await f.fund(ana, cy, dee, eli);
    await f.join(ana, 120n * DOLLAR);
    await assertSealed(1n, "one join");
    await f.join(cy, 90n * DOLLAR);
    await f.join(dee, 200n * DOLLAR);
    await f.join(eli, 140n * DOLLAR);
    await assertSealed(1n, "four joins");
    await f.tx(eli, pool, "withdrawPending");
    await assertSealed(1n, "after a take-back");
    await f.fullRound([ana, cy, dee]);
    await assertSealed(1n, "settled and claimed");
    // The demo's netted round: exactly one leaver.
    await f.pay(ana, ben, 80n * DOLLAR);
    await f.leaveAll(ben);
    await f.join(ana, 200n * DOLLAR);
    await f.join(cy, 100n * DOLLAR);
    const { exits } = await assertSealed(2n, "one leaver");
    const net = await f.close();
    await assertSealed(2n, "closed");
    await assert.rejects(f.fhevm.helpers.decryptPublicUint64({ euint64: exits }));
    await f.refusesReader(exits, pool, ben);
    // OpenZeppelin lets a reader publish an amount; nobody is a reader of a total, not even its only contributor.
    for (const token of [dollars, shares])
      await f.reverts(ben, token, "requestDiscloseEncryptedAmount", [exits], "ERC7984UnauthorizedUseOfEncryptedAmount", [exits, ben]);
    await f.settle(net);
    await assertSealed(2n, "settled");
  });
});
