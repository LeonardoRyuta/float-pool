// demo:stage and the house keeper against a local mock chain started here (lib.ts).
//   KEEPER_ROUNDS=20 node --import tsx --test --test-name-pattern keeper scripts/test/stage.test.ts   the long run
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { abis, formatDollars, HOUSE_RANGES, readRound, type Address, type Hash } from "@float/core";
import { createWalletClient, decodeFunctionData, http, parseAbi, parseEther, toHex, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { GAS } from "../lib/gas.js";
import { dev, mockChain, ROOT } from "./lib.js";

/** A pass-through to the mock chain that writes down every method asked of it. */
async function recording(url: string) {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", async () => {
      for (const call of [JSON.parse(body)].flat() as { method: string }[]) asked.push(call.method);
      const answer = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body });
      res.setHeader("content-type", "application/json");
      res.end(await answer.text());
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, asked, close: () => server.close() };
}

// First in this file: the keeper tests below leave lines in the keeper's log, and a take refuses to start beside a keeper.
test("film: the whole take from a clean chain; a stranger stops it; a dry run sends nothing", { timeout: 900_000 }, async (t) => {
  const { d, pc, rpc, act, run, keys } = await mockChain(t);
  const proxy = await recording(pc.transport.url as string);
  const runFile = join(ROOT, "out/local-mock/runs/film-01.json");
  const kept = existsSync(runFile) ? readFileSync(runFile) : null;
  t.after(() => (proxy.close(), kept ? writeFileSync(runFile, kept) : rmSync(runFile, { force: true })));

  const step = async (code: number, ...args: string[]) => {
    const got = await run(["scripts/film-stage.ts", ...args]);
    assert.equal(got.code, code, `${args.join(" ")}:\n${got.text}`);
    return got.text;
  };
  /** The same step without --send: exit code as expected, nothing signed to the chain, no key or file written. */
  const dry = async (code: number, ...args: string[]) => {
    const files = () => readdirSync(keys, { recursive: true }).map(String).sort().map((f) => (f.endsWith(".json") ? `${f}:${readFileSync(join(keys, f), "utf8")}` : f));
    const before = files();
    const from = proxy.asked.length;
    const got = await run(["scripts/film-stage.ts", ...args], { FLOAT_LOCAL_RPC: proxy.url });
    assert.equal(got.code, code, `${args.join(" ")}:\n${got.text}`);
    const asked = proxy.asked.slice(from);
    assert.ok(asked.includes("eth_chainId"), "the dry run really went through the recording proxy");
    assert.deepEqual(asked.filter((m) => /^eth_(send|signTransaction)|^personal_|setBalance|impersonate/.test(m)), [], args.join(" "));
    assert.deepEqual(files(), before, `${args.join(" ")} wrote something`);
    return got.text;
  };

  assert.match(await dry(0, "rehearsal"), /dry run/);
  assert.match(await step(0, "rehearsal", "--send"), /stand-in cast ready: round 1 settled, the open round is 2/);
  const key = (name: string) => privateKeyToAccount(readFileSync(join(keys, `${name}.key`), "utf8").trim() as Hex);
  const [ana, cy, dee] = [key("cast-8/ana"), key("cast-8/cy"), key("cast-8/dee")];
  const nonces = () => Promise.all([ana, cy, dee, dev(6)].map((a) => pc.getTransactionCount({ address: a.address })));
  const at = await nonces();

  const checked = await dry(0, "check");
  assert.match(checked, /open round 2: 0 member[\s\S]*no Ben yet[\s\S]*Ana +in the pool +240\.00[\s\S]*ready for a take/);
  assert.match(await dry(0, "fund"), /a new Ben would be made[\s\S]*dry run: nothing sent, nothing written/);
  assert.match(await dry(1, "joins"), /no take on this pool yet/);
  assert.deepEqual(await nonces(), at, "nothing was sent by any of the dry runs");

  assert.match(await step(0, "fund", "--send"), /take 1: a new Ben[\s\S]*200, 60, 40 in and 80 out in round 2/);
  const film = JSON.parse(readFileSync(join(keys, "film-31337.json"), "utf8"));
  const ben = key(film.keys.ben);
  assert.deepEqual(Object.values(film.labels as Record<string, { label: string }>).map((l) => l.label), ["Ana", "Ben", "Cy", "Dee"]);
  assert.ok(!JSON.stringify(film).includes(readFileSync(join(keys, `${film.keys.ben}.key`), "utf8").trim().slice(2)), "no key in the staging data");

  // Somebody else joins the round: nothing of ours follows him in.
  const stranger = await act(dev(2));
  await stranger.addToPool(5_000_000n);
  const before = await nonces();
  assert.match(await step(1, "joins", "--send"), new RegExp(`STOP: round 2 holds a wallet we do not know \\(${dev(2).address}\\)`, "i"));
  assert.deepEqual(await nonces(), before);
  await stranger.withdrawPending();

  // Shot 1 by hand: Ana pays Ben 80 from the pool.
  const asAna = await act(ana);
  await asAna.pay(ben.address, 80_000_000n);
  assert.match(await dry(0, "joins"), /Cy joins 60[\s\S]*Dee joins 40[\s\S]*Ana joins 200[\s\S]*dry run/);
  assert.match(await step(0, "joins", "--send"), /Ana: joined 200/);
  assert.match(await step(0, "joins", "--send"), /Ana is already in round 2/, "a second run sends nothing twice");
  assert.match(await step(1, "members"), /round 2 is missing Ben/);
  const asBen = await act(ben);
  await asBen.leave("all");
  assert.match(await step(0, "members"), /exactly Ana, Cy and Dee putting in and Ben taking out/);

  await stranger.addToPool(5_000_000n);
  assert.match(await step(1, "members"), /STOP: round 2 holds a wallet we do not know/);
  await stranger.withdrawPending();
  await step(0, "members");

  // Ben closes; his wallet settles and pays all four out. Then he cashes out part.
  await asBen.finishRound();
  const round = await readRound(pc, d, 2);
  assert.equal(round.state, "settled");
  assert.ok(round.netSupply! > 219_900_000n && round.netSupply! < 220_100_000n, `Venus saw ${formatDollars(round.netSupply!)}`);
  const { requestId } = await asBen.cashOutRequest(30_000_000n);
  assert.equal((await asBen.cashOutFinalize(requestId)).dollarUnits, 30_000_000n);

  const record = await run(["scripts/record-film.ts", "--write"]);
  assert.equal(record.code, 0, record.text);
  const written = JSON.parse(readFileSync(runFile, "utf8"));
  assert.equal(written.simulated, true, "a mock run is marked as such");
  assert.deepEqual(written.steps.map((s: { kind: string }) => s.kind), ["pay", "join", "join", "join", "leave", "close", "settle", "claim", "claim", "claim", "claim", "cashOutRequest", "cashOutFinalize"]);
  assert.deepEqual(written.wallets.map((w: { label: string }) => w.label), ["Ana", "Ben", "Cy", "Dee"]);

  // The take's Ben is used: the next fund makes another.
  assert.match(await dry(0, "fund"), /take 2: a new Ben would be made/);

  // close-47 on a stuck round of three: only with its flag, and only with --send.
  for (const i of [3, 4, 5]) await (await act(dev(i))).addToPool(5_000_000n);
  await rpc("evm_mine", []);
  assert.match(await step(1, "joins", "--send"), /STOP: round 3 holds/);
  assert.match(await dry(1, "close-47", "--round", "3"), /needs its own flag, --close-47/);
  await step(1, "close-47", "--send", "--round", "3");
  assert.match(await dry(0, "close-47", "--close-47", "--round", "3"), /dry run: nothing sent/);
  assert.match(await step(0, "close-47", "--close-47", "--send", "--round", "3"), /round 3 finished; the open round is 4/);
  assert.match(await step(0, "close-47", "--close-47", "--send", "--round", "3"), /it is finished: nothing to do/);

  // A take that stops between the joins and the close: Ana has paid its Ben, the three are in, and `fund` will not go on.
  await step(0, "fund", "--send");
  const second = key(JSON.parse(readFileSync(join(keys, "film-31337.json"), "utf8")).keys.ben);
  await asAna.pay(second.address, 80_000_000n);
  await step(0, "joins", "--send");
  await stranger.addToPool(5_000_000n);
  assert.match(await step(1, "fund", "--send"), /STOP/);
  const members = async (id: number) => (await readRound(pc, d, id)).members.map((m) => m.toLowerCase());
  assert.match(await dry(0, "clear"), /Cy takes back[\s\S]*Dee takes back[\s\S]*dry run: nothing sent/);
  assert.equal((await members(4)).length, 4, "the dry run left all four in");
  assert.match(await step(0, "clear", "--send"), /cleared: nothing of the take waits/);
  assert.deepEqual(await members(4), [dev(2).address.toLowerCase()], "only the stranger is left");
  assert.match(await step(0, "clear", "--send"), /nothing to clear/);
  await stranger.withdrawPending();
  assert.match(await step(0, "fund", "--send"), /take 3: a new Ben/);

  // Stopped a step later, the round closed and never settled: clear finishes it.
  await step(0, "joins", "--send");
  await (await act(dev(6))).close();
  assert.match(await dry(0, "clear"), /round 4 is closed and Ana, Cy, Dee are not paid out/);
  assert.match(await step(0, "clear", "--send"), /cleared/);
  assert.equal((await readRound(pc, d, 4)).state, "settled");
  assert.match(await step(0, "check"), /open round 5: 0 member[\s\S]*ready for a take/);
});

