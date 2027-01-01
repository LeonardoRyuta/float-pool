// WP-22: the replay page. Fixtures live in e2e/fixtures/replay/ and reach the page through sessionStorage only; the
// chain they are compared with is a stub built here, so these tests need no network and prove nothing about a real run.
import { readdirSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { encodeAbiParameters, encodeEventTopics, encodeFunctionResult, pad, parseAbi, toFunctionSelector, type Abi, type Address, type Hex } from "viem";
import { abis, validateRun, type EvidenceRun, type EvidenceStep } from "@float/core";
import { expect, isRpc, LOCAL, RPC, test } from "../fixtures";
import { inCorner } from "../pages/frame";
import { picture } from "../pictures";

const FIXTURE: EvidenceRun = JSON.parse(readFileSync(new URL("../fixtures/replay/netted.json", import.meta.url), "utf8"));
const d = FIXTURE.deployment;
const [ana, cy, ben] = FIXTURE.wallets.map((w) => w.address);
const HANDLE = `0x${"ab".repeat(32)}` as Hex;
const NET = `0x${"cd".repeat(32)}` as Hex;
const transfer = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
const acl = parseAbi([
  "function isAllowedForDecryption(bytes32) view returns (bool)",
  "function persistAllowed(bytes32, address) view returns (bool)",
]);

type Stub = {
  /** Step numbers the node no longer serves. */
  missing?: number[];
  /** What the settlement really moved to Venus, when it differs from the event's net. */
  toVenus?: bigint;
  /** The net the chain reports for the round. */
  net?: bigint;
};

const target = (s: EvidenceStep): Address =>
  ["join", "cashOutRequest", "cashOutFinalize"].includes(s.kind) ? d.dollars : s.kind === "leave" ? d.shares : d.pool;

function settleLogs(net: bigint, toVenus: bigint) {
  const event = {
    address: d.pool,
    topics: encodeEventTopics({ abi: abis.pool, eventName: "RoundSettled", args: { round: 2n } }),
    data: encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }, { type: "uint256" }, { type: "uint256" }], [net, 0n, 1n, 0n]),
  };
  const move = (from: Address, to: Address, value: bigint) => ({
    address: d.underlying,
    topics: encodeEventTopics({ abi: transfer, eventName: "Transfer", args: { from, to } }),
    data: pad(`0x${value.toString(16)}`),
  });
  return [move(d.dollars, d.pool, toVenus * 10n ** 12n), move(d.pool, d.vToken, toVenus * 10n ** 12n), event];
}

function call(to: string, data: Hex, stub: Stub): Hex {
  const net = stub.net ?? 220_000_000n;
  const answer = (abi: Abi, name: string, result: unknown) => encodeFunctionResult({ abi, functionName: name, result } as never);
  const is = (abi: Abi, name: string) =>
    data.startsWith(toFunctionSelector(abi.find((x) => x.type === "function" && x.name === name) as never));
  const arg = (i: number) => `0x${data.slice(10 + 64 * i + 24, 10 + 64 * (i + 1))}`.toLowerCase();
  if (is(abis.pool, "rounds"))
    return answer(abis.pool, "rounds", {
      state: 2, members: 3, closedAt: 1n, deadline: 2n, rateAtClose: 1n, sharesPerDollar: 1_000_000_000n, dollarsPerShare: 1_000_000_000n,
      netSupplyHandle: NET, netRedeemHandle: NET, netSupply: net, netRedeem: 0n, closedBlock: 1005n, settledBlock: 1007n,
    });
  if (is(abis.pool, "membersOf")) return answer(abis.pool, "membersOf", [ana, cy, ben]);
  if (is(abis.pool, "memberInfo")) return answer(abis.pool, "memberInfo", [arg(1) === ben!.toLowerCase() ? 2 : 1, 1004n, 1008n]);
  if (is(abis.pool, "totalsOf")) return answer(abis.pool, "totalsOf", [HANDLE, HANDLE]);
  if (is(acl, "isAllowedForDecryption")) return pad(data.slice(10) === NET.slice(2) ? "0x1" : "0x0"); // the totals are sealed, the net is not
  if (is(acl, "persistAllowed")) return pad(arg(1) === d.pool.toLowerCase() ? "0x1" : "0x0");
  if (is(abis.wrapper, "rate")) return pad(to === d.shares.toLowerCase() ? "0x64" : "0xe8d4a51000");
  // Ben made nothing private and 30 public; the others made 1,000 private.
  const who = arg(0);
  if (is(abis.wrapper, "publicIn")) return pad(who === ben!.toLowerCase() ? "0x0" : `0x${(1000n * 10n ** 18n).toString(16)}`);
  if (is(abis.wrapper, "publicOut"))
    return pad(who === ben!.toLowerCase() && to === d.dollars.toLowerCase() ? `0x${(30n * 10n ** 18n).toString(16)}` : "0x0");
  if (is(abis.erc20, "balanceOf")) return pad("0x0");
  if (is(abis.vToken, "exchangeRateCurrent")) return pad(`0x${(10n ** 18n).toString(16)}`);
  throw new Error(`unstubbed call ${data.slice(0, 10)} to ${to}`);
}

