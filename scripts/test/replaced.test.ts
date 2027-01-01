// Which transaction took the place of one that was sent (web/src/features/actions/replaced.ts), on a chain made up here.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address, Hash, PublicClient } from "viem";
import { replacementOf } from "../../web/src/features/actions/replaced";

const me = `0x${"a1".repeat(20)}` as Address;
const pool = `0x${"b2".repeat(20)}` as Address;
const first = `0x${"01".repeat(32)}` as Hash;
const second = `0x${"02".repeat(32)}` as Hash;
const pay = { from: me, nonce: 7, to: pool, value: 0n, input: "0xabcd" };
const cancel = { ...pay, to: me, input: "0x" };

/** `at`: the block that holds `by`. The head moves by `step` blocks with every look at it; counts older than `keeps` blocks are gone. */
function chain({ at = 1_000n, by = { ...cancel, hash: second }, head = 1_000n - 3n, step = 1n, keeps = 128n, knows = true, fails = 0 } = {}) {
  let asked = 0;
  const blocks: bigint[] = [];
  const gone = () => Promise.reject(new Error("not found"));
  const flaky = <T>(answer: T) => (++asked <= fails ? Promise.reject(new Error("no connection")) : Promise.resolve(answer));
  const pc = {
    pollingInterval: 1,
    getBlockNumber: () => flaky((head += step) - step).then((n) => n),
    getTransaction: () => (knows ? Promise.resolve({ ...pay, hash: first }) : gone()),
    getTransactionCount: ({ blockNumber }: { blockNumber: bigint }) => (head - step - blockNumber > keeps ? Promise.reject(new Error("missing trie node")) : Promise.resolve(blockNumber >= at ? 8 : 7)),
    getTransactionReceipt: ({ hash }: { hash: Hash }) => (hash === by.hash && hash !== first ? Promise.resolve({ transactionHash: hash, blockNumber: at }) : gone()),
    getBlock: ({ blockNumber }: { blockNumber: bigint }) => (blocks.push(blockNumber), Promise.resolve({ transactions: blockNumber === at ? [{ ...pay, nonce: 7, from: pool, hash: `0x${"03".repeat(32)}` }, by] : [{ ...pay, nonce: 6, hash: `0x${"04".repeat(32)}` }] })),
  };
  return { pc: pc as unknown as PublicClient, blocks };
}
const look = (c: { pc: PublicClient }, ms = 2_000) => {
  const end = Date.now() + ms;
  return replacementOf(c.pc, first, me, () => Date.now() > end);
};

test("replaced: cancelled is told from sped up", async () => {
  const cancelled = await look(chain());
  assert.deepEqual([cancelled?.receipt.transactionHash, cancelled?.same], [second, false]);
  assert.equal((await look(chain({ by: { ...pay, hash: second } })))?.same, true);
  assert.equal((await look(chain({ by: { ...pay, input: "0xabce", hash: second } })))?.same, false, "another amount is another payment");
});

test("replaced: blocks between two looks are not passed over, and only one is fetched", async () => {
  for (const step of [2n, 5n, 40n]) {
    const c = chain({ step });
    assert.equal((await look(c))?.receipt.transactionHash, second, `${step} blocks a look`);
    assert.deepEqual(c.blocks, [1_000n]);
  }
});

test("replaced: after a long sleep, when the node has no count that old, the blocks say it", async () => {
  const c = chain({ step: 700n, at: 1_010n, head: 1_000n });
  assert.equal((await look(c))?.receipt.transactionHash, second);
});

test("replaced: a first answer that comes long after the other transaction, and a wallet that saw what the node did not", async () => {
  const late = chain({ step: 30n });
  const real = late.pc.getTransaction;
  (late.pc as { getTransaction: unknown }).getTransaction = async (of: never) => (await new Promise((done) => setTimeout(done, 50)), real(of));
  const moving = setInterval(() => void late.pc.getBlockNumber(), 5);
  assert.equal((await look(late))?.receipt.transactionHash, second);
  clearInterval(moving);
  const unseen = chain({ knows: false });
  const end = Date.now() + 2_000;
  assert.equal((await replacementOf(unseen.pc, first, me, () => Date.now() > end, { getTransaction: async () => ({ ...pay, hash: first }) as never }))?.same, false);
});

test("replaced: questions that fail are asked again", async () => {
  assert.equal((await look(chain({ fails: 5 })))?.receipt.transactionHash, second);
});

test("replaced: nothing is claimed of one that is in its own block without a receipt yet, or that the node never showed", async () => {
  assert.equal(await look(chain({ by: { ...pay, hash: first } })), undefined);
  assert.equal(await look(chain({ knows: false }), 100), undefined);
  assert.equal(await look(chain({ at: 10n ** 12n }), 100), undefined, "the place is still free");
});
