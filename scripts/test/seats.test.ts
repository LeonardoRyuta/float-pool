import assert from "node:assert/strict";
import { test } from "node:test";
import { RETURN_SECONDS, seats } from "../../web/src/features/round/seats.js";

const house = ["0xAA", "0xBB"];
const base = { minMembers: 3, members: [] as string[], house, now: 10_000, fuelled: true };
const before = { members: ["0xaa", "0xbb", "0xcc"], closedAt: 9_940 };

test("right after a round with the house in it closed, the house may come back, and only for so long", () => {
  assert.equal(seats({ ...base, before }), "unsure");
  assert.equal(seats({ ...base, before, house: [...house, "0xEE", "0xFF"] }), "unsure", "house wallets of another deployment are on the list too");
  assert.equal(seats({ ...base, before, members: ["0xaa"] }), "unsure", "one is back: with the visitor that is two of three");
  assert.equal(seats({ ...base, members: ["0xaa"] }), "none", "one house wallet left behind finishes nothing");
  assert.equal(seats({ ...base, members: ["0xaa", "0xbb"] }), "enough", "both are there, whether the keeper runs or not");
  assert.equal(seats({ ...base, before, now: 9_940 + RETURN_SECONDS }), "none");
  assert.equal(seats({ ...base, before, fuelled: false }), "none", "nobody of ours can come without gas");
  assert.equal(seats({ ...base, before: { ...before, members: ["0xaa", "0xcc", "0xdd"] } }), "none", "only the keeper seats two");
  assert.equal(seats({ ...base }), "none");
  assert.equal(seats({ ...base, before, house: [] }), "none", "nothing is known of a house");
});

test("others in the open round are company too", () => {
  assert.equal(seats({ ...base, members: ["0x01", "0x02"] }), "enough", "the visitor is the third");
  assert.equal(seats({ ...base, members: ["0x01", "0x02"], me: "0x01" }), "none", "the visitor is one of the two");
  assert.equal(seats({ ...base, members: ["0x01", "0x02", "0x03"], me: "0x01" }), "enough");
});
