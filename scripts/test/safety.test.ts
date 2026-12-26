// node --import tsx --test scripts/test/*.test.ts   (from the repository root; no network, no keys of ours)
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { budget, gasOf } from "../lib/gas.js";
import { judgeChain } from "../lib/guard.js";
import { judgeWallet, KeyMismatch } from "../lib/persistent.js";

const ROOT = resolve(import.meta.dirname, "../..");

/** An RPC that says it is `chainId` and writes down every method asked of it. */
async function fakeRpc(chainId: number) {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const answer = (call: { id: number; method: string }) => {
        asked.push(call.method);
        const result = call.method === "eth_chainId" ? `0x${chainId.toString(16)}` : call.method === "eth_getCode" ? "0x" : call.method === "eth_gasPrice" ? "0x5f5e100" : "0x0";
        return { jsonrpc: "2.0", id: call.id, result };
      };
      const parsed = JSON.parse(body);
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(Array.isArray(parsed) ? parsed.map(answer) : answer(parsed)));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as { port: number };
  return { url: `http://127.0.0.1:${port}`, asked, close: () => server.close() };
}

function throwawayKeys(): string {
  const dir = mkdtempSync(join(tmpdir(), "float-keys-"));
  const names = (JSON.parse(readFileSync(join(ROOT, "evidence/wallets.json"), "utf8")) as { name: string }[]).map((w) => w.name);
  names.forEach((n, i) => writeFileSync(join(dir, `${n}.key`), `0x${String(i + 1).padStart(64, "0")}`));
  return dir;
}

function run(script: string, args: string[], env: Record<string, string>): Promise<{ code: number | null; text: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, ["--import", "tsx", `scripts/${script}.ts`, ...args], { cwd: ROOT, env: { ...process.env, VITE_FLOAT_CHAIN: "", ...env } });
    let text = "";
    child.stdout.on("data", (d) => (text += d));
    child.stderr.on("data", (d) => (text += d));
    child.on("close", (code) => done({ code, text }));
  });
}

/** Every script of the real-chain work, with arguments that would do its work. */
const SCRIPTS: [string, string[]][] = [
  ["health", []], ["rate-log", []], ["position", ["fay"]], ["first-proofs", []], ["first-proofs", ["--browser"]], ["first-proofs", ["--delegate"]],
  ["deploy", ["--purpose", "main"]], ["verify-contracts", []], ["proof-round", []], ["plain-venus", []], ["scenario", ["staged"]], ["capture", []], ["verify-run", ["some-run.json"]],
];

test("judgeChain: mainnet is refused whatever was expected, and any other mismatch too", () => {
  for (const expected of [97, 31337, 56]) assert.throws(() => judgeChain(56, expected, "rpc"), /REFUSED.*mainnet/);
  assert.throws(() => judgeChain(97, 56, "rpc"), /mainnet/);
  assert.throws(() => judgeChain(1, 1, "rpc"), /REFUSED/);
  assert.throws(() => judgeChain(31337, 97, "rpc"), /expected 97/);
  judgeChain(97, 97, "rpc");
  judgeChain(31337, 31337, "rpc");
});

test("a persistent wallet is refused by its name and by its address; a key that belongs elsewhere is refused too", () => {
  const at = (n: number) => `0x${String(n).repeat(40)}` as `0x${string}`;
  const fixed = [{ name: "fay", label: "Fay", address: at(1), persistent: true }, { name: "ana", label: "Ana", address: at(2) }, { name: "house1", label: "House 1", address: at(3) }];
  for (const standIns of [true, false]) {
    const judge = (name: string, address: string) => () => judgeWallet(name, address, "sweep", fixed, standIns);
    assert.throws(judge("fay", at(1)), /Fay is persistent/);
    assert.throws(judge("fay", at(9)), /Fay is persistent/, "the name, although the key was made again");
    assert.throws(judge("ana", at(1)), /Fay is persistent/, "the address, whatever the file is called");
    assert.throws(judge("cast-1/ana", at(1).toUpperCase().replace("0X", "0x")), /Fay is persistent/);
    assert.throws(judge("cast-1/ana", at(2)), KeyMismatch);
    assert.doesNotThrow(judge("ana", at(2)));
    assert.doesNotThrow(judge("cast-1/ana", at(9)));
  }
  assert.throws(() => judgeWallet("ana", at(9), "sweep", fixed, false), KeyMismatch);
  assert.doesNotThrow(() => judgeWallet("house1", at(9), "retire", fixed, true), "a stand-in on the mock chain");
});

