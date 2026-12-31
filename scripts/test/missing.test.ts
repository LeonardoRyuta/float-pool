// The private mode's line "Not here yet": it names what is waited for, and nothing that is on the page.
import assert from "node:assert/strict";
import test from "node:test";
import { missingParts } from "../../web/src/app/missing";

const read = (key: unknown[], data?: unknown, active = true) => ({ queryKey: key, state: { data }, isActive: () => active });
const LAST = ["how long rounds take"];
const pool = read(["pool", "0x1"], { currentRound: 47 });
const [r47, r46] = [read(["round", "0x1", 47], {}), read(["round", "0x1", 46], {})];

test("before the first round is read, all of it is missing", () => {
  const all = ["the rounds", "who joined or left", "where each round stands"];
  assert.deepEqual(missingParts([read(["pool", "0x1"]), read(["chain-time"])], false), [...all, "earlier rounds", ...LAST]);
  assert.deepEqual(missingParts([pool, read(["round", "0x1", 47]), read(["round", "0x1", 46])], false), [...all, ...LAST]);
});

test("where a round stands is on its card as soon as it is read, and is not named after that", () => {
  assert.deepEqual(missingParts([pool, r47, read(["round", "0x1", 46])], false), ["round 46", ...LAST]);
  assert.deepEqual(missingParts([pool, r47, r46, read(["member", "0x1", 47, "0xa"]), read(["member", "0x1", 46, "0xa"], {})], true), ["who joined or left round 47"]);
  assert.deepEqual(missingParts([pool, r47, r46, read(["member", "0x1", 47, "0xa"]), read(["member", "0x1", 46, "0xa"])], true), ["who joined or left"]);
  assert.deepEqual(missingParts([pool, r47, r46, read(["ready-since", "0x1", 47, []]), read(["unpaid", "0x1", 46, "settled"])], true), ["how long a round has waited", "whether everyone in round 46 is paid"]);
});

test("a read about an earlier round is about earlier rounds only", () => {
  const there = [pool, r47, r46, read(["unpaid", "0x1", 46, "settled"], [])];
  for (const key of ["round", "member", "unpaid"]) assert.deepEqual(missingParts([...there, read([key, "0x1", 44, "x"])], true), ["earlier rounds"], key);
  assert.deepEqual(missingParts([...there, read(["unpaid", "0x1", 44, "settled"], undefined, false)], true), [], "nothing on the page asks for it");
  assert.deepEqual(missingParts([...there, read(["older", "0x1", 47])], true), ["earlier rounds"]);
  assert.deepEqual(missingParts(there, true), []);
});

test("what only the outsider's page shows is not named", () => {
  assert.deepEqual(missingParts([pool, r47, r46, read(["public-amounts", "0x1", "0xa"])], false), LAST);
});