async function stubChain(page: Page, stub: Stub = {}) {
  const block = (s: EvidenceStep) => ({ blockNumber: `0x${s.block!.toString(16)}`, blockHash: `0x${"11".repeat(32)}`, transactionIndex: "0x0" });
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    const s = FIXTURE.steps.find((x) => x.tx === body.params?.[0]);
    const from = s && FIXTURE.wallets.find((w) => w.label === s.actor)!.address;
    let result: unknown;
    try {
      if (body.method === "eth_chainId") result = "0x61";
      else if (body.method === "eth_blockNumber") result = "0x7d0";
      else if (body.method === "eth_getTransactionByHash")
        result = s && !stub.missing?.includes(s.n)
          ? { hash: s.tx, from, to: target(s), ...block(s), input: "0x", nonce: "0x0", value: "0x0", gas: "0x1", gasPrice: "0x1", type: "0x0", v: "0x0", r: "0x0", s: "0x0" }
          : null;
      else if (body.method === "eth_getTransactionReceipt") {
        const logs = s?.kind === "settle" ? settleLogs(stub.net ?? 220_000_000n, stub.toVenus ?? stub.net ?? 220_000_000n) : [];
        result = s && !stub.missing?.includes(s.n)
          ? {
              transactionHash: s.tx, ...block(s), from, to: target(s), contractAddress: null, type: "0x0",
              status: s.expectStatus === "success" ? "0x1" : "0x0", logsBloom: `0x${"0".repeat(512)}`, gasUsed: "0x1",
              cumulativeGasUsed: "0x1", effectiveGasPrice: "0x1",
              logs: logs.map((log, i) => ({ ...log, ...block(s), transactionHash: s.tx, logIndex: `0x${i}`, removed: false })),
            }
          : null;
      } else if (body.method === "eth_call") result = call(body.params[0].to.toLowerCase(), body.params[0].data, stub);
      else if (body.method === "eth_getBalance") result = "0x0";
      else throw new Error(`unstubbed ${body.method}`);
    } catch (error) {
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, error: { code: -32000, message: String(error) } } });
    }
    return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result } });
  });
}

async function open(page: Page, stub: Stub = {}, path = "/#/replay/fixture-netted") {
  await page.addInitScript((runs) => sessionStorage.setItem("float.replayFixtures", runs), JSON.stringify([FIXTURE]));
  await stubChain(page, stub);
  await page.goto(path);
}

const sent = FIXTURE.steps.filter((s) => s.tx).length;
const step = (page: Page, n: number) => page.getByTestId("replay-step").nth(n - 1);
const shot = (page: Page, name: string) =>
  process.env.FLOAT_SHOTS ? page.screenshot({ path: `${process.env.FLOAT_SHOTS}/wp22-${name}.png`, fullPage: true }) : null;

