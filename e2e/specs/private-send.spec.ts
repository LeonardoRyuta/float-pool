// A member's full way through private network mode: pay 1 U, join, close, open the round's net, settle, pay everyone out.
// It SENDS TRANSACTIONS with the published guest wallets, so it is skipped unless one of these is set:
//   FLOAT_NYM_DRY=1   reads, signatures and the forms filled in; nothing is pressed that sends. It wins over the next one
//   FLOAT_NYM_SEND=1  the real run
// and, on chain 97, FLOAT_SITE_URL (the public site) with FLOAT_SITE_COMMIT, which is checked against GitHub's deployment.
// FLOAT_NYM_ROUND=47 allows it to join round 47.
// FLOAT_SHOW_DIRECT=1 puts our own address, masked, beside the exit's. A real run on chain 97 writes its report and the
// list it is counted from to evidence/nym/; a dry run, a run that sent nothing and the mock chain write to out/nym-send/.
// The mock chain (VITE_FLOAT_CHAIN=local) has no mixnet: there it tries out the steps, not the route.
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { abis, getDeployment, readRound, type Address, type Deployment, type Flow } from "@float/core";
import { createPublicClient, custom, formatEther, formatGwei, type Hex, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet, hardhat } from "viem/chains";
import { GAS } from "../../scripts/lib/gas";
import { offTheClock } from "../clock";
import { expect, LOCAL, RPC, test } from "../fixtures";
import * as mock from "../local";
import { directRow, maskAddress } from "../mask";
import { go } from "../pages/entry";
import { deployedCommit, gatewaysOf, modeOf, routeProblems } from "../send-checks";

const MODE = modeOf(process.env);
const SEND = MODE === "send";
const DRY = MODE === "dry";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DIRECTORY = "validator.nymtech.net";
const ECHO = "https://api.ipify.org";
const PROTECTED_ROUND = 47;
const JOIN = "25.00";
const PAY = "1.00";
const UNITS = 1_000_000n;
const LONG = 900_000;

type Guest = { address: Address; privateKey: Hex; label: string };
type Step = { step: string; wallet: string; result: string; seconds?: number };

/** Why this round may not be joined, or nothing. Round 47 needs to be named; a named round has to be the open one. */
function roundRefusal(open: number, named: string | undefined): string | undefined {
  if (named !== undefined && Number(named) !== open) return `FLOAT_NYM_ROUND is ${named}, but the open round is ${open}`;
  if (open === PROTECTED_ROUND && named === undefined) return `the open round is ${PROTECTED_ROUND}, which is only joined with FLOAT_NYM_ROUND=${PROTECTED_ROUND}`;
}

/** Test BNB a wallet must hold before the first transaction: what its steps are expected to cost, and half as much again. */
const needed = (gas: number, price: bigint) => (BigInt(gas) * price * 3n) / 2n;