test("budget: short of test BNB is not ok; enough is; wallets that hold enough get nothing", () => {
  const gwei = 100_000_000n;
  const plan = { deployer: ["close", "settle"], ana: ["join"] } as const;
  const mutable = { deployer: [...plan.deployer], ana: [...plan.ana] };
  const floor = 1_500_000_000_000_000n;
  const poor = budget(mutable, { deployer: 0n, ana: 0n }, gwei, floor);
  assert.equal(poor.ok, false);
  assert.equal(poor.needs[1]!.topUp, floor);
  assert.equal(budget(mutable, { deployer: poor.deployerNeeds, ana: 0n }, gwei, floor).ok, true);
  assert.equal(budget(mutable, { deployer: poor.deployerNeeds - 1n, ana: 0n }, gwei, floor).ok, false);
  const rich = budget(mutable, { deployer: floor, ana: floor }, gwei, floor);
  assert.equal(rich.topUps, 0n);
  assert.equal(rich.expected, (gasOf(["close", "settle"]) + gasOf(["join"])) * gwei);
});

test("every script refuses chain 56 and asks it nothing but its chain id", { timeout: 900_000 }, async (t) => {
  const keys = throwawayKeys();
  const mainnet = await fakeRpc(56);
  t.after(() => (mainnet.close(), rmSync(keys, { recursive: true, force: true })));
  const settings = { FLOAT_KEYS_DIR: keys, FLOAT_RPC_URL: mainnet.url, FLOAT_RPC_FALLBACKS: mainnet.url, FLOAT_LOCAL_RPC: mainnet.url };
  const runs = SCRIPTS.flatMap(([script, args]) => [[], ["--local"]].map((mode) => ({ script, args: [...args, ...mode] })));
  // Four at a time: each is a process of its own, and one after another they take minutes.
  const next = runs.values();
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (const { script, args } of next) {
        const { code, text } = await run(script, args, settings);
        assert.equal(code, 1, `${script} ${args} exit code; it said: ${text}`);
        assert.match(text, /REFUSED: .* is BNB mainnet \(chain 56\)/, `${script} ${args}`);
      }
    }),
  );
  assert.deepEqual([...new Set(mainnet.asked)], ["eth_chainId"]);
});

test("a mainnet fallback behind a testnet RPC is refused as well", { timeout: 120_000 }, async (t) => {
  const keys = throwawayKeys();
  const [testnet, mainnet] = [await fakeRpc(97), await fakeRpc(56)];
  t.after(() => (testnet.close(), mainnet.close(), rmSync(keys, { recursive: true, force: true })));
  const { code, text } = await run("plain-venus", [], { FLOAT_KEYS_DIR: keys, FLOAT_RPC_URL: testnet.url, FLOAT_RPC_FALLBACKS: mainnet.url });
  assert.equal(code, 1);
  assert.match(text, /REFUSED: .*mainnet/);
});

test("on chain 97 with an empty deployer nothing is broadcast, and the expected gas is printed first", { timeout: 300_000 }, async (t) => {
  const keys = throwawayKeys();
  const testnet = await fakeRpc(97);
  t.after(() => (testnet.close(), rmSync(keys, { recursive: true, force: true })));
  const { code, text } = await run("first-proofs", ["--delegate"], { FLOAT_KEYS_DIR: keys, FLOAT_RPC_URL: testnet.url, FLOAT_RPC_FALLBACKS: testnet.url });
  assert.equal(code, 1, text);
  assert.match(text, /Expected spend[\s\S]*total gas 0\.\d+[\s\S]*REFUSED: not enough test BNB/);
  assert.ok(!testnet.asked.some((m) => /^eth_send|^eth_sign/.test(m)), testnet.asked.join());
});

test("evidence/runs holds only real runs of chain 97", () => {
  const dir = join(ROOT, "evidence/runs");
  if (!existsSync(dir)) return;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const r = JSON.parse(readFileSync(join(dir, file), "utf8"));
    assert.equal(r.chainId, 97, file);
    assert.equal(r.simulated, false, file);
  }
});
