// The tools of the tests themselves, without a browser: what counts as an amount on a page, and a hang that has a name.
import { amountsOnly } from "../pages/amounts";
import { offTheClock } from "../clock";
import { expect, test } from "../fixtures";

test("numbers that are no amounts are left out, and nothing that is one", () => {
  const holds = (text: string, digits: RegExp) => digits.test(amountsOnly(text));
  const hash = `0x${"80".repeat(32)}`;
  for (const none of [
    "last block read 461", "In a block 1,461", "blocks 80", "Round 80, settled", "round 80.", `Transaction ${hash} block 80`, "0x8080…8080", `0x${"80".repeat(20)}`,
    "read at 12:30", "at 9:30:30, block 3,080", "Round 80 is open. 3 members",
  ])
    expect(holds(none, /\b(461|80|30)\b/), none).toBe(false);
  for (const some of [
    "block 461.00", "in a block 80 U", "block 80U", "round 80.00", "Round 80 U", "In round 7 80.00 came in", "Round 780.00", "left80.00", "2:80.00", "at 12:3080.00",
    `${hash}80.00`, "0x8080…808080.00", "80", "about 80 of it", "around 80", "background 80", "12:30 U",
  ])
    expect(holds(some, /(?<![\d,])(?:\d*)(461|80|30)(?:\.00)?\b/), some).toBe(true);
});

test("work beside the clock that hangs fails by its own name, and gives the test its time back", async () => {
  test.setTimeout(60_000);
  const hang = new Promise<never>(() => {});
  await expect(offTheClock("a script that never ends", () => hang, 50)).rejects.toThrow("a script that never ends: still running after 0.05 s");
  // Two at once: the second is under way when the first is over.
  const slow = offTheClock("the second", () => new Promise((done) => setTimeout(done, 300)), 5_000);
  await offTheClock("the first", async () => {}, 5_000);
  expect(test.info().timeout).toBeGreaterThan(60_000);
  await slow;
  expect(test.info().timeout).toBeGreaterThanOrEqual(60_000);
  expect(test.info().timeout, "no limit is left on the clock").toBeLessThan(62_000);
});
