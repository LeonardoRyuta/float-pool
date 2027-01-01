// The film tools without a chain: the amounts, who belongs in the round, the staging data, the files of a shot, and what
// the three scripts say on the testnet when they have no keys (a fake RPC writes down every question).
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { disclosedKey, type Address } from "@float/core";
import { cornerOf, ffmpeg, inOrder, judgeRound, joinShots, lateness, recordingOf, seconds, shortfalls, shotFile, stagingData, takesLeft, type Balances } from "../lib/film.js";

const ROOT = resolve(import.meta.dirname, "../..");
const at = (n: number) => `0x${String(n).repeat(40)}` as Address;
const U = 1_000_000n;
const has = (pool: bigint, sealed: bigint): Balances => ({ pool: pool * U, private: sealed * U });

test("a take needs Ana 80 in the pool and 200 private, Cy 60, Dee 40; each shortfall is named", () => {
  const enough = { ana: has(240n, 600n), cy: has(0n, 940n), dee: has(0n, 960n) };
  assert.deepEqual(shortfalls(enough), []);
  assert.equal(takesLeft(enough), 3);
  const short = shortfalls({ ana: has(79n, 199n), cy: has(500n, 59n), dee: has(0n, 40n) });
  assert.equal(short.length, 3);
  assert.match(short.join("\n"), /Ana .*the pool[\s\S]*Ana .*private[\s\S]*Cy/);
  assert.equal(takesLeft({ ana: has(79n, 600n), cy: has(0n, 900n), dee: has(0n, 900n) }), 0);
});

test("a stranger in the round is told from a missing member, whatever the case of the address", () => {
  const cast = { ana: at(1), ben: at(2), cy: at(3), dee: at(4) };
  assert.deepEqual(judgeRound([at(3), at(4), at(1), at(2)], cast), { strangers: [], missing: [] });
  assert.deepEqual(judgeRound([at(3), at(9)], cast), { strangers: [at(9)], missing: ["ana", "ben", "dee"] });
  assert.deepEqual(judgeRound([at(1).toUpperCase().replace("0X", "0x") as Address], { ana: at(1) }).strangers, []);
  assert.deepEqual(judgeRound([at(2)], { ana: at(1) }).strangers, [at(2)], "before there is a Ben, he is a stranger");
});

test("more than three hours between the payment and the payout is warned about", () => {
  assert.equal(lateness(1_000, 1_000 + 3 * 3600), null);
  assert.match(lateness(1_000, 1_000 + 3 * 3600 + 600)!, /WARNING: 3\.2 hours/);
});

test("the staging data is what the page reads: plain names, 200, 60 and 40 in and 80 out for the round", () => {
  const pool = at(5);
  const data = stagingData({ ana: at(1), ben: at(2), cy: at(3), dee: at(4) }, pool, 48);
  assert.deepEqual(Object.values(data.labels).map((l) => l.label), ["Ana", "Ben", "Cy", "Dee"]);
  assert.deepEqual(data.disclosed, {
    [disclosedKey(pool, 48)]: { joins: { [at(1)]: "200000000", [at(3)]: "60000000", [at(4)]: "40000000" }, exits: { [at(2)]: "80000000" } },
  });
});

test("a shot keeps its size and its length, and the cut leaves out the 3 spare seconds at both ends", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "float-film-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const raw = join(dir, "raw.webm");
  // A page that stood still for the last 2 s: the recording is shorter than the shot.
  ffmpeg(["-f", "lavfi", "-i", "color=c=white:s=1920x1080:d=6", "-c:v", "libvpx", raw]);
  const files = [1, 2].map((n) => ({ file: join(dir, `shot-${n}.mp4`), length: 8 }));
  for (const s of files) assert.ok(Math.abs(shotFile(raw, s.length, s.file) - 8) < 0.1);
  const size = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", files[0]!.file], { encoding: "utf8" });
  assert.equal(size.stdout.trim(), "1920,1080");
  const cut = join(dir, "cut.mp4");
  assert.ok(Math.abs(joinShots(files, cut) - 4) < 0.1);
  assert.ok(Math.abs(seconds(cut) - 4) < 0.1);
});

