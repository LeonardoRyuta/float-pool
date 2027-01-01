// The staged cast in a browser, for the golden path (beats A1 to A9).
//
// Chain 97: FLOAT_SITE_URL is the deployed site and FLOAT_KEYS_DIR holds the cast of a `pnpm demo:stage --fresh` that a
// human ran; `ROUND_MIN_MEMBERS=4 pnpm keeper --loop --no-house` runs beside it. Nothing here stages or tops up there: without them a test
// is skipped and says why.
// Local mock chain: this stages by itself, with the same script, throwaway keys and its own keeper.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import {
  abis, allDeployments, disclosedKey, readPublicFacts, readRound, registerDeployments, type Address, type CastInfo, type Deployment, type Hash,
} from "@float/core";
import { createPublicClient, http, type Hex, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet, hardhat } from "viem/chains";
import { offTheClock } from "./clock";
import { test as base, expect, LOCAL, RPC } from "./fixtures";
import { signedIn } from "./pages/entry";
import { account } from "./pages/frame";
import { fillPay } from "./pages/pay";
import { openRoundDetails, roundPanel } from "./pages/round";
import { openWallet } from "./pages/wallet";
import { record } from "./timings";
import { emptyRound, giveBalance, onLocalChain, openRound, tab } from "./local";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
const LOCAL_FILE = join(ROOT, "packages/core/deployments/31337.json");
if (LOCAL && existsSync(LOCAL_FILE)) registerDeployments(JSON.parse(readFileSync(LOCAL_FILE, "utf8")));
export const CHAIN_ID = LOCAL ? 31337 : 97;
export const chain = createPublicClient({ chain: LOCAL ? hardhat : bscTestnet, transport: http(RPC), pollingInterval: LOCAL ? 100 : 1500 }) as PublicClient;

const found = allDeployments(CHAIN_ID).filter((x) => x.purpose === "main").sort((a, b) => b.generation - a.generation)[0];
/** The pool the site shows. Read it inside a test, after `onEitherChain`. */
export const pool = (): Deployment => found!;

/** How long one step may take: a real decryption can need a minute, and a slow network much more. */
export const SLOW = { timeout: LOCAL ? 90_000 : 300_000 };

/** Call at the top of a describe block that runs on the mock chain and, once it is deployed, on the live site. */
export function onEitherChain() {
  if (LOCAL) onLocalChain();
  test.setTimeout(LOCAL ? 300_000 : 1_500_000);
  test.skip(!LOCAL && !process.env.FLOAT_SITE_URL, "on chain 97 this runs against the deployed site only: set FLOAT_SITE_URL");
  test.skip(!found, `no pool is deployed on chain ${CHAIN_ID} yet`);
}

// ---------------------------------------------------------------- keys and scripts

/**
 * On the mock chain the keys are throwaways made here, one folder per `pnpm local` and port. FLOAT_KEYS_DIR is not used there on
 * purpose: it may hold the real testnet cast, and staging would overwrite its stage.json.
 */
const KEYS = LOCAL
  ? join(tmpdir(), `float-e2e-keys-${(found?.deployedAt ?? "none").replace(/\D/g, "")}-${new URL(RPC).port}`)
  : (process.env.FLOAT_KEYS_DIR ?? "");
const scriptEnv = (more: Record<string, string> = {}) => ({
  ...process.env,
  ...(LOCAL && { VITE_FLOAT_CHAIN: "local", FLOAT_LOCAL_RPC: RPC, KEEPER_PAUSED: "" }),
  FLOAT_KEYS_DIR: KEYS,
  ...more,
});

export const keyFile = (name: string) => join(KEYS, name);
export function keyOf(name: string): Hex | null {
  const file = join(KEYS, `${name}.key`);
  return KEYS && existsSync(file) ? (readFileSync(file, "utf8").trim() as Hex) : null;
}

