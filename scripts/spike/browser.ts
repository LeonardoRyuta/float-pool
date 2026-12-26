// Serves the one-button page and presses it twice: with Fay's key in session storage, and through an injected wallet
// whose signing happens here in Node. Vite and Playwright are borrowed from web/ and e2e/, so nothing new is installed.
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Deployment } from "@float/core";
import { ROOT, rpcUrls, setting } from "@float/core/node";
import { type Hex } from "viem";
import { env, LOCAL, say } from "../lib/common.js";
import { rawKey } from "../lib/key.js";

export type BrowserResult = { signer: string; address: string; balance: string; ms: number };
const from = (pkg: string, name: string) => import(pathToFileURL(createRequire(join(ROOT, pkg, "package.json")).resolve(name)).href);

export async function decryptInBrowser(d: Deployment, wallet: string): Promise<BrowserResult[]> {
  const vite = await from("web", "vite");
  const playwright = await from("e2e", "@playwright/test");
  const { chromium } = playwright.default ?? playwright;
  const core = join(ROOT, "packages", "core", "src");
  const server = await vite.createServer({
    configFile: false, root: join(ROOT, "scripts", "spike", "browser"), logLevel: "warn", cacheDir: join(ROOT, "out", "spike-vite"),
    resolve: { alias: [{ find: /^@float\/core$/, replacement: join(core, "index.ts") }, { find: /^@float\/core\/(.*)$/, replacement: `${core}/$1.ts` }] },
    worker: { format: "es" },
    optimizeDeps: { exclude: ["@zama-fhe/sdk", "@fhevm/sdk"] },
    server: { host: "127.0.0.1", port: 0, fs: { allow: [ROOT] } },
  });
  await server.listen();
  const browser = await chromium.launch();
  const results: BrowserResult[] = [];
  try {
    const url = server.resolvedUrls.local[0] as string;
    const setup = { chainId: env.CHAIN_ID, rpcUrl: LOCAL ? setting("FLOAT_LOCAL_RPC") || rpcUrls(31337)[0] : rpcUrls(97)[0], deployment: d };
    for (const kind of ["session key", "injected wallet"] as const) {
      const page = await browser.newPage();
      page.on("pageerror", (e: Error) => say(`  page error: ${e.message.slice(0, 200)}`));
      await page.addInitScript((s: string) => sessionStorage.setItem("spike.setup", s), JSON.stringify(setup));
      if (kind === "session key") await page.addInitScript((k: Hex) => sessionStorage.setItem("float.testKey", k), rawKey(wallet));
      else await inject(page, wallet);
      await page.goto(url);
      await page.getByTestId("selftest-user-decrypt").click();
      const box = page.getByTestId("selftest-result");
      await page.waitForFunction(() => document.querySelector("pre")!.textContent !== "", null, { timeout: 300_000 });
      const result = JSON.parse(await box.textContent());
      await page.close();
      if (!result.ok) throw new Error(`browser decryption with the ${kind} failed: ${result.error}`);
      results.push(result);
    }
  } finally {
    await browser.close();
    await server.close();
  }
  return results;
}

/** A minimal EIP-1193 wallet. The key stays in this process; the page sees only answers. */
async function inject(page: any, wallet: string): Promise<void> {
  const { account } = env.who(wallet);
  await page.exposeFunction("spikeWallet", async (method: string, params: any[] = []) => {
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [account.address];
    if (method === "eth_chainId") return `0x${env.CHAIN_ID.toString(16)}`;
    if (method === "eth_signTypedData_v4") return account.signTypedData(typeof params[1] === "string" ? JSON.parse(params[1]) : params[1]);
    if (/^(eth_send|personal_|wallet_|eth_sign)/.test(method)) throw new Error(`${method} is not allowed here: this page only reads`);
    return env.pc.request({ method, params } as never);
  });
  // As text: tsx rewrites functions in a way the page does not understand.
  await page.addInitScript({
    content: "window.ethereum = { request: (r) => window.spikeWallet(r.method, r.params), on: () => {}, removeListener: () => {} };",
  });
}