/**
 * A stand-in for the redesigned pages (R10 builds the real ones): the routes and test ids the capture presses, nothing
 * else. Its "Pay" is paid for real by the test. It offers "Use 40.00", which is what the app offers for 80 typed.
 */
async function standInSite(pay: () => Promise<unknown>) {
  const seen = { pay: 0, confirm: 0, toast: "" };
  const page = `<!doctype html><meta charset="utf-8"><body style="margin:0;font:32px sans-serif"><main style="width:900px;padding:360px 40px"></main><script>
  const main = document.querySelector("main");
  const q = (id) => document.querySelector('[data-testid="' + id + '"]');
  const id = (name, inner, tag = "div") => "<" + tag + ' data-testid="' + name + '">' + inner + "</" + tag + ">";
  async function render() {
    const route = location.hash.slice(1).split("?")[0];
    if (route === "/pay") {
      main.innerHTML = "<div>" + id("show-balance", "Show my balance", "button") + "</div>" + '<input data-testid="pay-to"><input data-testid="pay-amount">' + id("pay", "Pay", "button") + "<p></p>";
      // It opens for two seconds, under the webcam: a shot must not begin before it is open.
      q("show-balance").onclick = () => {
        const all = main.querySelector("div");
        all.innerHTML = '<span data-state="decrypting" style="position:fixed;right:40px;top:40px">decrypting</span>';
        setTimeout(() => (all.innerHTML = '<b data-money="mine">240.00</b>'), 2000);
      };
      q("pay").onclick = async () => { await fetch("/do/pay", { method: "POST" }); main.querySelector("p:last-child").innerHTML = id("sent-amount", "80.00"); };
    } else if (route === "/received") main.innerHTML = id("received-amount", '<b data-money="mine">80.00</b>');
    else if (route.startsWith("/tx/")) {
      main.innerHTML = id("who-can-open", "Who can open this?", "button") + "<div></div>";
      q("who-can-open").onclick = () => (main.querySelector("div").innerHTML = id("who-anyone", "Anyone: no"));
      // Drawn under the webcam for one second in the middle of a shot, and gone before its end.
      const toast = (await (await fetch("/do/toast")).json()).toast;
      if (toast)
        setTimeout(() => { const t = document.createElement("div"); t.innerHTML = toast; t.style.cssText = "position:fixed;right:40px;top:40px"; document.body.append(t); setTimeout(() => t.remove(), 1000); }, 6000);
    } else if (route === "/cash-out") {
      main.innerHTML = '<b data-money="mine">80.00</b><input data-testid="cash-out-amount"><div></div>';
      q("cash-out-amount").oninput = () => {
        main.querySelector("div").innerHTML = id("reveal-warning", "<button>Use 40.00</button>") + id("cash-out-confirm", "Cash out", "button");
        q("cash-out-confirm").onclick = () => fetch("/do/confirm", { method: "POST" });
      };
    }
  }
  addEventListener("hashchange", render);
  render();
  </script>`;
  const server = createServer(async (req, res) => {
    if (req.url === "/do/pay") (seen.pay++, await pay());
    if (req.url === "/do/confirm") seen.confirm++;
    res.setHeader("content-type", req.url === "/do/toast" ? "application/json" : "text/html");
    res.end(req.url === "/do/toast" ? JSON.stringify({ toast: seen.toast }) : page);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/`, seen, close: () => (server.closeAllConnections(), server.close()) };
}

/** The recorder needs ffmpeg and Playwright's browser. CI's unit job has neither, so there this test says it was skipped. */
async function cannotRecord(): Promise<string | false> {
  if (spawnSync("ffmpeg", ["-version"]).status !== 0) return "no ffmpeg on the PATH";
  const { chromium } = createRequire(join(ROOT, "e2e/package.json"))("@playwright/test");
  return existsSync(chromium.executablePath()) ? false : "Playwright's browser is not installed";
}

test("film: a capture that stops half way keeps its shots and takes them up again; the corner; the cash-out figure", { skip: await cannotRecord(), timeout: 900_000 }, async (t) => {
  const { d, pc, act, run, keys } = await mockChain(t);
  const out = mkdtempSync(join(tmpdir(), "float-capture-"));
  const key = (name: string) => privateKeyToAccount(readFileSync(join(keys, `${name}.key`), "utf8").trim() as Hex);
  const step = async (...args: string[]) => {
    const got = await run(["scripts/film-stage.ts", ...args]);
    assert.equal(got.code, 0, `${args.join(" ")}:\n${got.text}`);
  };
  await step("rehearsal", "--send");
  await step("fund", "--send");
  const film = () => JSON.parse(readFileSync(join(keys, "film-31337.json"), "utf8"));
  const ana = key("cast-8/ana");
  let payee = key(film().keys.ben).address;
  const site = await standInSite(async () => (await act(ana)).pay(payee, 80_000_000n));
  t.after(() => (site.close(), rmSync(out, { recursive: true, force: true })));
  const capture = (args: string[], more: NodeJS.ProcessEnv = {}) => run(["scripts/capture.ts", "--out", out, ...args], { FLOAT_SITE_URL: site.url, ...more });
  type Written = { payment: string; shots: { shot: number; failed?: boolean; notes: string[] }[] };
  const written = () => JSON.parse(readFileSync(join(out, "shots.json"), "utf8")) as Written;
  const state = () => written().shots.map((s) => `${s.shot}${s.failed ? " failed" : ""}`);

  // The payment is made, and then something fails off camera: the shot that is missing for it is marked.
  const between = await capture([], { FLOAT_FILM_FAIL_WAIT: "2" });
  assert.equal(between.code, 1, between.text);
  assert.match(between.text, /the payment: a failure staged by a test/);
  assert.deepEqual(state(), ["1", "2 failed"]);
  rmSync(out, { recursive: true }); // a new take, into a new folder
  await step("fund", "--send");
  payee = key(film().keys.ben).address;

  // The whole run stops in shot 3, after Ana's payment is on the chain.
  const stopped = await capture([], { FLOAT_FILM_FAIL_SHOT: "3" });
  assert.equal(stopped.code, 1, stopped.text);
  assert.match(stopped.text, /shot 3 .*a failure staged by a test[\s\S]*listed in shots\.json/);
  assert.equal(site.seen.pay, 2);
  assert.deepEqual(state(), ["1", "2", "3 failed"]);
  assert.match(written().payment, /^0x[0-9a-f]{64}$/);
  assert.ok(existsSync(join(out, "shot-1.mp4")) && existsSync(join(out, "shot-2.mp4")));

  const again = await capture(["--shot", "3"]);
  assert.equal(again.code, 0, again.text);
  assert.deepEqual(state(), ["1", "2", "3"]);
  assert.equal(site.seen.pay, 2, "nothing was sent again");

  // An icon has no word in it, and its tag is written in small letters.
  site.seen.toast = '<svg width="40" height="40"><circle cx="20" cy="20" r="18" fill="black"/></svg>';
  const icon = await capture(["--shot", "3"]);
  assert.equal(icon.code, 1, icon.text);
  assert.match(icon.text, /drawn where the face cam goes at \d+\.\d s: svg/);
  site.seen.toast = "Saved";
  const toasted = await capture(["--shot", "3"]);
  assert.equal(toasted.code, 1, toasted.text);
  assert.match(toasted.text, /drawn where the face cam goes at \d+\.\d s: Saved/);
  assert.deepEqual(state(), ["1", "2", "3 failed"]);
  site.seen.toast = "";
  const ben = key(film().keys.ben);

  // The round is played through by hand, so that shot 6 has something to cash out. The app would offer 40, not 30.
  assert.match((await capture(["--shot", "6,7"])).text, /round \d+ is not settled/);
  await step("joins", "--send");
  const asBen = await act(ben);
  await asBen.leave("all");
  await asBen.finishRound();
  assert.equal((await readRound(pc, d, 2)).state, "settled");
  const short = await capture(["--shot", "6,7"]);
  assert.equal(short.code, 1, short.text);
  assert.match(short.text, /the warning offers "Use 40\.00", the script says 30\.00\. Nothing was cashed out[\s\S]*--cash-out 40/);
  assert.equal(site.seen.confirm, 0, "nothing was confirmed");
  assert.deepEqual(state(), ["1", "2", "3 failed", "6 failed"]);
});

test("demo:stage --fresh stages right after a rescued round", { timeout: 600_000 }, async (t) => {
  const { d, pc, rpc, act: actAs, run } = await mockChain(t);

  // A round of three is closed, nobody settles it, and after the deadline everyone is rescued.
  const members = [];
  for (const i of [1, 2, 3]) {
    const act = await actAs(dev(i));
    await act.addToPool(10_000_000n);
    members.push({ act, address: dev(i).address });
  }
  await members[0]!.act.close();
  await rpc("evm_increaseTime", [d.rescueDelay]);
  await rpc("evm_mine", []);
  for (const m of members) await members[0]!.act.rescue(1, m.address);
  const rescued = await readRound(pc, d, 1);
  assert.deepEqual([rescued.state, rescued.rescued], ["closed", true]);

  const { code, text } = await run(["scripts/demo-stage.ts", "--fresh"]);
  assert.equal(code, 0, text);
  assert.match(text, /staged\. Run/);
  const open = Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }));
  assert.equal((await readRound(pc, d, open - 1)).state, "settled", "the staged round");
  assert.equal((await readRound(pc, d, open)).members.length, 2, "Cy and Dee wait in the next one");
  assert.match(text, /cy: joined 60 .*\n.*dee: joined 40 /);

  // The line to paste signs the app in as the wallet it names, with the staged names and amounts.
  const line = /as Ana:\n(.*)/.exec(text)?.[1] ?? "";
  const stored: Record<string, string> = {};
  new Function("sessionStorage", line)({ setItem: (k: string, v: string) => (stored[k] = v) });
  const ana = privateKeyToAccount(stored["float.testKey"] as Hex).address;
  assert.equal(JSON.parse(stored["float.cast"]!).labels[ana].label, "Ana");

  // capture says at once what is missing (the cast of its take), instead of waiting for it in a shot.
  const started = Date.now();
  const capture = await run(["scripts/capture.ts"]);
  assert.equal(capture.code, 1, capture.text);
  assert.match(capture.text, /capture cannot start, missing:[\s\S]*cast-8\/ana\.key[\s\S]*film-stage\.ts rehearsal[\s\S]*Nothing sent/);
  assert.ok(Date.now() - started < 120_000, "it did not wait");

  // A dry run of rate:log writes nothing, a real one does.
  const log = join(ROOT, "out/local-mock/rate-log.jsonl");
  const kept = existsSync(log) ? readFileSync(log) : null;
  t.after(() => (kept ? writeFileSync(log, kept) : rmSync(log, { force: true })));
  const size = () => (existsSync(log) ? readFileSync(log).length : 0);
  const at = size();
  const dry = await run(["scripts/rate-log.ts", "--dry-run"]);
  assert.equal(dry.code, 0, dry.text);
  assert.match(dry.text, /nothing written/);
  assert.equal(size(), at);
  assert.equal((await run(["scripts/rate-log.ts"])).code, 0);
  assert.ok(size() > at);
});

const ROUNDS = Number(process.env.KEEPER_ROUNDS || 3);

test(`keeper: ${ROUNDS} rounds with one visitor each are netted, paid and refuelled; empty, it exits 2`, async (t) => {
  // No clock over the whole: starting a program takes from two seconds to two minutes, by the disk. Each wait and each run has its own.
  const RUN = 180_000;
  const { d, pc, rpc, act, run, keys, env } = await mockChain(t);
  const [house1, house2, keeper, deployer] = [dev(8), dev(9), dev(7), dev(6)];
  const HOUSE = [house1, house2];
  const isHouse = (a: string) => HOUSE.some((h) => h.address.toLowerCase() === a.toLowerCase());
  const set = (a: Address, wei: bigint) => rpc("hardhat_setBalance", [a, toHex(wei)]);
  for (const w of [keeper, ...HOUSE]) await set(w.address, 0n); // the first pass has to fill them
  await set(deployer.address, parseEther("50"));

  // Somebody of the staged cast sits in the last round: a wallet of ours is never paid the demo payment.
  const anaKey = generatePrivateKey();
  writeFileSync(join(keys, "cast-ana.key"), anaKey);
  writeFileSync(join(keys, "stage-31337.json"), JSON.stringify({ chainId: 31337, pool: d.pool, cast: 1, keys: { ana: "cast-ana" }, labels: {}, disclosed: {} }));

  const child = spawn(process.execPath, ["--import", "tsx", "keeper/index.ts", "--loop", "--house", "--pay-visitors"], { cwd: ROOT, env: { ...env, ROUND_MIN_SECONDS: "1" } });
  t.after(() => void child.kill());
  let text = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (c) => (text += c));
  type Line = { event: string; round?: number; tx?: Hash; to?: Address; wallet?: string; wei?: string };
  const lines = () => text.split("\n").filter((l) => l.startsWith("{") && l.endsWith("}")).map((l) => JSON.parse(l) as Line);
  const pool = <T>(functionName: string, args: readonly unknown[] = []) => pc.readContract({ address: d.pool, abi: abis.pool, functionName, args } as never) as Promise<T>;
  const kind = async (round: number, a: Address) => (await pool<readonly [number, bigint, bigint]>("memberInfo", [BigInt(round), a]))[0];
  const until = async (what: string, done: () => Promise<boolean>, within = 80_000) => {
    for (const started = Date.now(); !(await done()); await new Promise((r) => setTimeout(r, 300))) {
      assert.equal(child.exitCode, null, `the keeper stopped while waiting for: ${what}\n${text.slice(-3000)}`);
      assert.ok(Date.now() - started < within, `${what}: not within ${within / 1000} s\n${text.slice(-3000)}`);
    }
  };

  await until("the keeper is at work", async () => text.includes('"event":"pass start"'), RUN);
  const houseActs = await Promise.all(HOUSE.map(act));
  const secondTimer = privateKeyToAccount(generatePrivateKey());
  const received = async (a: Address) => Number(await pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "receivedCount", args: [a] }));
  const firstBlock = await pc.getBlockNumber();
  for (let n = 1; n <= ROUNDS; n++) {
    let round = 0;
    await until("one house wallet joins and the other leaves", async () => {
      round = Number(await pool<bigint>("currentRound"));
      const kinds = await Promise.all(HOUSE.map((h) => kind(round, h.address)));
      return kinds.includes(1) && kinds.includes(2);
    });
    // The same visitor in rounds 1 and 2, Ana in the last, a new one in between.
    const cast = n === ROUNDS && n > 2;
    const visitor = n <= 2 ? secondTimer : cast ? privateKeyToAccount(anaKey) : privateKeyToAccount(generatePrivateKey());
    await set(visitor.address, parseEther("1"));
    const a = await act(visitor);
    if (n !== 2) await a.getTestDollars();
    const amount = 100_000_000n + BigInt(n) * 1_010_000n;
    await a.addToPool(amount);
    await until(`round ${round} settled and claimed`, async () => {
      if ((await readRound(pc, d, round)).state !== "settled") return false;
      return (await pool<readonly [number, bigint, bigint]>("memberInfo", [BigInt(round), visitor.address]))[2] > 0n;
    });
    const r = await readRound(pc, d, round);
    assert.equal(r.members.length, 3, "two house wallets and the visitor");
    assert.equal(await kind(round, visitor.address), 1);

    // The two totals, opened with our own keys. Nobody else can read them, and the keeper's log does not say them.
    const moved = async (event: string) => {
      const line = lines().find((l) => l.event === event && l.round === round)!;
      return houseActs[line.wallet === "house1" ? 0 : 1]!.transferAmount(line.tx!);
    };
    const joins = amount + (await moved("house join"));
    const exits = ((await moved("house leave")) * r.dollarsPerShare!) / 1_000_000_000n;
    const net = r.netSupply! > 0n ? r.netSupply! : -((r.netRedeem! * r.dollarsPerShare!) / 1_000_000_000n);
    const size = net < 0n ? -net : net;
    console.log(`round ${round}: ${formatDollars(joins)} in, ${formatDollars(exits)} out; Venus saw ${formatDollars(size)} ${net < 0n ? "out" : "in"}`);
    assert.ok(joins > amount && exits >= HOUSE_RANGES.leaveMin - 10_000n, "both sides hold money");
    assert.ok(size !== joins && size !== exits, "the net is neither total");
    assert.ok(joins - exits - net <= 10n && net - (joins - exits) <= 10n, "and it is their difference");

    if (cast) continue;
    await until("the visitor was paid", async () => (await received(visitor.address)) > 0);
    const got = (await a.lastReceived())!;
    assert.ok(isHouse(got.from), "by a house wallet");
    assert.ok(got.dollarValueUnits >= 1_990_000n && got.dollarValueUnits <= 6_010_000n, formatDollars(got.dollarValueUnits));
  }
  const last = Number(await pool<bigint>("currentRound"));
  await until("the keeper looked at the last round and seated the next", async () => (await Promise.all(HOUSE.map((h) => kind(last, h.address)))).every((k) => k !== 0));
  assert.equal(await received(secondTimer.address), 1, "one demo payment a day, though the visitor came twice");
  if (ROUNDS > 2) assert.equal(await received(privateKeyToAccount(anaKey).address), 0, "a wallet of our cast is not paid");
  for (const l of lines()) assert.ok(!("dollarUnits" in l), `the log gives an amount of ours away: ${JSON.stringify(l)}`);
  const refills = lines().filter((l) => l.event === "top-up");
  assert.ok(refills.length >= 3, "the empty wallets were filled");
  assert.deepEqual(lines().filter((l) => l.event === "error"), []);
  child.kill();
  await report(firstBlock, refills.length);

  // Nothing left to refill from. The keeper says so, exits 2, and `pnpm health` can read it.
  const status = () => JSON.parse(readFileSync(join(keys, "keeper-status-31337.json"), "utf8")) as { state: string; line: string };
  assert.equal(status().state, "ok");
  await set(deployer.address, 0n);
  await set(keeper.address, 0n);
  const drained = await run(["keeper/index.ts", "--once", "--house"], {}, RUN);
  assert.equal(drained.code, 2, drained.text);
  assert.match(drained.text, /KEEPER STOPPED on chain 31337: Out of gas: keeper cannot pay for one more round/);
  assert.equal(status().state, "stopped");
  const health = await run(["scripts/health.ts", "deployer"], {}, RUN);
  assert.equal(health.code, 1, health.text);
  assert.match(health.text, /keeper on this machine: stopped/);

  // Money in the funding wallet, but the day's cap is used up: the same.
  await set(deployer.address, parseEther("50"));
  const capped = await run(["keeper/index.ts", "--loop", "--house"], { KEEPER_TOPUP_DAILY_CAP: "0.000001" }, RUN);
  assert.equal(capped.code, 2, capped.text);
  assert.match(capped.text, /daily top-up cap of 0\.000001 test BNB is used up/);

  // Only a house wallet is empty: said loudly, but the keeper goes on and finishes the round that waits.
  await set(keeper.address, parseEther("5"));
  await set(house1.address, 0n);
  const waiting = Number(await pool<bigint>("currentRound"));
  const filler = await act(dev(2));
  await filler.getTestDollars();
  await filler.addToPool(10_000_000n);
  assert.equal((await readRound(pc, d, waiting)).members.length, 3);
  const houseless = await run(["keeper/index.ts", "--once", "--house"], { KEEPER_TOPUP_DAILY_CAP: "0.000001", ROUND_MIN_SECONDS: "1" }, RUN);
  assert.equal(houseless.code, 0, houseless.text);
  assert.match(houseless.text, /OUT OF GAS.*house1 cannot pay.*Rounds are still closed, settled and paid out/);
  assert.equal((await readRound(pc, d, waiting)).state, "settled");
  assert.equal(status().state, "low");

  /** What our three wallets sent, by function, for docs/NUMBERS.md. */
  async function report(from: bigint, topUps: number) {
    const names: Record<string, string> = { [keeper.address]: "keeper", [house1.address]: "house", [house2.address]: "house" };
    const count: Record<string, { n: number; gas: bigint }> = {};
    for (let b = from; b <= (await pc.getBlockNumber()); b++)
      for (const tx of (await pc.getBlock({ blockNumber: b, includeTransactions: true })).transactions) {
        const who = Object.entries(names).find(([a]) => a.toLowerCase() === tx.from.toLowerCase())?.[1];
        if (!who || !tx.to) continue;
        const to = tx.to.toLowerCase();
        const abi = to === d.pool.toLowerCase() ? abis.pool : to === d.underlying.toLowerCase() ? [...abis.erc20, ...abis.testDollar] : abis.wrapper;
        const what = tx.input === "0x" ? "transfer" : decodeFunctionData({ abi, data: tx.input as Hex } as never).functionName as string;
        const side = what === "confidentialTransferAndCall" ? (to === d.shares.toLowerCase() ? "leave" : "join") : what === "confidentialTransfer" ? "pay" : what;
        const entry = (count[`${who} ${side}`] ??= { n: 0, gas: 0n });
        entry.n++;
        entry.gas += (await pc.getTransactionReceipt({ hash: tx.hash })).gasUsed;
      }
    let expected = 0;
    for (const [k, v] of Object.entries(count)) {
      const each = GAS[k.split(" ")[1] as keyof typeof GAS] ?? 0;
      expected += v.n * each;
      console.log(`${k.padEnd(20)} ${String(v.n).padStart(4)} times, mock gas ${v.gas / BigInt(v.n)} each, GAS.md ${each}`);
    }
    console.log(`${ROUNDS} visitor rounds, ${topUps} top-ups; at the figures of contracts/GAS.md ${Math.round(expected / ROUNDS)} gas a visitor round, first rounds included`);
  }
});

test("keeper: a guest can pay at once from a sealed balance of ours; ROUND_MIN_MEMBERS=4 leaves a round of three open", { timeout: 240_000 }, async (t) => {
  const { d, pc, rpc, act, keys, env } = await mockChain(t);
  const guestKey = generatePrivateKey();
  const guest = privateKeyToAccount(guestKey);
  mkdirSync(join(keys, "guests"), { recursive: true });
  writeFileSync(join(keys, "guests", "guest-wallets.json"), JSON.stringify([{ address: guest.address, privateKey: guestKey, label: "Guest 1" }]));
  const child = spawn(process.execPath, ["--import", "tsx", "keeper/index.ts", "--loop", "--house", "--guests"], { cwd: ROOT, env: { ...env, ROUND_MIN_SECONDS: "1", ROUND_MIN_MEMBERS: "4" } });
  t.after(() => void child.kill());
  let text = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (c) => (text += c));
  const until = async (what: string, done: () => Promise<boolean>) => {
    for (const started = Date.now(); !(await done()); await new Promise((r) => setTimeout(r, 300)))
      assert.ok(child.exitCode === null && Date.now() - started < 90_000, `${what}\n${text.slice(-3000)}`);
  };
  const passes = () => text.split("\n").filter((l) => l.includes('"event":"pass"')).length;

  await until("the guest has a pool balance", async () => text.includes('"event":"guest pool balance"'));
  await rpc("hardhat_setBalance", [guest.address, toHex(parseEther("1"))]);
  const asGuest = await act(guest);
  const has = (await asGuest.balances()).poolBalanceDollarUnits;
  assert.ok(has >= 49_990_000n && has <= 50_000_000n, formatDollars(has));
  await asGuest.pay(dev(5).address, 20_000_000n); // without joining any round first
  assert.ok(!text.split("\n").some((l) => l.includes("guest pool balance") && l.includes("Units")), "the log does not say the amount");

  // Three are enough for the pool, not for this keeper; the fourth is.
  const open = Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }));
  await until("the house is seated", async () => (await readRound(pc, d, open)).members.length === 2);
  await (await act(dev(1))).addToPool(10_000_000n);
  const at = passes();
  await until("three more passes", async () => passes() >= at + 3);
  const three = await readRound(pc, d, open);
  assert.deepEqual([three.state, three.members.length], ["open", 3]);
  await (await act(dev(2))).addToPool(10_000_000n);
  await until("four are closed and settled", async () => (await readRound(pc, d, open)).state === "settled");
  assert.equal(text.split("\n").filter((l) => l.includes('"event":"guest pool balance"')).length, 1, "30 U left is not low");
});

test("keeper: a refused settlement is no failure of the keeper; four rounds later it still rescues that round", { timeout: 300_000 }, async (t) => {
  const { d, pc, rpc, act, run } = await mockChain(t);
  const members = [dev(0), dev(1), dev(2)];
  const wc = createWalletClient({ account: dev(3), chain: hardhat, transport: http(pc.transport.url as string) });
  const venus = async (code: bigint) =>
    pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: d.vToken, abi: parseAbi(["function setFailCode(uint256)"]), functionName: "setFailCode", args: [code] }) });
  const current = async () => Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }));
  const join = async (units: bigint) => {
    for (const m of members) await (await act(m)).addToPool(units);
  };
  const once = () => run(["keeper/index.ts", "--once", "--no-house"], { ROUND_MIN_SECONDS: "1" });

  const stuck = await current();
  await join(20_000_000n);
  const keeper = await act(dev(4));
  await keeper.close();
  await venus(1n); // Venus returns an error code instead of taking the deposit, as with a full supply cap
  const refused = await once();
  assert.equal(refused.code, 0, refused.text);
  assert.match(refused.text, /"event":"settle refused; it can be rescued after its deadline","round":\d+,"reason":"VenusError"/);
  assert.doesNotMatch(refused.text, /"event":"error"/);
  assert.equal((await readRound(pc, d, stuck)).state, "closed");

  await venus(0n);
  // Hold the old round back while four others pass it: its own settlement would work again now.
  for (let n = 0; n < 4; n++) {
    await join(10_000_000n);
    const id = await current();
    await keeper.close();
    await keeper.settle(id, await keeper.decryptNet(id));
    for (const m of members) await keeper.claim(id, m.address);
  }
  assert.ok((await current()) - stuck > 4, "out of the last three rounds");
  await rpc("evm_increaseTime", [3_700]);
  await rpc("evm_mine", []);
  const rescued = await once();
  assert.equal(rescued.code, 0, rescued.text);
  assert.equal((await readRound(pc, d, stuck)).rescued, true);
});