/** Runs one of the repository's scripts and returns what it printed, or throws with it. */
export async function script(args: string[]): Promise<string> {
  const child = spawn(process.execPath, args[0]!.endsWith(".mjs") ? args : ["--import", "tsx", ...args], { cwd: ROOT, env: scriptEnv(), windowsHide: true });
  let text = "";
  for (const out of [child.stdout, child.stderr]) out.on("data", (c) => (text += c));
  const code = await offTheClock(args.join(" "), () => new Promise((done) => child.on("close", done)));
  if (code !== 0) throw new Error(`${args.join(" ")} stopped with ${code}:\n${text.trim().slice(-1500)}`);
  return text;
}

/** A local keeper of our own while `work` runs. On chain 97 the keeper is someone else's: the hosted one, or a second shell. */
export async function withKeeper<T>(options: string[], work: () => Promise<T>, env: Record<string, string> = {}): Promise<T> {
  let child: ChildProcess | undefined;
  let said = "";
  if (LOCAL) {
    await localKeys();
    child = spawn(process.execPath, ["--import", "tsx", "keeper/index.ts", "--loop", ...options, "--max-seconds", "600"], {
      cwd: ROOT, env: scriptEnv(env), windowsHide: true,
    });
    for (const out of [child.stdout, child.stderr]) out?.on("data", (c) => (said = (said + c).slice(-8_000)));
  }
  try {
    // `work` waits for what the keeper does, so it begins once the keeper is at work.
    if (child) {
      const [keeper, from] = [child, Date.now()];
      await offTheClock("the keeper of this test, before its first pass", async () => {
        while (!said.includes('"event":"pass start"')) {
          if (keeper.exitCode !== null) throw new Error(`the keeper of this test ended with ${keeper.exitCode} before its first pass`);
          await new Promise((done) => setTimeout(done, 100));
        }
      });
      console.log(`      the keeper of this test was at work after ${((Date.now() - from) / 1000).toFixed(1)} s`);
    }
    return await work();
  } catch (error) {
    if (child) console.log(`      the keeper of this test (${child.exitCode === null ? "still running" : `ended with ${child.exitCode}`}) said last:\n${said.trim() || "nothing"}`);
    throw error;
  } finally {
    child?.kill();
  }
}

/**
 * Stand-in keys: deployer, keeper and the house from tools/local-keys.mjs, which never overwrites one, and a Fay of our own.
 * Whichever spec comes first makes them, so that each can run alone.
 */
async function localKeys() {
  mkdirSync(KEYS, { recursive: true });
  await script(["tools/local-keys.mjs"]);
  if (!keyOf("fay")) writeFileSync(join(KEYS, "fay.key"), generatePrivateKey());
}

// ---------------------------------------------------------------- the stage

type Stage = CastInfo & { pool: Address; cast: number; keys: Record<string, string> };
export type Person = "ana" | "ben" | "cy" | "dee" | "eli";
/** How far the cast has come: staged, Ana has paid Ben (A2), the netted round is paid out (A3), Ben has cashed out (A8). */
export const PHASES = ["staged", "paid", "netted", "cashed"] as const;
export type Phase = (typeof PHASES)[number];

function readStage(): Stage | null {
  const file = join(KEYS, `stage-${CHAIN_ID}.json`);
  if (!KEYS || !existsSync(file)) return null;
  const stage = JSON.parse(readFileSync(file, "utf8")) as Stage;
  return stage.pool.toLowerCase() === found?.pool.toLowerCase() ? stage : null;
}

export const isZero = (handle: string) => /^0x0*$/.test(handle);
export const sameAddress = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const memberInfo = (round: number, who: Address) =>
  chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(round), who] }) as Promise<readonly [number, bigint, bigint]>;

const addressOf = (stage: Stage, name: Person): Address => privateKeyToAccount(keyOf(stage.keys[name]!)!).address;

