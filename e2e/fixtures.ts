// Shared e2e set-up: our test-key signer, an injected EIP-1193 wallet backed by a viem account, and the staged cast.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test as base, type BrowserContext, type Page } from "@playwright/test";
import { WEB_RPCS_97 } from "@float/core";
import { createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet, hardhat } from "viem/chains";

export const LOCAL = process.env.VITE_FLOAT_CHAIN === "local";
export const RPC = process.env.VITE_FLOAT_RPC_URL || (LOCAL ? "http://127.0.0.1:8545" : "https://bsc-testnet-dataseed.bnbchain.org");
/** Every node the page may ask, for `page.route`: with only the first one stubbed it would go on to the next. */
export const isRpc = (url: URL) => [RPC, ...(LOCAL ? [] : WEB_RPCS_97)].some((rpc) => new URL(rpc).origin === url.origin);
const chain = LOCAL ? hardhat : bscTestnet;

/** The signer the app reads from sessionStorage (C6). Never a key with value: tests use fresh or public dev keys. */
export async function useTestKey(page: Page, key: Hex) {
  await page.addInitScript((k) => sessionStorage.setItem("float.testKey", k), key);
}

/**
 * `window.ethereum` for one account. Signing happens here in Node; the page only sees the provider.
 * `elsewhere`: the wallet starts on that chain and refuses to switch, until the test sets window.floatSwitch to "ignore"
 * (say yes, stay there) or "accept".
 * Returns what the wallet has been asked for so far; with `declines` set it refuses every signature, with `refuses` every
 * transaction, with `refusesAfter` those after that many.
 */
export async function installInjectedWallet(page: Page, key: Hex, elsewhere?: Hex) {
  const asked = { transactions: 0, signatures: 0, declines: false, refuses: false, refusesAfter: Infinity };
  const account = privateKeyToAccount(key);
  const wc = createWalletClient({ account, chain, transport: http(RPC) });
  await page.exposeFunction("floatWalletRpc", async (method: string, params: any[] = []) => {
    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts":
        return [account.address];
      case "eth_chainId":
        return `0x${chain.id.toString(16)}`;
      case "wallet_switchEthereumChain":
      case "wallet_requestPermissions":
        return null;
      case "personal_sign":
        return account.signMessage({ message: { raw: params[0] } });
      case "eth_signTypedData_v4":
        asked.signatures++;
        if (asked.declines) return "declined";
        return account.signTypedData(typeof params[1] === "string" ? JSON.parse(params[1]) : params[1]);
      case "eth_sendTransaction": {
        if (asked.refuses || asked.transactions >= asked.refusesAfter) return "declined";
        asked.transactions++;
        const { to, data, value, gas } = params[0];
        return wc.sendTransaction({ to, data, value: value ? BigInt(value) : undefined, gas: gas ? BigInt(gas) : undefined });
      }
      default:
        return wc.request({ method, params } as never);
    }
  });
  await page.addInitScript((start) => {
    localStorage.setItem("wagmi.injected.connected", "true"); // as after an earlier "Connect"
    let away: string | undefined = start;
    const listeners: [string, (value: unknown) => void][] = [];
    (window as any).ethereum = {
      async request({ method, params }: { method: string; params?: unknown[] }) {
        if (away && method === "eth_chainId") return away;
        if (away && method === "wallet_switchEthereumChain") {
          const mood = (window as any).floatSwitch;
          if (mood === "ignore") return null;
          if (mood !== "accept") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          away = undefined;
          const now = (params as { chainId: string }[])[0]!.chainId;
          listeners.forEach(([event, f]) => event === "chainChanged" && f(now));
          return null;
        }
        const answer = await (window as any).floatWalletRpc(method, params);
        if (answer === "declined") throw Object.assign(new Error("User rejected the request."), { code: 4001 });
        return answer;
      },
      on: (event: string, f: (value: unknown) => void) => void listeners.push([event, f]),
      removeListener() {},
    };
  }, elsewhere);
  return asked;
}

/** The live site is in a folder (/float-pool/): "/#/app" has to stay inside it, in every page a test opens. */
function stayOnSite(page: Page) {
  const site = process.env.FLOAT_SITE_URL;
  if (!site) return;
  const goto = page.goto.bind(page);
  page.goto = (url, options) => goto(url.startsWith("/") ? new URL(`.${url}`, site.replace(/\/*$/, "/")).href : url, options);
}
function pagesStayOnSite(context: BrowserContext) {
  const newPage = context.newPage.bind(context);
  context.newPage = async () => {
    const page = await newPage();
    stayOnSite(page);
    return page;
  };
}

/** A freshly staged cast lives outside the repository; hand it to the page when it is there. */
export const test = base.extend({
  page: async ({ page, browser }, use) => {
    const file = process.env.FLOAT_KEYS_DIR && join(process.env.FLOAT_KEYS_DIR, "stage.json");
    if (file && existsSync(file))
      await page.addInitScript((cast) => sessionStorage.setItem("float.cast", cast), readFileSync(file, "utf8"));
    stayOnSite(page);
    pagesStayOnSite(page.context());
    const newContext = browser.newContext;
    browser.newContext = async (options) => {
      const context = await newContext.call(browser, options);
      pagesStayOnSite(context);
      return context;
    };
    await use(page);
    browser.newContext = newContext;
  },
});
export { expect } from "@playwright/test";