test.describe("replay", () => {
  test.skip(LOCAL, "run files are chain 97; the site under test reads the local mock");

  test("replay fixtures are not run files and are not presented without the test hook", async ({ page }) => {
    // As written, the fixture is refused by the schema, so neither the site bundle nor verify:run can take it.
    expect(validateRun(FIXTURE)).toContain("simulated must be false");
    await page.goto("/");
    const watch = page.getByTestId("watch-replay");
    const recorded = await watch.isEnabled();
    if (recorded) await watch.click();
    else await page.goto("/#/replay");
    await expect(page.getByRole("heading", { name: recorded ? "A real round, start to finish" : "No round to replay" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/fixture/i);
    const runs = await page.getByTestId("replay-run").count();
    expect(runs > 0).toBe(recorded);
    await expect(page.getByTestId("replay-empty")).toHaveCount(runs ? 0 : 1);
    await shot(page, "no-runs");
  });

  test("replay: ticks when the RPC agrees, and the fixture label is on screen", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("replay-fixture-label")).toContainText("Fixture, not a real run");
    await expect(page.getByTestId("replay-run").filter({ hasText: FIXTURE.title })).toContainText("Fixture, not a real run");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Replay a test fixture");
    await expect(page.locator("main")).not.toContainText("The chain agrees");
    await expect(page.getByTestId("replay-step")).toHaveCount(FIXTURE.steps.length);
    await expect(page.getByTestId("replay-tick")).toHaveCount(sent);
    await expect(page.getByTestId("replay-failed")).toHaveCount(0);
    await expect(page.getByTestId("replay-not-rechecked")).toHaveCount(0);
    await expect(step(page, 6)).toContainText("there is no transaction to check");
    await expect(step(page, 7).getByTestId("replay-tick")).toContainText("Venus received exactly the decrypted net");
    await expect(step(page, 7)).toContainText("Net into Venus: 220.00 U");
    const card = step(page, 7).getByTestId("explorer-card");
    await expect(card.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
    await expect(card).toContainText("Fixture, not a real run");
    await expect(page.getByTestId("explorer-open-bscscan")).toHaveCount(0);
    await expect(page.locator("main a[href*='bscscan']")).toHaveCount(0);
    await expect(page.getByTestId("replay-tally")).toContainText(`${sent} agree with the test stub, 0 contradict`);
    await shot(page, "ticks");
  });

  test("replay: no receipt is not re-checked, never a failure", async ({ page }) => {
    await open(page, { missing: [8] });
    await expect(step(page, 8).getByTestId("replay-not-rechecked")).toContainText("no longer serves");
    await expect(page.getByTestId("replay-tick")).toHaveCount(sent - 1);
    await expect(page.getByTestId("replay-failed")).toHaveCount(0);
  });

  test("replay: a failure mark only where the receipt contradicts the file", async ({ page }) => {
    await open(page, { toVenus: 219_000_000n });
    await expect(step(page, 7).getByTestId("replay-failed")).toContainText("Venus received");
    await expect(page.getByTestId("replay-failed")).toHaveCount(1);
    await expect(page.getByTestId("replay-tick")).toHaveCount(sent - 1);
    await shot(page, "contradiction");
  });

  test("replay: the amounts we chose are behind a toggle and sum to the public net", async ({ page }) => {
    await open(page);
    await expect(page.getByTestId("disclosed-label")).toHaveCount(0);
    await expect(page.getByTestId("moved-vs-seen")).toHaveCount(0);
    await page.getByTestId("replay-disclosed-toggle").check();
    await expect(page.getByTestId("moved-vs-seen")).toContainText("300.00 U in, 80.00 U out, both sealed; Venus saw 220.00 U");
    await expect(step(page, 1)).toContainText("Put in: 200.00 U");
    await expect(step(page, 1).getByTestId("disclosed-label")).toContainText("amounts we chose (not readable on chain)");
    await expect(page.locator("main")).not.toContainText("moved between");
    await shot(page, "amounts");
  });

  test("replay: amounts that do not add up are said so", async ({ page }) => {
    await open(page, { net: 230_000_000n });
    await page.getByTestId("replay-disclosed-toggle").check();
    await expect(page.locator(".sums")).toContainText("These do not add up to the net Venus saw, 230.00 U");
    await expect(page.getByTestId("moved-vs-seen")).toHaveCount(0);
  });

  test("replay: observer view and technical panel", async ({ page }) => {
    await open(page);
    const observer = page.getByTestId("replay-observer");
    await page.getByTestId("replay-audit").locator(":scope > summary").click();
    await observer.getByRole("button").click();
    await expect(observer).toContainText("Ben (0x3333…3333) made nothing private and cashed out 30.00, so it was paid at least 30.00");
    await expect(observer).toContainText("Any member of round 2 knows");
    await expect(observer).not.toContainText("200.00");
    await expect(page.locator("main")).toContainText("Zama's key network decrypts only the difference");
    await expect(page.getByTestId("delta-table").locator("tr")).toHaveCount(5);
    await page.getByRole("button", { name: "Check that the totals are sealed" }).click();
    await expect(page.getByTestId("seal-proof")).toContainText("Round 2 join total: not publicly decryptable, readable by the pool contract, and by none of this run's wallets");
    await expect(page.getByTestId("seal-proof")).toContainText("Fixture, not a real run");
    await expect(page.getByTestId("seal-proof")).toContainText("Net: publicly decryptable");
    await shot(page, "observer");
  });

  test("replay: phone width and the capture layout", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await expect(page.getByTestId("replay-tick")).toHaveCount(sent);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, "phone");
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/?capture=1#/replay/fixture-netted");
    await expect(page.getByTestId("replay-tick")).toHaveCount(sent);
    for (const box of [".replay", ".fixture-banner", ".topbar"]) {
      const r = (await page.locator(box).boundingBox())!;
      expect(r.x + r.width, box).toBeLessThanOrEqual(1440);
    }
    await page.screenshot(process.env.FLOAT_SHOTS ? { path: `${process.env.FLOAT_SHOTS}/wp22-capture.png` } : {});
  });

  test("replay: the story ends in a button to the app, where a wallet is chosen", async ({ page }) => {
    await page.goto("/#/replay");
    const on = page.getByTestId("replay-try");
    await expect(on).toHaveText("Now try it with a guest wallet");
    await expect(on).toHaveClass("button"); // the primary one
    const [third, button] = [(await page.getByTestId("story-3").boundingBox())!, (await on.boundingBox())!];
    expect(button.y - (third.y + third.height), "directly under the third card").toBeLessThan(40);
    expect(button.y).toBeGreaterThan(third.y + third.height);
    await on.click();
    await expect(page.getByTestId("wallet-guest")).toBeVisible();
    expect(page.url()).toMatch(/#\/app$/);
  });

  test("replay: at most 2.2 screens, and nothing in the camera's corner", async ({ page }) => {
    await page.goto("/#/replay");
    await expect(page.getByTestId("replay-tally")).toContainText(/\d+ agree/, { timeout: 60_000 });
    await expect(page.getByTestId("replay-tally")).not.toContainText("still being fetched", { timeout: 60_000 });
    for (const [width, height] of [[1920, 1080], [1440, 900]] as const) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollHeight / innerHeight), `${width} x ${height}`).toBeLessThanOrEqual(2.2);
      if (width === 1920) expect(await inCorner(page)).toEqual([]);
    }
  });

  test("replay: that button does not name a guest wallet when none is there", async ({ page }) => {
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [] }));
    await page.goto("/#/replay");
    await expect(page.getByTestId("replay-try")).toHaveText("Now try it in the app");
  });

  test("replay: nor when no guest wallet has test BNB left", async ({ page }) => {
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      if (body?.method !== "eth_getBalance") return route.continue();
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: "0x0" } });
    });
    await page.goto("/#/replay");
    await expect(page.getByTestId("replay-try")).toHaveText("Now try it in the app");
  });

  // Every recorded run, against the real RPC.
  const RUNS = new URL("../../evidence/runs/", import.meta.url);
  for (const name of readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)))
    test(`replay: the real run ${name} is confirmed by the chain`, async ({ page }) => {
      const run: EvidenceRun = JSON.parse(readFileSync(new URL(`${name}.json`, RUNS), "utf8"));
      await page.goto(`/#/replay/${run.name}`);
      await expect(page.getByTestId("replay-tick")).toHaveCount(run.steps.filter((s) => s.tx).length, { timeout: 120_000 });
      await expect(page.getByTestId("replay-failed")).toHaveCount(0);
      await expect(page.getByTestId("replay-fixture-label")).toHaveCount(0);
      await shot(page, name);
      await expect(page.locator("main")).toContainText("0 contradict the file, 0 not re-checked");
      await picture(page, "Part C", `replay-${name}`, `Opens the recorded run ${name}; every transaction is fetched from the chain and compared`, [page.locator(".run-title"), page.getByText("recorded transactions:")]);
    });
});
