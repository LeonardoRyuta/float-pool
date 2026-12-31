// A mock chain on a free port for the script tests, started and stopped by the test. It needs the test/ package and
// `pnpm compile`. The scripts read packages/core/deployments/31337.json, so that file is borrowed and put back: tests that
// use this belong in one file, because node runs test files side by side.
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { TestContext } from "node:test";
import { actions, type Deployment } from "@float/core";
import { createLocalZama } from "@float/core/local";
import { createPublicClient, createWalletClient, http, type Account, type PublicClient } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";

export const ROOT = resolve(import.meta.dirname, "../..");
const LOCAL_FILE = join(ROOT, "packages/core/deployments/31337.json");
export const dev = (i: number) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: i });

async function freePort() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const { port } = s.address() as AddressInfo;
  s.close();
  await once(s, "close");
  return port;
}

function startNode(port: number): Promise<{ node: ChildProcess; deployment: Deployment }> {
  const node = spawn(process.execPath, ["hh.mjs", "run", "safety/chain.ts"], { cwd: join(ROOT, "test"), env: { ...process.env, FLOAT_TEST_PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  return new Promise((done, fail) => {
    let output = "";
    const late = setTimeout(() => {
      node.kill();
      fail(new Error(`the local chain did not start within 300 s:\n${output}`));
    }, 300_000);
    const read = (chunk: Buffer) => {
      output += chunk;
      const line = /^READY (.*)$/m.exec(output);
      if (line && output.indexOf("\n", line.index) !== -1) {
        clearTimeout(late);
        done({ node, deployment: JSON.parse(line[1]!).deployment });
      }
    };
    node.stdout!.on("data", read);
    node.stderr!.on("data", read);
    node.on("exit", () => {
      clearTimeout(late);
      fail(new Error(`the local chain stopped:\n${output}`));
    });
  });
}

export async function mockChain(t: TestContext) {
  const port = await freePort();
  const rpcUrl = `http://127.0.0.1:${port}`;
  const { node, deployment: d } = await startNode(port);
  const keys = mkdtempSync(join(tmpdir(), "float-script-keys-"));
  const before = existsSync(LOCAL_FILE) ? readFileSync(LOCAL_FILE) : null;
  t.after(() => {
    node.kill();
    rmSync(keys, { recursive: true, force: true });
    if (before) writeFileSync(LOCAL_FILE, before);
    else rmSync(LOCAL_FILE, { force: true });
  });
  writeFileSync(`${LOCAL_FILE}.tmp`, JSON.stringify({ chainId: 31337, deployments: [d] }));
  renameSync(`${LOCAL_FILE}.tmp`, LOCAL_FILE);
  const env: NodeJS.ProcessEnv = { ...process.env, FLOAT_KEYS_DIR: keys, FLOAT_LOCAL_RPC: rpcUrl, VITE_FLOAT_CHAIN: "local", KEEPER_PAUSED: "" };
  assert.equal(spawnSync(process.execPath, ["tools/local-keys.mjs"], { cwd: ROOT, env }).status, 0);

  const pc = createPublicClient({ chain: hardhat, transport: http(rpcUrl), pollingInterval: 100 }) as PublicClient;
  const rpc = (method: string, params: unknown[]) => pc.request({ method, params } as never);
  // A clock behind this one means that every decryption permit is refused, with an error that does not say so.
  const ahead = Number((await pc.getBlock()).timestamp) - Date.now() / 1000;
  assert.ok(ahead > 10, `the mock chain's clock is ${Math.round(-ahead)} s behind`);
  const act = async (account: Account) => {
    const wc = createWalletClient({ account, chain: hardhat, transport: http(rpcUrl), pollingInterval: 100 });
    const zama = await createLocalZama(wc, { rpcUrl });
    t.after(() => zama.close());
    // The mock verifier rejects a permit newer than the latest block, so mine one before each user decryption.
    const userDecrypt: typeof zama.userDecrypt = async (handle, contract) => {
      await rpc("evm_mine", []);
      return zama.userDecrypt(handle, contract);
    };
    return actions({ pc, wc, d, zama: { ...zama, userDecrypt } });
  };
  /** Runs a script to its end. `more` adds to the environment; after `within` ms it is stopped and named in the error. */
  const run = async (args: string[], more: NodeJS.ProcessEnv = {}, within?: number) => {
    const child = spawn(process.execPath, ["--import", "tsx", ...args, "--local"], { cwd: ROOT, env: { ...env, ...more } });
    let text = "";
    child.stdout.on("data", (c) => (text += c));
    child.stderr.on("data", (c) => (text += c));
    let hung = false;
    const late = within && setTimeout(() => ((hung = true), child.kill()), within);
    const [code] = await once(child, "close");
    if (late) clearTimeout(late);
    assert.ok(!hung, `${args.join(" ")}: not over within ${within! / 1000} s\n${text.slice(-3000)}`);
    return { code, text };
  };
  return { d, pc, rpc, act, run, keys, env };
}