/** The rounds of a stage file: the staged one holds four chosen joins, Cy and Dee wait in the one after it. */
function roundsOf(stage: Stage) {
  const id = (key: string) => Number(key.split(":")[1]);
  const staged = Object.entries(stage.disclosed).find(([, r]) => Object.keys(r.joins).length === 4);
  return staged ? { staged: id(staged[0]), netted: id(staged[0]) + 1 } : null;
}

async function phaseOf(stage: Stage | null): Promise<Phase | null> {
  const rounds = stage && roundsOf(stage);
  if (!stage || !rounds) return null;
  const [ana, ben, cy, dee] = (["ana", "ben", "cy", "dee"] as const).map((n) => addressOf(stage, n)) as [Address, Address, Address, Address];
  const current = Number(await chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "currentRound" }));
  if (current < rounds.netted) return null;
  const round = await readRound(chain, pool(), rounds.netted);
  const has = (who: Address) => round.members.some((m) => sameAddress(m, who));
  if (round.state === "settled" && round.members.length === 4 && [ana, ben, cy, dee].every(has)) {
    if ((await memberInfo(rounds.netted, ben))[2] === 0n) return null;
    return (await readPublicFacts(chain, pool(), ben)).madePublic > 0n ? "cashed" : "netted";
  }
  if (round.state !== "open" || round.members.length !== 2 || !has(cy) || !has(dee)) return null;
  const balance = (await chain.readContract({ address: pool().shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [ben] })) as Hash;
  return isZero(balance) ? "staged" : "paid";
}

/** Local only: Fay's 500 U, once per chain, then `demo:stage --fresh`, the script the recording uses. */
async function restage(): Promise<void> {
  await localKeys();
  const fay = privateKeyToAccount(keyOf("fay")!);
  if (!existsSync(join(KEYS, "fay.json"))) {
    await giveBalance(fay, 500n);
    writeFileSync(join(KEYS, "fay.json"), JSON.stringify({ round: (await openRound()).id - 1 }));
  }
  await emptyRound();
  for (let tries = 0; ; tries++)
    try {
      await script(["scripts/demo-stage.ts", "--fresh"]);
      return;
    } catch (error) {
      // Staging waits for a house keeper of an earlier test to have been silent for a minute.
      if (tries === 8 || !/a local house keeper logged a pass/.test(String(error))) throw error;
      await new Promise((done) => setTimeout(done, 10_000));
    }
}

// ---------------------------------------------------------------- the browser

export class Golden {
  readonly rounds: { staged: number; netted: number };
  private constructor(readonly context: BrowserContext, private browser: Browser, private site: string, readonly stage: Stage) {
    this.rounds = roundsOf(stage)!;
  }
  address(name: Person): Address {
    return addressOf(this.stage, name);
  }

  /**
   * The stage at the point a beat starts from. On the mock chain it is made if it is missing or used up, and earlier
   * beats are played through the page; on chain 97 a used-up stage is a skip, because only a human may stage there.
   */
  static async at(want: Phase, browser: Browser, site: string): Promise<Golden> {
    let stage = readStage();
    let phase = await phaseOf(stage);
    if (!phase || PHASES.indexOf(phase) > PHASES.indexOf(want)) {
      test.skip(!LOCAL, `${phase ? `the staged cast is already past this beat ("${phase}")` : "no usable staged cast"}: run \`pnpm demo:stage --fresh\``);
      await restage();
      stage = readStage();
      phase = await phaseOf(stage);
      if (phase !== "staged") throw new Error(`demo:stage --fresh left the cast at "${phase}"`);
    }
    const memory = Golden.memory(stage!);
    const context = await browser.newContext({
      baseURL: site, viewport: { width: 1920, height: 1080 }, serviceWorkers: "block", ...(existsSync(memory) && { storageState: memory }),
    });
    const g = new Golden(context, browser, site, stage!);
    if (phase === "staged" && want !== "staged") {
      const ana = await g.open("ana");
      await payBen(g, ana);
      await ana.close();
      phase = "paid";
    }
    if (phase === "paid" && PHASES.indexOf(want) >= PHASES.indexOf("netted")) {
      const [ana, ben] = [await g.open("ana"), await g.open("ben", true)];
      await nettedRound(g, ana, ben);
      await Promise.all([ana.close(), ben.close()]);
    }
    return g;
  }