test("a picture that the browser hands over late goes to its own moment, and does not stand on the film after a newer one", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "float-order-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const grey = (level: string) => {
    const file = join(dir, `${level}.jpg`);
    ffmpeg(["-f", "lavfi", "-i", `color=c=0x${level.repeat(3)}:s=320x180`, "-frames:v", "1", file]);
    return readFileSync(file);
  };
  // On the screen at 0, 400 and 800 ms. The one of 400 comes last, and then the page stands still.
  const sent = [{ at: 5_000, jpeg: grey("20") }, { at: 5_800, jpeg: grey("e0") }, { at: 5_400, jpeg: grey("80") }];
  const { frames, late } = inOrder(sent, 5_000, 2);
  assert.equal(late, 1);
  assert.equal(frames.length, 50);
  const [raw, out] = [join(dir, "raw.mkv"), join(dir, "out.mp4")];
  recordingOf(frames, raw);
  assert.ok(Math.abs(shotFile(raw, 2, out) - 2) < 0.05);
  const pixels = spawnSync("ffmpeg", ["-v", "error", "-i", out, "-vf", "scale=1:1:out_range=pc,format=gray", "-f", "rawvideo", "-"]).stdout;
  const steps = [...pixels].map((p) => (p < 0x50 ? "dark" : p < 0xb0 ? "grey" : "light"));
  assert.deepEqual(steps, [...Array(10).fill("dark"), ...Array(10).fill("grey"), ...Array(30).fill("light")]);
  assert.throws(() => inOrder([], 0, 2), /no picture/);
});

test("every frame of a shot is looked at: a word, or a thin line, in the corner for one frame is found, and what stands beside it is not", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), "float-corner-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const face = { x: 1440, y: 0, width: 480, height: 300 };
  const clip = (name: string, draw: string) => {
    const [raw, out] = [join(dir, `${name}.webm`), join(dir, `${name}.mp4`)];
    // The page's own ground, and dark letters right beside the rectangle and right under it.
    ffmpeg(["-f", "lavfi", "-i", "color=c=0xd9e5f0:s=1920x1080:r=25:d=2", "-vf", `drawbox=x=1300:y=40:w=140:h=90:color=0x3a0a16:t=fill,drawbox=x=1500:y=300:w=300:h=60:color=0x3a0a16:t=fill${draw}`, "-c:v", "libvpx", "-b:v", "8M", raw]);
    shotFile(raw, 2, out);
    return cornerOf(out, face);
  };
  assert.deepEqual(clip("empty", ""), []);
  const flash = clip("flash", ",drawbox=x=1800:y=60:w=30:h=30:color=0x3a0a16:t=fill:enable='eq(n,20)'");
  assert.ok(flash.length >= 1 && flash.length <= 3 && Math.abs(flash[0]! - 0.8) < 0.05, `found at ${flash}`);
  assert.equal(clip("line", ",drawbox=x=1600:y=200:w=250:h=3:color=0x93aec6:t=fill").length, 50, "a pale rule, in every frame");
});

/** An RPC that says it is `chainId` and writes down every method asked of it. */
async function fakeRpc(chainId: number) {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const answer = (call: { id: number; method: string }) => (asked.push(call.method), { jsonrpc: "2.0", id: call.id, result: call.method === "eth_chainId" ? `0x${chainId.toString(16)}` : "0x" });
      const parsed = JSON.parse(body);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(Array.isArray(parsed) ? parsed.map(answer) : answer(parsed)));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, asked, close: () => server.close() };
}

async function onFakeChain(chainId: number, args: string[]) {
  const rpc = await fakeRpc(chainId);
  const keys = mkdtempSync(join(tmpdir(), "float-no-keys-"));
  const env = { ...process.env, VITE_FLOAT_CHAIN: "", FLOAT_KEYS_DIR: keys, FLOAT_RPC_URL: rpc.url, FLOAT_RPC_FALLBACKS: rpc.url };
  const child = spawn(process.execPath, ["--import", "tsx", ...args], { cwd: ROOT, env });
  let text = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => (text += d));
  const code = await new Promise((done) => child.on("close", done));
  rpc.close();
  rmSync(keys, { recursive: true, force: true });
  return { code, text, asked: [...new Set(rpc.asked)] };
}

test("without the keys of chain 97, film-stage, capture and record-film name them and ask the chain nothing else", { timeout: 300_000 }, async () => {
  for (const args of [["scripts/film-stage.ts", "check"], ["scripts/film-stage.ts", "fund", "--send"], ["scripts/capture.ts"], ["scripts/record-film.ts", "--write"]]) {
    const { code, text, asked } = await onFakeChain(97, args);
    assert.equal(code, 1, text);
    for (const name of ["cast-8/ana", "cast-8/cy", "cast-8/dee", "deployer"]) assert.ok(text.includes(`${name}.key in FLOAT_KEYS_DIR`), `${args}: ${text}`);
    assert.deepEqual(asked, ["eth_chainId"], String(args));
  }
});

test("film-stage and record-film refuse chain 56", { timeout: 120_000 }, async () => {
  for (const args of [["scripts/film-stage.ts", "close-47", "--close-47", "--send"], ["scripts/film-stage.ts", "clear", "--send"], ["scripts/record-film.ts"]]) {
    const { code, text, asked } = await onFakeChain(56, args);
    assert.equal(code, 1, text);
    assert.match(text, /REFUSED: .* is BNB mainnet \(chain 56\)/);
    assert.deepEqual(asked, ["eth_chainId"]);
  }
});
