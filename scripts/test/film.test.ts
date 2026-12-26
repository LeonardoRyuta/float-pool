import assert from "node:assert/strict";
import { test } from "node:test";
import { lengthOf, segments } from "../lib/film.js";

test("a long wait is cut and stamped with the seconds removed; a short one stays", () => {
  const parts = segments(70, [{ from: 5, to: 6, what: "short" }, { from: 10, to: 60, what: "long" }]);
  assert.deepEqual(parts, [{ from: 0, to: 11.2 }, { from: 59.6, to: 70, stamp: 48 }]);
  assert.ok(Math.abs(lengthOf(parts) - 21.6) < 1e-9);
});

test("overlapping waits are one wait, and nothing runs past the end of the clip", () => {
  const parts = segments(30, [{ from: 12, to: 40, what: "b" }, { from: 2, to: 13, what: "a" }]);
  assert.equal(parts.length, 2);
  assert.equal(parts.at(-1)!.to, 30);
});
