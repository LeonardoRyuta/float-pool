// node --import tsx --test keeper/test/keeper.test.ts   (from the repository root; no chain, no keys)
import assert from "node:assert/strict";
import { test } from "node:test";
import { HOUSE_RANGES } from "@float/core";
import { refusePersistent } from "../../scripts/lib/persistent.js";
import { fixedWallets } from "../env.js";
import { hostedApproved, startHosted, stopHosted } from "../hosted.js";
import { recentHouseKeepers } from "../log.js";
import { draw, GUEST_BNB_DAILY_CAP, GUEST_BNB_TARGET, guestBnb, houseMove, readyToClose } from "../rules.js";

test("house amounts stay inside the published ranges, and a balance above 150 leaves", () => {
  for (const random of [0, 0.5, 0.999999]) {
    const join = houseMove(150_000_000n, HOUSE_RANGES, random);
    assert.equal(join.kind, "join");
    assert.ok(join.dollarUnits >= HOUSE_RANGES.joinMin && join.dollarUnits <= HOUSE_RANGES.joinMax);
    const leave = houseMove(150_000_001n, HOUSE_RANGES, random);
    assert.equal(leave.kind, "leave");
    assert.ok(leave.dollarUnits >= HOUSE_RANGES.leaveMin && leave.dollarUnits <= HOUSE_RANGES.leaveMax);
  }
  assert.equal(draw(20_000_000n, 90_000_000n, 0), 20_000_000n);
  assert.equal(draw(20_000_000n, 90_000_000n, 0.99999999), 90_000_000n);
});

test("close needs the minimum, a member who is not ours, and an old enough round", () => {
  const house = ["0xAA", "0xBB"];
  const base = { house, minMembers: 3, ageSeconds: 46 };
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb", "0xcc"] }), true);
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb"] }), false);
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb", "0xAA"] }), false);
  assert.equal(readyToClose({ ...base, members: ["0xaa", "0xbb", "0xcc"], ageSeconds: 45 }), false);
});

test("guest BNB: up to 0.002 each, 0.01 a day, and the cap restarts the next day", () => {
  const day1 = new Date("2027-01-01T10:00:00Z");
  let spend = { day: "", wei: "0" };
  for (let i = 0; i < 5; i++) {
    const r = guestBnb(0n, spend, day1);
    assert.equal(r.send, GUEST_BNB_TARGET);
    spend = r.spend;
  }
  assert.equal(BigInt(spend.wei), GUEST_BNB_DAILY_CAP);
  const sixth = guestBnb(0n, spend, day1);
  assert.deepEqual([sixth.send, sixth.capped], [0n, true]);
  assert.equal(guestBnb(0n, spend, new Date("2027-01-02T00:00:01Z")).send, GUEST_BNB_TARGET);
  assert.equal(guestBnb(GUEST_BNB_TARGET, spend, day1).capped, false);
});

test("Fay, Gus and Hal are refused by cleanup; the cast is not", () => {
  for (const w of fixedWallets()) {
    if (["fay", "gus", "hal"].includes(w.name)) assert.throws(() => refusePersistent(w, "sweep"), /persistent/);
    else assert.doesNotThrow(() => refusePersistent(w, "sweep"));
  }
});

test("a recent house pass by a local keeper is seen; old, no-house and other-chain lines are not", () => {
  const now = Date.parse("2027-01-01T00:02:00Z");
  const line = (pid: number, at: string, house: boolean, chain = 97) => JSON.stringify({ at, chain, pid, event: "pass", house });
  const text = [
    line(1, "2027-01-01T00:00:00Z", true),
    line(2, "2027-01-01T00:01:30Z", false),
    line(3, "2027-01-01T00:01:30Z", true, 31337),
    line(4, "2027-01-01T00:01:30Z", true),
    "not json",
  ].join("\n");
  assert.deepEqual(recentHouseKeepers(97, 60, text, now), [4]);
});

test("hosted keeper: off without the variable; stop disables then cancels; start enables then dispatches", async () => {
  const notFound = () => {
    throw Object.assign(new Error("x"), { stderr: "variable KEEPER_APPROVED was not found" });
  };
  assert.equal(hostedApproved(notFound), false);
  assert.equal(hostedApproved(() => "true\n"), true);
  assert.throws(() => hostedApproved(() => { throw new Error("gh: not signed in"); }));

  const calls: string[] = [];
  let listed = 0;
  const gh = (...args: string[]) => {
    calls.push(args.slice(0, 2).join(" "));
    if (args[1] !== "list") return "";
    return listed++ ? "[]" : JSON.stringify([{ databaseId: 7, status: "in_progress" }, { databaseId: 6, status: "completed" }]);
  };
  await stopHosted(gh, 1);
  assert.deepEqual(calls, ["workflow disable", "run list", "run cancel", "run list"]);
  calls.length = 0;
  startHosted(gh);
  assert.deepEqual(calls, ["workflow enable", "workflow run"]);
});
