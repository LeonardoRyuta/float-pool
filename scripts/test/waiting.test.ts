import assert from "node:assert/strict";
import { test } from "node:test";
import { noAnswer, PATIENCE_MS, PRIVATE_PATIENCE_MS, waitingFor } from "../../web/src/components/waiting.js";

const all = (w: ReturnType<typeof waitingFor>) => [w.inline, w.line, w.record];
const notYet = ["loading", "connecting", "checking"] as const;

test("direct: the words and the patience are the ones from before private mode", () => {
  assert.equal(PATIENCE_MS, 8_000);
  assert.deepEqual(waitingFor(undefined, false), { inline: "being read now", line: "Reading the chain…", record: "the chain is not answering now", silent: false });
  assert.deepEqual(waitingFor(undefined, true), {
    inline: "not known, because the chain is not answering", line: "The chain is not answering. Still trying.", record: "the chain is not answering now", silent: true,
  });
});

test("private, connecting: it waits for the private connection, however long that takes", () => {
  for (const phase of notYet)
    for (const late of [false, true])
      for (const text of all(waitingFor(phase, late))) {
        assert.match(text, /waiting for the private connection/i);
        assert.doesNotMatch(text, /not answering/);
      }
});

test("private, ready: the chain is silent only when the patience is over", () => {
  const [early, late] = [waitingFor("ready", false), waitingFor("ready", true)];
  assert.ok(!early.silent && late.silent);
  for (const text of all(early)) assert.doesNotMatch(text, /not answering/);
  for (const text of all(late)) assert.match(text, /chain is not answering through the private connection/i);
  assert.ok(PRIVATE_PATIENCE_MS > 34_000, "the slowest first figure of the measured visits");
});

test("private, no connection: the page does not say that nothing was asked, since the reads were tried and failed", () => {
  assert.equal(waitingFor("failed", true).record, "there is no private connection, so the chain could not be read");
  for (const text of all(waitingFor("failed", true))) assert.doesNotMatch(text, /not asked/);
});

test("after a failed read that is not repeated: no promise of a later one, and the chain is blamed only when it was asked", () => {
  for (const phase of notYet) assert.equal(noAnswer(phase, "The RPC"), "Waiting for the private connection. Try again once it stands.");
  for (const phase of [undefined, "ready"] as const) assert.equal(noAnswer(phase, "The RPC"), "The RPC did not answer.");
  assert.equal(noAnswer("failed", "The RPC"), "There is no private connection, so the chain cannot be read.");
  assert.equal(noAnswer("silent", "The RPC"), "The private connection has stopped, so the chain cannot be read.");
});

test("private, no connection or one that stopped: the private connection is named, not the chain", () => {
  for (const phase of ["failed", "silent"] as const)
    for (const late of [false, true])
      for (const text of all(waitingFor(phase, late))) {
        assert.match(text, /(no private connection|private connection has stopped)/);
        assert.doesNotMatch(text, /not answering/);
      }
});