  /** What the browser keeps between beats: Ana's own payment list, and the amounts its wallets opened. */
  private static memory = (stage: Stage) => join(KEYS, `e2e-browser-${CHAIN_ID}-${stage.cast}.json`);
  async close() {
    await this.context.storageState({ path: Golden.memory(this.stage) });
    await this.context.close();
  }

  private cast(): CastInfo {
    const fay = keyOf("fay");
    const file = join(KEYS, "fay.json");
    if (!LOCAL || !fay || !existsSync(file)) return this.stage;
    // Local only: on chain 97 Fay's name and her 500 come from the recorded run bundled with the site.
    const { address } = privateKeyToAccount(fay);
    const { round } = JSON.parse(readFileSync(file, "utf8")) as { round: number };
    return {
      labels: { ...this.stage.labels, [address]: { label: "Fay" } },
      disclosed: { ...this.stage.disclosed, [disclosedKey(pool().pool, round)]: { joins: { [address]: "500000000" }, exits: {} } },
    };
  }

  /** A tab of one person. Everyone shares the browser, as in the recording; `stranger` is another browser. */
  async open(person: Person | "fay" | null, phone = false, context = this.context): Promise<Page> {
    const page = await context.newPage();
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    const key = person && keyOf(this.stage.keys[person] ?? person);
    if (person && !key) throw new Error(`there is no key for ${person}`);
    const { labels, disclosed } = this.cast();
    await watchPending(page);
    await page.addInitScript(
      ([k, c]) => {
        if (k) sessionStorage.setItem("float.testKey", k);
        sessionStorage.setItem("float.cast", c!);
      },
      [key, JSON.stringify({ labels, disclosed })] as const,
    );
    await page.goto("/#/app");
    if (key) await signedIn(page, privateKeyToAccount(key).address);
    return page;
  }