const stripQuery = (url: string) => url.split(/[?#]/)[0]!;
/** The browser's own network log, cut down to method and address of each request it started. No header and no IP stays. */
function requestsOf(netlog: string): { method: string; url: string }[] {
  const text = readFileSync(netlog, "utf8");
  let log: any;
  try { log = JSON.parse(text); } catch { log = JSON.parse(text.replace(/,\s*$/, "") + "]}"); }
  const started = log.constants.logEventTypes.URL_REQUEST_START_JOB;
  return log.events
    .filter((e: any) => e.type === started && /^(http|ws)/.test(e.params?.url ?? ""))
    .map((e: any) => ({ method: e.params.method ?? "", url: stripQuery(e.params.url) }));
}

test.describe("private send", () => {
  // Never a second try by itself, whatever the command line says: it would send again.
  test.describe.configure({ retries: 0 });
  if (LOCAL) mock.onLocalChain();

  test("a dry run wins over the send flag", () => {
    expect(modeOf({ FLOAT_NYM_SEND: "1", FLOAT_NYM_DRY: "1" })).toBe("dry");
    expect(modeOf({ FLOAT_NYM_SEND: "1", FLOAT_NYM_DRY: "true" })).toBe("dry");
    expect([modeOf({ FLOAT_NYM_SEND: "1" }), modeOf({ FLOAT_NYM_DRY: "1" }), modeOf({})]).toEqual(["send", "dry", "off"]);
  });

  test("a commit the site was not built from stops the run", async () => {
    const sha = "de8203100000000000000000000000000000000a";
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 28, 19, minute));
    const github = (changed: number, state = "success") => (async (url: string) => {
      if (url.includes("/statuses")) return Response.json([{ state, created_at: at(40).toISOString() }]);
      if (url.includes("/deployments")) return Response.json([{ sha, created_at: at(39).toISOString(), statuses_url: "x/statuses" }]);
      return new Response("", { headers: { "last-modified": at(changed).toUTCString() } });
    }) as typeof fetch;
    const site = "https://leonardoryuta.github.io/float-pool/";
    expect(await deployedCommit(site, "de82031", github(39))).toBe(sha);
    await expect(deployedCommit(site, "28f214a", github(39))).rejects.toThrow(/newest deployment of the site is de82031/);
    await expect(deployedCommit(site, "0000000-not-a-commit", github(39))).rejects.toThrow(/hex digits/);
    await expect(deployedCommit(site, undefined, github(39))).rejects.toThrow(/FLOAT_SITE_COMMIT/);
    await expect(deployedCommit(site, "de82031", github(2))).rejects.toThrow(/is not from the deployment/);
    await expect(deployedCommit(site, "de82031", github(39, "in_progress"))).rejects.toThrow(/has not succeeded/);
    await expect(deployedCommit("http://localhost:4173/", "de82031", github(39))).rejects.toThrow(/only/);
  });

  test("a route with nothing recorded, or a socket to a stranger, does not pass", () => {
    const gateways = gatewaysOf([{ description: { declared_role: { entry: true }, mixnet_websockets: { wss_port: 9001 }, host_information: { hostname: "gw.example", ip_address: ["192.0.2.1"] } } }]);
    const good = {
      site: "site.example", directory: "validator.nymtech.net", gateways,
      requests: ["https://site.example/", "https://validator.nymtech.net/api", "wss://gw.example:9001/"].map((url) => ({ url })),
      pages: [{ wallet: "Guest 1", flows: [{ via: "mixnet", host: "node" }, { via: "site", host: "keys" }] }],
    };
    expect(routeProblems(good)).toEqual([]);
    const fails = (change: Partial<typeof good>) => routeProblems({ ...good, ...change }).join("; ");
    expect(fails({ requests: [] })).toMatch(/no request for the site.*directory.*no gateway socket/);
    expect(fails({ pages: [{ wallet: "Guest 1", flows: [] }] })).toContain("counted no request");
    expect(fails({ pages: [] })).toContain("no page was opened");
    expect(fails({ pages: [{ wallet: "Guest 1", flows: [{ via: "direct", host: "node" }] }] })).toContain("did not go through the mixnet");
    expect(fails({ requests: [...good.requests, { url: "wss://node.example/" }] })).toContain("somebody else: node.example:443");
    expect(fails({ requests: [...good.requests, { url: "https://node.example/" }] })).toContain("somebody else: node.example");
  });

  // The rules above are no use unless the run asks them. This starts the file again with other variables and reads what it did.
  test("the run uses the guards: a dry run wins, the commit is checked, the route's verdict fails it", async ({}, info) => {
    test.skip(!LOCAL, "needs the mock chain's set-up");
    test.setTimeout(240_000);
    const again = (title: string, env: Record<string, string>) =>
      new Promise<string>((done) =>
        execFile(
          process.execPath,
          [join(ROOT, "e2e/node_modules/@playwright/test/cli.js"), "test", "private-send", "-g", title, "--reporter=list", "--output", mkdtempSync(join(tmpdir(), "float-again-"))],
          // FLOAT_SITE_URL: the page that is already served, so that the second run builds and starts none.
          { cwd: join(ROOT, "e2e"), env: { ...process.env, FLOAT_SITE_URL: info.project.use.baseURL!, FLOAT_NYM_SEND: "", FLOAT_NYM_DRY: "", ...env } },
          (_error, stdout, stderr) => done(stdout + stderr),
        ));
    const [both, unconfirmed] = await offTheClock("two more runs of this file", () => Promise.all([
      again("with an empty wallet", { FLOAT_NYM_SEND: "1", FLOAT_NYM_DRY: "1" }),
      again("pay, join", { VITE_FLOAT_CHAIN: "", FLOAT_NYM_DRY: "1", FLOAT_SITE_COMMIT: "abcdef0" }),
    ]));
    // Only a real run has this test: with both flags set it has to be skipped, not run.
    expect(both).toMatch(/1 skipped/);
    // As a chain-97 run against a page that is not the public site: it must end at the commit check, before any browser.
    expect(unconfirmed).toContain("The commit of the site could not be confirmed");
    // A private run cannot be had without the mixnet, so for the route's verdict the source is read.
    const source = readFileSync(join(ROOT, "e2e/specs/private-send.spec.ts"), "utf8").replace(/\r/g, "");
    expect(source).toMatch(/^ {6}unshown = routeProblems\(/m);
    expect(source).toMatch(/^ {2}expect\(unshown, "[^"]*"\)\.toEqual\(\[\]\);$/m);
  });

  test("no report holds a whole address of ours", () => {
    expect([maskAddress("203.0.113.7"), maskAddress("2001:db8:85a3::8a2e:370:7334")]).toEqual(["203.0.x.x", "2001:db8:x:x"]);
    const kept = process.env.FLOAT_SHOW_DIRECT;
    const rows = ["", "1"].map((yes) => ((process.env.FLOAT_SHOW_DIRECT = yes), directRow("203.0.113.7")));
    if (kept === undefined) delete process.env.FLOAT_SHOW_DIRECT; else process.env.FLOAT_SHOW_DIRECT = kept;
    expect(rows).toEqual(["ours, not recorded", "203.0.x.x (ours, the rest hidden)"]);
    const folder = join(ROOT, "evidence/nym");
    for (const name of readdirSync(folder).filter((n) => n.endsWith(".md")))
      for (const [, shown] of readFileSync(join(folder, name), "utf8").matchAll(/^\| Direct \| (.+) \|$/gm))
        // 203.0.113.0/24 is set aside for examples: the first report put one in place of ours.
        expect(shown, name).toMatch(/not recorded|x\.x|x:x|^203\.0\.113\.\d+ \(ours, replaced\)$/);
    expect(roundRefusal(47, undefined)).toContain("FLOAT_NYM_ROUND=47");
    expect([roundRefusal(47, "47"), roundRefusal(48, undefined)]).toEqual([undefined, undefined]);
    expect(roundRefusal(48, "47")).toContain("the open round is 48");
  });

  test.describe("run", () => {
    test.skip(!SEND && !DRY, "sends transactions: set FLOAT_NYM_DRY=1 or FLOAT_NYM_SEND=1");
    test.skip(!LOCAL && !process.env.FLOAT_SITE_URL, "set FLOAT_SITE_URL to the site to run against");

    test("pay, join and finish a round", async ({}, info) => {
      test.setTimeout(3_600_000);
      await run(info.project.use.baseURL!);
    });

    test("with an empty wallet it stops before the first transaction and says what is missing", async ({}, info) => {
      test.skip(!LOCAL || !SEND, "mock chain, with FLOAT_NYM_SEND=1");
      const nonces = async () => Promise.all(guests().map((g) => mock.pc.getTransactionCount({ address: g.address })));
      for (const g of guests()) await mock.pc.request({ method: "hardhat_setBalance", params: [g.address, "0x0"] } as never);
      const before = await nonces();
      await expect(run(info.project.use.baseURL!, { fund: false })).rejects.toThrow(/Stopped before the first transaction:.*test BNB is missing/s);
      expect(await nonces()).toEqual(before);
    });
  });
});

/** The mock chain's build has no guest wallets: this run makes three of its own and hands them to its page. */
const MOCK_GUESTS: Guest[] = [1, 2, 3].map((i) => {
  const privateKey = generatePrivateKey();
  return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${i}` };
});
function guests(): Guest[] {
  return LOCAL ? MOCK_GUESTS : JSON.parse(readFileSync(join(ROOT, "web/public/guest-wallets.json"), "utf8"));
}

async function run(base: string, { fund = true } = {}) {
  if (DRY && process.env.FLOAT_NYM_SEND) console.log("FLOAT_NYM_DRY and FLOAT_NYM_SEND are both set: this is a dry run and sends nothing.");
  // Before a browser is even started: a wrong commit or address of the site ends the run here.
  const commit = LOCAL ? undefined : await deployedCommit(base, process.env.FLOAT_SITE_COMMIT);
  const nodes: any[] = LOCAL ? [] : (await (await fetch(`https://${DIRECTORY}/api/v1/nym-nodes/described?per_page=3000`)).json()).data;
  const d: Deployment = LOCAL ? mock.d : getDeployment("main", 97);
  const chain = LOCAL ? hardhat : bscTestnet;
  if (LOCAL && fund) for (const g of guests()) await mock.giveBalance(privateKeyToAccount(g.privateKey), 60n);

  const started = new Date();
  const stamp = started.toISOString().replace(/\D/g, "").slice(0, 14);
  let folder = "out/nym-send"; // evidence/nym only once something was really sent on chain 97
  const name = `${SEND ? "send" : "dry"}-${stamp}`;
  // The browser's full network log holds addresses of this computer: it lives here only until it is cut down.
  const scratch = mkdtempSync(join(tmpdir(), "float-netlog-"));
  const netlog = join(scratch, "netlog.json");
  const browser = await chromium.launch({ args: [`--log-net-log=${netlog}`] });

  const steps: Step[] = [];
  const say = (text: string) => console.log(`      ${new Date().toISOString().slice(11, 19)} ${text}`);
  const note = (step: Step) => (steps.push(step), say(`${step.wallet}: ${step.step}: ${step.result}`));
  // Through the mixnet one action can take many minutes; on the mock chain one that does has hung.
  const patience = LOCAL ? 90_000 : LONG;
  const flows: (Flow & { wallet: string })[] = [];
  const open: { guest: Guest; context: BrowserContext; page: Page }[] = [];
  const served = new Set<string>();
  const hashes: { wallet: string; title: string; hash: Hex; status?: string; block?: number; at?: string }[] = [];
  const notes: string[] = [];
  let failure: string | undefined;
  let unshown: string[] = []; // why the route is not shown, in private mode
  const nonces = new Map<string, number>();
  const unread: string[] = [];
  let sentSomething = false;
  let exit: { through: string; direct: string; node: string } | undefined;
  let pc!: PublicClient;
  let roundId = 0;

  /** This page's own `fetch`: in private mode through the mixnet, so that no read here leaves from this computer directly. */
  const clientOn = (page: Page) =>
    createPublicClient({
      chain,
      transport: custom({
        async request({ method, params }) {
          const answer = await page.evaluate(async ([url, body]) => (await fetch(url!, { method: "POST", headers: { "content-type": "application/json" }, body })).json(),
            [RPC, JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })]);
          if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
          return answer.result;
        },
      }),
    }) as PublicClient;

  async function signedIn(guest: Guest): Promise<Page> {
    const known = open.find((o) => o.guest.address === guest.address);
    if (known) return known.page;
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: "block" });
    if (LOCAL) await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: MOCK_GUESTS }));
    const page = await context.newPage();
    page.setDefaultTimeout(patience);
    open.push({ guest, context, page });
    const t = Date.now();
    await page.goto(new URL(`?guest=${guest.address}${LOCAL ? "" : "&route=nym"}#/wallet`, base.replace(/\/*$/, "/")).href);
    if (!LOCAL) await expect(page.getByTestId("network-strip")).toHaveAttribute("data-phase", "ready", { timeout: patience });
    await expect(page.getByTestId("signer-address")).toHaveText(guest.address, { timeout: patience });
    for (const src of await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean))) served.add(new URL(src).pathname);
    note({ step: "open the app", wallet: guest.label, result: "ok", seconds: (Date.now() - t) / 1000 });
    return page;
  }

  /** Waits for what a press should bring, or for the app saying that it did not. */
  async function until(page: Page, what: string, done: () => Promise<boolean>) {
    const deadline = Date.now() + patience;
    for (;;) {
      if (await done().catch(() => false)) return;
      const error = page.getByTestId("action-error");
      if (await error.count()) throw new Error(`${what}: the app says "${await error.first().innerText()}"`);
      if (Date.now() > deadline) throw new Error(`${what}: not seen within ${patience / 1000} s`);
      await page.waitForTimeout(2_000);
    }
  }

  /** The only way anything is sent. */
  async function send(step: string, guest: Guest, page: Page, press: () => Promise<void>, done: () => Promise<boolean>) {
    if (!SEND) throw new Error("a dry run sends nothing");
    if (!LOCAL && !sentSomething) {
      // Nothing is sent unless what is to show the route is being written.
      const counted = await page.evaluate(() => (window as any).floatRouteState?.().flows.length ?? 0);
      const logged = (() => { try { return statSync(netlog).size; } catch { return 0; } })();
      if (!counted || !logged) throw new Error(`Stopped before the first transaction: ${counted ? "the browser writes no network log" : "the page counts no requests"}.`);
    }
    if (!nonces.size) for (const g of guests()) nonces.set(g.label, await pc.getTransactionCount({ address: g.address }));
    const t = Date.now();
    say(`${guest.label}: ${step}: pressing`);
    sentSomething = true;
    try {
      await press();
      await until(page, step, done);
    } catch (error) {
      note({ step, wallet: guest.label, result: "FAILED", seconds: (Date.now() - t) / 1000 });
      throw error;
    }
    note({ step, wallet: guest.label, result: "ok", seconds: (Date.now() - t) / 1000 });
  }

  const sealed = async (page: Page, id: string) => BigInt(Math.round(parseFloat((await page.getByTestId(id).innerText()).replace(/,/g, "")) * 1e6));
  async function showBalance(guest: Guest): Promise<Page> {
    const page = await signedIn(guest);
    const t = Date.now();
    await go(page, "#/wallet");
    await page.getByTestId("show-balance").or(page.getByTestId("bal-total")).first().waitFor({ timeout: patience });
    if (await page.getByTestId("show-balance").isVisible()) await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-total")).toBeVisible({ timeout: patience });
    await expect(page.getByTestId("bal-updating")).toHaveCount(0, { timeout: patience });
    note({ step: "open the balance (a signature)", wallet: guest.label, result: "ok", seconds: (Date.now() - t) / 1000 });
    return page;
  }

  try {
    // 0. Read, decide, and refuse before anything is sent.
    const all = guests();
    const first = await signedIn(all[0]!);
    pc = clientOn(first);
    const pool = <T>(functionName: "currentRound" | "minMembers") => pc.readContract({ address: d.pool, abi: abis.pool, functionName }) as Promise<T>;
    roundId = Number(await pool("currentRound"));
    const minMembers = Number(await pool("minMembers"));
    const round = await readRound(pc, d, roundId);
    const price = await pc.getGasPrice();
    const bnb = new Map<Address, bigint>();
    for (const g of all) bnb.set(g.address, await pc.getBalance({ address: g.address }));
    const richest = [...all].sort((a, b) => Number(bnb.get(b.address)! - bnb.get(a.address)!));
    const outside = richest.filter((g) => !round.members.includes(g.address));
    const member = outside[0];
    const others = outside.slice(1, Math.max(1, minMembers - round.members.length));
    const problems: string[] = [];
    const refused = roundRefusal(roundId, process.env.FLOAT_NYM_ROUND);
    if (refused) problems.push(refused);
    if (round.state !== "open") problems.push(`round ${roundId} is ${round.state}`);
    if (!member || round.members.length + 1 + others.length < minMembers) problems.push(`round ${roundId} has ${round.members.length} members and not enough guest wallets are outside it to make ${minMembers}`);
    if (member) {
      const payee = all.find((g) => g.address !== member.address)!;
      const size = round.members.length + others.length + 1;
      const wants = new Map<Guest, number>([[member, GAS.pay + GAS.join + GAS.close + GAS.settle + size * GAS.claim], ...others.map((g): [Guest, number] => [g, GAS.join])]);
      notes.push(`Plan: ${member.label} pays ${PAY} U to ${payee.label}. ${[...others, member].map((g) => g.label).join(", then ")} ${others.length ? "join" : "joins"} round ${roundId} with ${JOIN} U${others.length ? " each" : ""} (${round.members.length} members now, ${minMembers} needed). ${member.label} then finishes it and pays ${size} members out. Gas price read: ${formatGwei(price)} gwei.`);
      for (const [g, gas] of wants) {
        const missing = needed(gas, price) - bnb.get(g.address)!;
        notes.push(`${g.label} holds ${formatEther(bnb.get(g.address)!)} test BNB; its steps need ${formatEther(needed(gas, price))} with half as much to spare.`);
        if (missing > 0n) problems.push(`${g.label} (${g.address}): ${formatEther(missing)} test BNB is missing`);
      }
      const stop = () => {
        if (problems.length && SEND) throw new Error(`Stopped before the first transaction: ${problems.join("; ")}.`);
      };
      stop();
      for (const g of wants.keys()) {
        // A wallet with no balance at all has nothing to open, and the page shows no button for it.
        const handles = await Promise.all([d.dollars, d.shares].map((address) => pc.readContract({ address, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [g.address] })));
        if (handles.some((h) => BigInt(h as Hex) === 0n)) {
          problems.push(`${g.label} has no private dollars or no pool balance yet`);
          continue;
        }
        const page = await showBalance(g);
        const hidden = await sealed(page, "bal-private-dollars");
        if (hidden < 25n * UNITS) problems.push(`${g.label} holds less than ${JOIN} private U, which its join needs`);
        if (g === member && (await sealed(page, "bal-pool")) < UNITS) problems.push(`${g.label} has less than ${PAY} U in the pool to pay from`);
      }
      stop();
      if (DRY) notes.push(problems.length ? `A real run would stop before the first transaction: ${problems.join("; ")}.` : "None of the checks before the first transaction would stop a real run.");

      const page = await signedIn(member);
      pc = clientOn(page);
      // The payment needs no round.
      await mock.tab(page, "pay");
      await page.getByTestId("pay-to").fill(payee.address);
      await page.getByTestId("pay-amount").fill(PAY);
      if (DRY) {
        await expect(page.getByTestId("pay")).toBeEnabled({ timeout: patience });
        note({ step: "pay: form filled, not pressed", wallet: member.label, result: "ok" });
        await mock.tab(page, "add");
        await page.getByTestId("add-to-pool-amount").fill(JOIN);
        await expect(page.getByTestId("add-to-pool")).toBeVisible({ timeout: patience });
        note({ step: "join: form filled, not pressed", wallet: member.label, result: "ok" });
        await go(page, `#/round/${roundId}`);
        const finishable = await page.getByTestId("close-round").or(page.getByTestId("finish-round")).count();
        note({ step: `finish round ${roundId}: button ${finishable ? "there" : "not there yet"}, not pressed`, wallet: member.label, result: "ok" });
      } else {
        await send("pay", member, page, () => page.getByTestId("pay").click(), async () => (await page.getByTestId("sent-amount").count()) > 0);
        for (const g of [...others, member]) {
          const p = await signedIn(g);
          await mock.tab(p, "add");
          await p.getByTestId("add-to-pool-amount").fill(JOIN);
          await send(`join round ${roundId}`, g, p, () => p.getByTestId("add-to-pool").click(), async () => (await readRound(clientOn(p), d, roundId)).members.includes(g.address) && (await p.getByTestId("added").count()) > 0);
        }
        await page.bringToFront();
        await go(page, `#/round/${roundId}`);
        await send(`close, open the net, settle and pay out round ${roundId}`, member, page, () => page.getByTestId("close-round").click(), async () => {
          const now = await readRound(pc, d, roundId);
          if (now.state !== "settled") return false;
          for (const m of now.members) {
            const pending = (await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(roundId), m] })) as readonly Hex[];
            if (pending.some((h) => BigInt(h) !== 0n)) return false;
          }
          // Until the app is done too, so that its last hash is in its list.
          return (await page.getByTestId("close-round").or(page.getByTestId("finish-round")).count()) === 0;
        });
      }
    } else if (SEND) throw new Error(`Stopped before the first transaction: ${problems.join("; ")}.`);
    else notes.push(`A real run would stop before the first transaction: ${problems.join("; ")}.`);

    // The address an echo service sees, asked by this computer and through the page's tunnel.
    if (!LOCAL) {
      const page = open.at(-1)!.page;
      const direct = (await (await fetch(ECHO)).text()).trim();
      const through = (await page.evaluate(async (u) => (await fetch(u)).text(), ECHO)).trim();
      expect(through === direct, "the echo service sees another address").toBe(false);
      const node = nodes.find((n) => n.description.declared_role.exit_ipr && n.description.host_information.ip_address.includes(through));
      expect(!!node, "the address through the tunnel is an exit in Nym's directory").toBe(true);
      exit = { through, direct, node: `${node.node_id}, ${node.description.host_information.hostname}` };
    }
  } catch (error) {
    failure = String((error as Error).message ?? error).split("\n").slice(0, 3).join(" ");
    throw error;
  } finally {
    // Whatever happened, what was sent and asked is written down.
    const pages: { wallet: string; flows: Flow[] }[] = [];
    for (const { guest, page } of open) {
      await page.waitForTimeout(1_000).catch(() => {});
      const got = await page.evaluate((who) => ({
        flows: (window as any).floatRouteState?.().flows ?? [],
        activity: JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("float.activity") && k.toLowerCase().includes(who)) ?? "") ?? "[]"),
      }), guest.address.toLowerCase()).catch(() => (unread.push(guest.label), { flows: [], activity: [] }));
      pages.push({ wallet: guest.label, flows: got.flows });
      flows.push(...got.flows.map((f: Flow) => ({ ...f, wallet: guest.label })));
      for (const a of [...got.activity].reverse()) hashes.push({ wallet: guest.label, title: a.title, hash: a.hash });
      if (got.flows.length >= 2_000) notes.push(`The page keeps its last 2,000 requests only; ${guest.label}'s list is cut.`);
    }
    for (const h of hashes) {
      const receipt = open[0] && (await clientOn(open[0].page).getTransactionReceipt({ hash: h.hash }).catch(() => undefined));
      if (!receipt) continue;
      const block = await clientOn(open[0]!.page).getBlock({ blockNumber: receipt.blockNumber }).catch(() => undefined);
      Object.assign(h, { status: receipt.status, block: Number(receipt.blockNumber), at: block && new Date(Number(block.timestamp) * 1000).toISOString() });
    }
    hashes.sort((a, b) => (a.block ?? Infinity) - (b.block ?? Infinity));
    const counts: string[] = [];
    for (const [label, before] of nonces) {
      const after = await clientOn(open[0]!.page).getTransactionCount({ address: guests().find((g) => g.label === label)!.address }).catch(() => undefined);
      counts.push(`${label} ${before} and ${after ?? "not read"}`);
    }
    await browser.close();
    let browserRequests: { method: string; url: string }[] = [];
    try { browserRequests = requestsOf(netlog); } catch (error) { notes.push(`The browser's network log could not be read: ${String((error as Error).message)}`); }
    rmSync(scratch, { recursive: true, force: true });
    if (!LOCAL) {
      unshown = routeProblems({ requests: browserRequests, pages, site: new URL(base).host, directory: DIRECTORY, gateways: gatewaysOf(nodes) });
      if (unread.length) unshown.push(`the pages of ${unread.join(", ")} could not be read at the end`);
      // The site may have been deployed again while this ran.
      await deployedCommit(base, process.env.FLOAT_SITE_COMMIT).catch((error) => unshown.push(String(error.message)));
    }

    const data = {
      mode: SEND ? "send" : "dry", chainId: chain.id, route: LOCAL ? "direct (mock chain)" : "nym", started: started.toISOString(),
      site: base, commit: commit ?? "none: mock chain", routeProblems: unshown, served: [...served], round: roundId, steps, transactions: hashes,
      browserRequests, flows,
    };
    const json = JSON.stringify(data, null, 1);
    if (exit) expect(json.includes(exit.direct), "our own address stays out of the list").toBe(false);
    if (sentSomething && !LOCAL) folder = "evidence/nym";
    mkdirSync(join(ROOT, folder), { recursive: true });
    const file = join(ROOT, folder, `${name}.json`);
    writeFileSync(file, json + "\n");
    const count = execFileSync(process.execPath, [join(ROOT, "tools/nym-count.mjs"), file], { encoding: "utf8" });
    const result = [failure?.replace(/\.$/, ""), ...unshown].filter(Boolean).join("; ");
    const publicDecrypts = flows.filter((f) => f.via === "mixnet" && f.what === "/v2/public-decrypt" && !f.error).length;
    const report = [
      `# ${SEND ? "Private mode, full path" : "DRY RUN, nothing sent: private mode, full path"}, ${started.toISOString()}`, "",
      `- Site: ${base}`,
      LOCAL ? "- Commit: none, a local build" : `- Commit the site was built from: ${commit} (GitHub's newest github-pages deployment; the page served dates from it)`,
      `- Served script: ${data.served.join(", ")}`,
      `- ${LOCAL ? "Mock chain 31337: no mixnet, so this says nothing about the route" : "BSC testnet (chain 97), private network mode on, published guest wallets of ours"}. Chromium without a window on one desktop computer.`,
      `- Result: ${result ? `FAILED: ${result}` : SEND ? "every step done" : "dry run finished"}. ${sentSomething ? "" : "No transaction was sent."}`,
      "", ...notes,
      "", "## Steps", "", "| Step | Wallet | Result | Seconds |", "|---|---|---|---:|", ...steps.map((s) => `| ${s.step} | ${s.wallet} | ${s.result} | ${s.seconds?.toFixed(1) ?? ""} |`),
      "", "## Transactions", "", ...(hashes.length
        ? ["Listed by the app in each wallet's browser, in the order of their blocks.", "", "| Block time | Wallet | What | Transaction | Receipt |", "|---|---|---|---|---|", ...hashes.map((h) => `| ${h.at ?? "not read"} | ${h.wallet} | ${h.title} | \`${h.hash}\` | ${h.status ?? "not read"} |`)]
        : ["None listed by the app."]),
      ...(counts.length ? ["", `Each wallet's count of sent transactions, before the first press and at the end: ${counts.join(", ")}. Guest wallets are public, so others can move these too.`] : []),
      "", ...(LOCAL ? [] : [`Requests for \`/v2/public-decrypt\` through the mixnet that got a response (of any HTTP status): ${publicDecrypts}.`, ""]),
      "## Address seen by api.ipify.org", "",
      ...(exit ? ["| Way | Address |", "|---|---|", `| Direct | ${directRow(exit.direct)} |`, `| Mixnet | ${exit.through} |`, "", `They differ, and Nym's directory lists ${exit.through} as exit node ${exit.node}.`] : ["Not asked."]),
      "", "## Counted", "", `\`node tools/nym-count.mjs ${folder}/${name}.json\`. ${unshown.length ? "These counts do NOT show the route; see the result above." : "The file holds every request the browser started (method and address without its query, from its own network log) and the requests each page still held at the end, its reads for this script included: a page that reloads itself for another gateway loses its earlier list, and keeps 2,000 at most."}`, "", "```", count.trimEnd(), "```", "",
    ].join("\n");
    if (exit) expect(report.includes(exit.direct), "our own address stays out of the report").toBe(false);
    writeFileSync(join(ROOT, folder, `${name}.md`), report);
    console.log(report);
    console.log(`Written: ${folder}/${name}.md`);
    if (DRY) expect(flows.filter((f) => /eth_sendRawTransaction|input-proof/.test(f.what)), "a dry run sends nothing").toEqual([]);
  }

  // Written first, then failed: a run that cannot show its route is not a pass.
  expect(unshown, "what keeps the route from being shown").toEqual([]);
}
