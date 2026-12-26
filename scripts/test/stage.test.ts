// demo:stage against the local mock chain: a node on a free port, started and stopped here. It needs the test/ package
// and `pnpm compile`. packages/core/deployments/31337.json is what the scripts read, so it is borrowed and put back.
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { abis, actions, readRound, type Deployment } from "@float/core";
import { createLocalZama } from "@float/core/local";
import { createPublicClient, createWalletClient, http, toHex, type PublicClient } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";

const ROOT = resolve(import.meta.dirname, "../..");
const LOCAL_FILE = join(ROOT, "packages/core/deployments/31337.json");
const dev = (i: number) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: i });

async function freePort() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const { port } = s.address() as AddressInfo;
  s.close();
  await once(s, "close");
  return port;
}

function chain(port: number): Promise<{ node: ChildProcess; deployment: Deployment }> {
  const node = spawn(process.execPath, ["hh.mjs", "run", "safety/chain.ts"], { cwd: join(ROOT, "test"), env: { ...process.env, FLOAT_TEST_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((done, fail) => {
    let output = "";
    const read = (chunk: Buffer) => {
      output += chunk;
      const line = /^READY (.*)$/m.exec(output);
      if (line && output.indexOf("\n", line.index) !== -1) done({ node, deployment: JSON.parse(line[1]!).deployment });
    };
    node.stdout!.on("data", read);
    node.stderr!.on("data", read);
    node.on("exit", () => fail(new Error(`the local chain stopped:\n${output}`)));
  });
}

test("demo:stage --fresh stages right after a rescued round", { timeout: 600_000 }, async (t) => {
  const port = await freePort();
  const rpcUrl = `http://127.0.0.1:${port}`;
  const { node, deployment: d } = await chain(port);
  const keys = mkdtempSync(join(tmpdir(), "float-stage-keys-"));
  const before = existsSync(LOCAL_FILE) ? readFileSync(LOCAL_FILE) : null;
  t.after(() => {
    node.kill();
    rmSync(keys, { recursive: true, force: true });
    if (before) writeFileSync(LOCAL_FILE, before);
    else rmSync(LOCAL_FILE, { force: true });
  });
  writeFileSync(`${LOCAL_FILE}.tmp`, JSON.stringify({ chainId: 31337, deployments: [d] }));
  renameSync(`${LOCAL_FILE}.tmp`, LOCAL_FILE);
  const env = { ...process.env, FLOAT_KEYS_DIR: keys, FLOAT_LOCAL_RPC: rpcUrl, VITE_FLOAT_CHAIN: "local", KEEPER_PAUSED: "" };
  assert.equal(spawnSync(process.execPath, ["tools/local-keys.mjs"], { cwd: ROOT, env }).status, 0);

  // A round of three is closed, nobody settles it, and after the deadline everyone is rescued.
  const pc = createPublicClient({ chain: hardhat, transport: http(rpcUrl), pollingInterval: 100 }) as PublicClient;
  const rpc = (method: string, params: unknown[]) => pc.request({ method, params } as never);
  const members = [];
  for (const i of [1, 2, 3]) {
    const wc = createWalletClient({ account: dev(i), chain: hardhat, transport: http(rpcUrl), pollingInterval: 100 });
    const zama = await createLocalZama(wc, { rpcUrl });
    t.after(() => zama.close());
    // The mock verifier rejects a permit newer than the latest block, so mine one before each user decryption.
    const userDecrypt: typeof zama.userDecrypt = async (handle, contract) => {
      await rpc("evm_mine", []);
      return zama.userDecrypt(handle, contract);
    };
    const act = actions({ pc, wc, d, zama: { ...zama, userDecrypt } });
    await act.addToPool(10_000_000n);
    members.push({ act, address: dev(i).address });
  }
  await members[0]!.act.close();
  await rpc("evm_increaseTime", [d.rescueDelay]);
  await rpc("evm_mine", []);
  for (const m of members) await members[0]!.act.rescue(1, m.address);
  const rescued = await readRound(pc, d, 1);
  assert.deepEqual([rescued.state, rescued.rescued], ["closed", true]);

  const child = spawn(process.execPath, ["--import", "tsx", "scripts/demo-stage.ts", "--fresh", "--local"], { cwd: ROOT, env });
  let text = "";
  child.stdout.on("data", (c) => (text += c));
  child.stderr.on("data", (c) => (text += c));
  const [code] = await once(child, "close");
  assert.equal(code, 0, text);
  assert.match(text, /staged\. Run/);
  const open = Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" }));
  assert.equal((await readRound(pc, d, open - 1)).state, "settled", "the staged round");
  assert.equal((await readRound(pc, d, open)).members.length, 1, "Cy waits in the next one");
});