  /** Another browser, with a new wallet that has nothing to do with the cast. */
  async stranger(): Promise<Page> {
    const context = await this.browser.newContext({ baseURL: this.site, viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" });
    const page = await this.open(null, false, context);
    await page.getByTestId("wallet-throwaway").click();
    await expect(account(page)).toBeVisible();
    return page;
  }
}

/** Notes every pending state from the first load on, also those too short to look at, and when it began. */
export const watchPending = (page: Page) =>
  page.addInitScript(() => {
    const seen = new Set<string>();
    const log: { at: number; text: string }[] = [];
    Object.assign(window, { floatPending: seen, floatPendingLog: log });
    document.addEventListener("DOMContentLoaded", () =>
      new MutationObserver(() => {
        const now = [...document.querySelectorAll('[data-testid="pending-state"]')].map((e) => e.textContent ?? "");
        now.forEach((t) => seen.add(t));
        const text = now.join(" | ");
        if (text !== (log.at(-1)?.text ?? "")) log.push({ at: Date.now(), text });
      }).observe(document.body, { subtree: true, childList: true, characterData: true }),
    );
  });
/** The pending states a page has shown since it was opened. */
export const pendingSeen = (page: Page) => page.evaluate(() => [...((window as any).floatPending as Set<string>)].join(" | "));
/** How long the page showed `step` each time, in seconds. */
export async function pendingTimes(page: Page, step: string): Promise<number[]> {
  const log = (await page.evaluate(() => (window as any).floatPendingLog)) as { at: number; text: string }[];
  const out: number[] = [];
  let from: number | null = null;
  for (const { at, text } of log) {
    const on = text.includes(step);
    if (on && from === null) from = at;
    if (!on && from !== null) (out.push((at - from) / 1000), (from = null));
  }
  return out;
}
/** Encryption in this page, as its user waits for it. */
export async function recordEncryption(page: Page): Promise<void> {
  for (const s of await pendingTimes(page, "Encrypting on your device")) record("encrypt an amount in the browser", s);
}
/** By the chain's clock, from `close` to `settle`: the key network's decryption is inside it. */
export async function recordSettlement(id: number): Promise<void> {
  const { closedAt, settledBlock } = await readRound(chain, pool(), id);
  record("round closed to settled, by the chain's clock", Number((await chain.getBlock({ blockNumber: BigInt(settledBlock!) })).timestamp) - closedAt!);
}
/** "239.99 U" as a number, once the balance is open. */
export async function openBalance(page: Page): Promise<number> {
  await openWallet(page);
  await expect(page.getByTestId("show-balance").or(page.getByTestId("bal-pool")).first()).toBeVisible(SLOW);
  const pressed = (await page.getByTestId("show-balance").isVisible()) ? Date.now() : null;
  if (pressed) await page.getByTestId("show-balance").click();
  await expect(page.getByTestId("bal-pool")).toHaveText(/^\d+\.\d\d U$/, SLOW);
  if (pressed) record("Show my balance to the figures on screen", (Date.now() - pressed) / 1000);
  return parseFloat(await page.getByTestId("bal-pool").innerText());
}

/** Beat A2, Ana's side. Returns the time of the click and of "Sent". */
export async function payBen(g: Golden, ana: Page): Promise<{ clicked: number; sent: number }> {
  await tab(ana, "pay");
  await fillPay(ana, g.address("ben"), "80");
  const clicked = Date.now();
  await ana.getByTestId("pay").click();
  await expect(ana.getByTestId("sent-amount")).toHaveText("You paid Ben 80.00U", SLOW);
  return { clicked, sent: Date.now() };
}

/** Beat A3: Ben leaves with everything, Ana joins 200 beside Cy's 60 and Dee's 40, the keeper does the rest. */
export async function nettedRound(g: Golden, ana: Page, ben: Page): Promise<void> {
  const id = g.rounds.netted;
  await tab(ben, "leave");
  await ben.getByTestId("leave-everything").click();
  await ben.getByTestId("leave-all").click();
  await expect(ben.getByTestId("leaving")).toBeVisible(SLOW);
  await openRoundDetails(ben, id);
  await expect(roundPanel(ben, id).getByTestId("own-pending")).toContainText("Your 80.00 out", SLOW);
  await ana.bringToFront();
  await tab(ana, "add");
  await ana.getByTestId("add-to-pool-amount").fill("200");
  await ana.getByTestId("add-to-pool").click();
  await expect(ana.getByTestId("added")).toBeVisible(SLOW);
  await openRoundDetails(ana, id);
  await expect(roundPanel(ana, id).getByTestId("own-pending")).toContainText("Your 200.00 in", SLOW);
  await withKeeper(["--no-house"], async () => {
    await expect(roundPanel(ana, id).getByTestId("round-state"), "no keeper finished the round: is `ROUND_MIN_MEMBERS=4 pnpm keeper --loop --no-house` running?").toHaveText("settled", SLOW);
    for (const who of ["ana", "ben", "cy", "dee"] as const)
      await expect.poll(async () => (await memberInfo(id, g.address(who)))[2], { ...SLOW, message: `${who} is paid out` }).toBeGreaterThan(0n);
  }, { ROUND_MIN_SECONDS: "1", ROUND_MIN_MEMBERS: "4" });
}

/** A golden-path test asks for the stage with `golden.at("paid")`; the browser is saved and closed when the test ends. */
export const test = base.extend<{ golden: { at(want: Phase): Promise<Golden> } }>({
  golden: async ({ browser, baseURL }, use) => {
    const open: Golden[] = [];
    await use({ at: async (want) => (open.push(await Golden.at(want, browser, baseURL!)), open.at(-1)!) });
    for (const g of open) await g.close();
  },
});
export { expect };
export { roundPanel };
