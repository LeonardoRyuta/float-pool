// pnpm capture [--dry-run|--local]
// Records beats A1 to A9 on the real page with a freshly staged cast (`pnpm demo:stage --fresh` first): one clip and one
// screenshot per beat, the waits in cuts.json, and the silent cut demo-cut.mp4. On chain 97 the output is
// evidence/capture/. The site is FLOAT_SITE_URL, or this tree built and served here. Every action is a real click by a
// wallet of ours; the keeper runs without the house while this records, and is stopped at the end.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { abis, allDeployments, exchangeRate, readRound, readRoundTxs, sharesToDollars, txUrl, type Hash } from "@float/core";
import { rpcUrls, setting } from "@float/core/node";
import { recentHouseKeepers } from "../keeper/log.js";
import { readStage, type CastName } from "../keeper/stage.js";
import { args, DRY, env, fail, finish, LOCAL, outPath, preflight, reason, recordedRuns, ROOT, say, shown, start, writeText, zamaOf } from "./lib/common.js";
import { cutBeat, joinCuts, LIMIT, lengthOf, PANE, seconds, segments, type Beat, type Wait } from "./lib/film.js";
import { rawKey } from "./lib/key.js";

if (args.length) fail("usage: pnpm capture [--dry-run|--local]");
await start("capture");

const FACE = { x: 1440, y: 0, width: 480, height: 300 };
const DESK = { width: 1920, height: 1080 };
const PHONE = { width: 390, height: 844 };
const TITLES: Record<string, string> = {
  A1: "Paying from Venus in public, and the same payment here", A2: "Ana pays Ben; his phone reads it", A3: "The netted round",
  A4: "The settlement and a sealed leave, on the explorer", A5: "Dee leaves alone: the round is held", A6: "Ana's balance beside what an outsider sees",
  A7: "The aged position", A8: "Ben cashes out part", A9: "If something fails, limits, replay",
};
const TIMEOUT = 300_000;

const stage = readStage();
if (!stage && !DRY) fail("no staged cast: run `pnpm demo:stage --fresh` first");
const d = stage && allDeployments(env.CHAIN_ID).find((x) => env.sameAddress(x.pool, stage.pool));
if (stage && !d) fail(`the staged cast belongs to pool ${stage.pool}, which is not a deployment here: run \`pnpm demo:stage --fresh\` again`);
const keyOf = (name: CastName) => stage?.keys[name] ?? name;

// ---------------------------------------------------------------- everything the nine beats need, before anything is sent

const borrow = (pkg: string, name: string) => import(pathToFileURL(createRequire(join(ROOT, pkg, "package.json")).resolve(name)).href);
const playwright = await borrow("e2e", "@playwright/test");
const { chromium } = playwright.default ?? playwright;
const ROUND = d ? Number(await env.pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" })) : 0;

/** What a wallet holds in the pool, in dollar units. Its own decryption; sends nothing. */
async function inPool(name: string): Promise<bigint> {
  const handle = await env.shareHandle(env.who(name).address);
  if (/^0x0*$/.test(handle)) return 0n;
  return sharesToDollars(await (await zamaOf(name)).userDecrypt(handle, d!.shares), await exchangeRate(env.pc, d!.vToken));
}

/** Each entry says what is missing and what to run. A beat that waits for something absent would hang for five minutes. */
async function missing(): Promise<string[]> {
  const out: string[] = [];
  if (spawnSync("ffmpeg", ["-version"]).status !== 0) out.push("ffmpeg is not on the PATH: install it");
  if (!existsSync(chromium.executablePath())) out.push("the browser is not installed: run `pnpm --filter ./e2e exec playwright install chromium`");
  if (!stage || !d) return out;
  const flag = LOCAL ? " --local" : "";
  if (recentHouseKeepers(env.CHAIN_ID, 60).length) out.push("a house keeper was active in the last minute: `pnpm demo:stage --fresh` stops it");
  const { members } = await readRound(env.pc, d, ROUND);
  const staged = members.length === 2 && (["cy", "dee"] as const).every((n) => members.some((m) => env.sameAddress(m, env.who(keyOf(n)).address)));
  if (!staged) out.push(`round ${ROUND} should hold the joins of Cy and Dee and nothing else: run \`pnpm demo:stage --fresh${flag}\``);
  // An earlier recording that stopped after A2 leaves the round as it was, but Ana has paid.
  else if ((await inPool(keyOf("ana"))) < 119n * env.DOLLAR || (await inPool(keyOf("ben"))) > 0n)
    out.push(`Ana should hold 120 and Ben nothing, but this cast has been used: run \`pnpm demo:stage --fresh${flag}\``);
  if (!env.hasKey("fay") || (await inPool("fay")) === 0n)
    out.push(
      "Fay has no pool balance, and beat A7 shows it. `pnpm proof` gives her one and needs an empty round, so it comes before the staging: " +
        (LOCAL
          ? "restart `pnpm local`, then run `pnpm proof --local`, `pnpm demo:stage --fresh --local` and `pnpm capture --local`" +
            (env.hasKey("fay") ? "" : ". There is no fay.key in FLOAT_KEYS_DIR: on the mock chain any new private key will do for fay.key, gus.key and hal.key")
          : "run `pnpm proof`, `pnpm demo:stage --fresh` and `pnpm capture`"),
    );
  return out;
}
const lacking = await missing();
if (lacking.length) {
  const text = `capture cannot start:\n${lacking.map((l) => `- ${l}`).join("\n")}`;
  if (!DRY) fail(`${text}\nNothing sent.`);
  say(`${text}\nA real run would stop here.`);
}

await preflight({
  deployer: [], keeper: ["close", "settle", "claim", "claim", "claim", "claim"],
  [keyOf("ana")]: ["pay", "join"], [keyOf("ben")]: ["leave", "cashOutRequest", "cashOutFinalize"], [keyOf("dee")]: ["leave", "takeBack"],
});
if (!stage || !d) fail("no staged cast");

const OUT = outPath("capture");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const RPC = LOCAL ? setting("FLOAT_LOCAL_RPC") || rpcUrls(31337)[0]! : rpcUrls(97)[0]!;

// ---------------------------------------------------------------- the site, the keeper, the browser

const closers: (() => unknown)[] = [];

async function site(): Promise<string> {
  const live = setting("FLOAT_SITE_URL");
  if (live) return live.replace(/\/?$/, "/");
  process.env.VITE_FLOAT_CHAIN = LOCAL ? "local" : "";
  process.env.VITE_FLOAT_RPC_URL = RPC;
  const vite = await borrow("web", "vite");
  const root = join(ROOT, "web");
  const outDir = join(ROOT, "out", "capture-site");
  say("building the site");
  await vite.build({ root, logLevel: "error", build: { outDir, emptyOutDir: true } });
  const server = await vite.preview({ root, logLevel: "error", build: { outDir }, preview: { port: 0, host: "127.0.0.1" } });
  closers.push(() => server.close());
  return server.resolvedUrls.local[0];
}

function keeper(): ChildProcess {
  const child = spawn(process.execPath, ["--import", "tsx", "keeper/index.ts", "--loop", "--no-house", "--max-seconds", "3000", ...(LOCAL ? ["--local"] : [])], {
    cwd: ROOT, stdio: "ignore", windowsHide: true, env: { ...process.env, ROUND_MIN_MEMBERS: "4", ...(LOCAL && { ROUND_MIN_SECONDS: "5" }) },
  });
  closers.push(() => child.kill());
  return child;
}

type Rec = { page: any; close(): Promise<void>; file: string; t0: number };
/**
 * Ana and Ben are two tabs of one browser context for the whole recording: the app captions the netted round only from
 * amounts that this browser's own wallets saw, which they share in local storage.
 */
let pair: any;

async function newContext(): Promise<any> {
  const context = await browser.newContext({ viewport: DESK, serviceWorkers: "block", colorScheme: "light" });
  await context.addInitScript((c: string) => sessionStorage.setItem("float.cast", c), JSON.stringify({ labels: stage!.labels, disclosed: stage!.disclosed }));
  return context;
}

/** A tab of one person: their key and the staged names go in through session storage, as the test harness does it. */
async function open(url: string, person: string | null, phone = false): Promise<{ page: any; close(): Promise<void> }> {
  const paired = person === keyOf("ana") || person === keyOf("ben");
  const context = paired ? (pair ??= await newContext()) : await newContext();
  const page = await context.newPage();
  if (person) await page.addInitScript((k: string) => sessionStorage.setItem("float.testKey", k), rawKey(person));
  if (phone) await page.setViewportSize(PHONE);
  page.setDefaultTimeout(TIMEOUT);
  await page.goto(`${base}?capture=1#${url}`);
  if (person) {
    await page.getByTestId("signer-address").filter({ hasText: env.who(person).address }).waitFor();
    await page.getByTestId("show-balance").waitFor(); // filming starts with the page full, not with "Reading"
  }
  return { page, close: () => (paired ? page.close() : context.close()) };
}

async function film(p: { page: any; close(): Promise<void> }, file: string, size: { width: number; height: number }): Promise<Rec> {
  await p.page.screencast.start({ path: join(OUT, file), size, quality: 95, fps: 25 });
  return { ...p, file, t0: Date.now() };
}

// ---------------------------------------------------------------- one beat

const beats: Beat[] = [];
const facts: Record<string, string> = {};

type Scene = {
  page: any;
  hold(s: number): Promise<void>;
  /** Runs something slow and remembers when it started and ended. */
  wait<T>(what: string, work: () => Promise<T>): Promise<T>;
  pane(person: string): Promise<any>;
  /** Takes the phone off the picture. */
  paneOff(): Promise<void>;
  show(locator: any): Promise<void>;
  note(text: string): void;
};

async function beat(id: string, person: string | null, url: string, play: (s: Scene) => Promise<void>): Promise<void> {
  const main = await film(await open(url, person), `${id}.webm`, DESK);
  const waits: Wait[] = [];
  const notes: string[] = [];
  let pane: (Rec & { from: number; to?: number }) | undefined;
  const now = () => (Date.now() - main.t0) / 1000;
  const scene: Scene = {
    page: main.page,
    hold: (s) => main.page.waitForTimeout(s * 1000),
    async wait(what, work) {
      const from = now();
      const result = await work();
      waits.push({ from, to: now(), what });
      return result;
    },
    async pane(name) {
      const opened = await open("/app", name, true);
      pane = { ...(await film(opened, `${id}-phone.webm`, PHONE)), from: now() };
      await main.page.evaluate(() => document.documentElement.classList.add("phone-up"));
      return opened.page;
    },
    async paneOff() {
      await main.page.evaluate(() => document.documentElement.classList.remove("phone-up"));
      pane!.to = now();
    },
    show: (l) => l.evaluate((el: Element) => el.scrollIntoView({ block: "center", behavior: "smooth" })),
    note: (text) => (notes.push(text), say(`  ${id}: ${text}`)),
  };
  try {
    await play(scene);
  } catch (error) {
    await main.page.screenshot({ path: join(OUT, `${id}-failed.png`) }).catch(() => {});
    await pane?.page.screenshot({ path: join(OUT, `${id}-phone-failed.png`) }).catch(() => {});
    throw new Error(`${id} (${TITLES[id]}): ${reason(error)}`);
  }
  const end = now();
  await main.page.screencast.stop();
  if (pane) await pane.page.screencast.stop();
  const free = await cornerIsFree(main.page);
  if (!free) notes.push("something is drawn under the face-cam rectangle");
  await screenshot(id, main.page, pane && !pane.to ? pane.page : undefined);
  await main.close();
  await pane?.close();
  beats.push({
    id, title: TITLES[id]!, clip: main.file, seconds: Math.min(end, seconds(join(OUT, main.file))), waits,
    ...(pane && { pane: { file: pane.file, from: pane.from, to: pane.to ?? end } }), notes,
  });
  corners[id] = free;
  say(`${id} recorded: ${end.toFixed(0)} s, ${waits.length} waits${free ? "" : ", NOT CLEAR under the face cam"}`);
}
const corners: Record<string, boolean> = {};

/** One flat colour means nothing is drawn where the face cam goes. */
async function cornerIsFree(page: any): Promise<boolean> {
  const png = (await page.screenshot({ clip: FACE })).toString("base64");
  return canvas.evaluate(async (data: string) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    c.drawImage(image, 0, 0);
    const p = new Uint32Array(c.getImageData(0, 0, image.width, image.height).data.buffer);
    return p.every((v) => v === p[0]);
  }, png);
}

const box = (content: string) =>
  `<body style="margin:0;font:600 26px system-ui,sans-serif">${content}</body>`;

/** The last frame of the beat with the phone pane where the cut puts it and the face-cam rectangle drawn. */
async function screenshot(id: string, page: any, phone?: any): Promise<void> {
  const uri = async (p: any) => `data:image/png;base64,${(await p.screenshot()).toString("base64")}`;
  await canvas.setViewportSize(DESK);
  await canvas.setContent(box(`<img src="${await uri(page)}" style="position:absolute;left:0;top:0">
    ${phone ? `<img src="${await uri(phone)}" width="${PANE.width}" style="position:absolute;left:${PANE.x}px;top:6px;border:6px solid #102a33">` : ""}
    <div style="position:absolute;box-sizing:border-box;left:${FACE.x}px;top:0;width:${FACE.width}px;height:${FACE.height}px;border:4px dashed #b3261e;color:#b3261e;display:grid;place-items:center">face cam</div>`));
  await canvas.screenshot({ path: join(OUT, `${id}.png`) });
}

/** 3 seconds of the real BscScan page, in its own beat page. A bot check is noted, not worked around, and not filmed. */
async function bscscan(s: Scene, hash: Hash): Promise<void> {
  if (LOCAL) return s.note("no BscScan shot: the local mock chain has no block explorer");
  const look = await canvas.context().newPage(); // out of the picture
  const answer = await look.goto(txUrl(hash), { waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => null);
  const refused = !answer?.ok() || /just a moment|attention required|verify/i.test(await look.title());
  await look.close();
  if (refused) {
    s.note(`BscScan showed a check to the automated browser: record this shot by hand in a normal window, ${txUrl(hash)}`);
    return;
  }
  await s.page.goto(txUrl(hash), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await s.page.evaluate(() => ((document.body.style as any).zoom = "1.25"));
  await s.hold(3);
}

// ---------------------------------------------------------------- the nine beats

let base = "";
let browser: any;
let canvas: any;

async function record(): Promise<void> {
  base = await site();
  browser = await chromium.launch();
  closers.push(() => browser.close());
  canvas = await (await browser.newContext({ viewport: DESK })).newPage();
  const [ana, ben, dee] = [keyOf("ana"), keyOf("ben"), keyOf("dee")];
  const card = (page: any) => page.getByTestId("explorer-card");
  const closeCard = (page: any) => card(page).getByRole("button", { name: "Close", exact: true }).click();
  const readCard = async (page: any) => (await card(page).waitFor(), await card(page).locator(".rows .row").first().waitFor());

  const openFold = async (page: any, id: string) => {
    const fold = page.getByTestId(id);
    await fold.waitFor();
    if (!(await fold.evaluate((e: HTMLDetailsElement) => e.open))) await fold.locator(":scope > summary").click();
  };

  await beat("A1", null, "/", async (s) => {
    await s.page.getByTestId("plain-card").waitFor();
    await s.hold(3);
    const see = s.page.getByTestId("plain-card").getByRole("button", { name: "What the explorer shows" });
    if (!(await see.count())) return s.note("no recorded public payment is bundled, so the card shows its example text"), s.hold(3);
    await see.click();
    await readCard(s.page);
    await s.hold(3);
    const paid = recordedRuns().flatMap((r) => r.steps).find((x) => x.kind === "plainPay" && x.tx);
    if (paid) await bscscan(s, paid.tx!);
  });

  await beat("A2", ana, "/app", async (s) => {
    const p = s.page;
    await s.wait("decrypting Ana's balance", async () => {
      await p.getByTestId("show-balance").click();
      await p.getByTestId("bal-pool").filter({ hasText: "120.00" }).waitFor();
    });
    await s.hold(1.5);
    await p.getByTestId("pay-to").fill(env.who(ben).address);
    await p.getByTestId("pay-amount").pressSequentially("80", { delay: 120 });
    await s.hold(0.5);
    const from = Date.now();
    await s.wait("paying", async () => {
      await p.getByTestId("pay").click();
      await p.getByTestId("sent-amount").waitFor();
    });
    const paid = Date.now();
    await s.hold(1);
    await p.locator("p.done", { has: p.getByTestId("sent-amount") }).getByRole("button", { name: "What the explorer shows" }).click();
    await readCard(p);
    const phone = await s.pane(ben);
    await s.wait("decrypting on Ben's phone", async () => {
      await phone.getByTestId("show-balance").click();
      await phone.getByTestId("received-amount").filter({ hasText: "80.00" }).waitFor();
    });
    facts["Ana clicks Pay to payment sent"] = `${((paid - from) / 1000).toFixed(1)} s`;
    facts["paid to readable on Ben's phone"] = `${((Date.now() - paid) / 1000).toFixed(1)} s`;
    await phone.getByTestId("received-amount").evaluate((el: Element) => el.scrollIntoView({ block: "center" }));
    await s.hold(5);
  });

  const started = Date.now();
  await beat("A3", ana, "/app", async (s) => {
    const p = s.page;
    const round = p.locator(".round", { has: p.locator('[data-testid="round-id"]', { hasText: new RegExp(`^Round ${ROUND}$`) }) }).last();
    await round.waitFor();
    await s.show(round);
    await s.hold(1.5);
    await s.wait("Ben leaves with everything", async () => {
      const b = await open("/app", ben, true);
      await b.page.getByTestId("tab-leave").click();
      await b.page.getByTestId("leave-all").click();
      await b.page.getByTestId("leaving").waitFor();
      await b.close();
    });
    keeperProcess = keeper(); // ROUND_MIN_MEMBERS=4: it waits for Ana, although three would do for the pool
    await p.getByTestId("tab-add").click();
    await p.getByTestId("add-to-pool-amount").evaluate((el: Element) => el.scrollIntoView({ block: "center" }));
    await p.getByTestId("add-to-pool-amount").pressSequentially("200", { delay: 120 });
    await s.wait("Ana joins", async () => {
      await p.getByTestId("add-to-pool").click();
      await round.getByTestId("own-pending").filter({ hasText: "200.00" }).waitFor();
    });
    await s.show(round);
    await s.hold(2);
    await s.wait("the keeper closes, Zama's network decrypts the net, the pool settles", () => round.getByTestId("round-state").filter({ hasText: "settled" }).waitFor());
    await s.show(round);
    await s.hold(1.5);
    await round.getByTestId("round-net").filter({ hasText: "220.00" }).waitFor();
    await s.show(round.getByTestId("round-lines"));
    // The line the video is built on. It is there only if Ana and Ben share this browser, so stop if it is missing.
    const caption = round.getByTestId("moved-vs-seen").filter({ hasText: "300 in, 80 out, both sealed" }).filter({ hasText: "Only 220 was ever decrypted." });
    await s.wait("the caption", () => caption.waitFor({ timeout: 60_000 }));
    await s.show(caption);
    await s.hold(1.5); // the scroll is smooth
    const seen = await caption.evaluate((el: Element) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    });
    if (!seen) throw new Error("the netted-round caption is outside the picture");
    s.note(`caption on screen: ${(await caption.innerText()).replace(/\s+/g, " ").trim()}`);
    await s.hold(5);
    const receipt = round.getByRole("button", { name: /^Sent to Venus/ });
    await s.wait("finding the settlement", () => receipt.waitFor());
    await receipt.click();
    await readCard(p);
    await s.hold(4);
  });
  await everyonePaid();

  const { settleTx } = await readRoundTxs(env.pc, d!, ROUND);
  await beat("A4", ana, "/app", async (s) => {
    const p = s.page;
    const round = p.locator(".round").filter({ hasText: `Round ${ROUND}` }).last();
    const leave = round.getByTestId("member-row").filter({ hasText: "Ben" }).getByRole("button", { name: "Receipt" });
    await s.wait("reading the round", () => leave.and(p.locator(":enabled")).waitFor());
    await leave.click();
    await readCard(p);
    await s.hold(3);
    await closeCard(p);
    await round.locator("details.technical summary").click();
    await s.wait("asking the access control contract", () => round.getByTestId("seal-proof").locator("li").first().waitFor());
    await s.show(round.getByTestId("seal-proof"));
    await s.hold(6);
    if (settleTx) await bscscan(s, settleTx);
  });

  await beat("A5", dee, "/app", async (s) => {
    const p = s.page;
    await p.getByTestId("tab-leave").click();
    await s.hold(0.5);
    await s.wait("Dee leaves", async () => {
      await p.getByTestId("leave-all").click();
      await p.getByTestId("leaving").waitFor();
    });
    const close = p.getByTestId("close-round").first();
    await close.waitFor();
    await s.show(close);
    await s.hold(1);
    await close.click();
    const held = p.getByTestId("round-held");
    await held.waitFor();
    await s.show(held);
    await s.hold(6);
    await s.wait("Dee takes it back", async () => {
      await held.getByTestId("take-back").click();
      await held.waitFor({ state: "detached" });
    });
    await s.hold(1.5);
    await p.goto(`${base}?capture=1#/replay/publicexit-01`);
    const runs = p.getByTestId("replay-run").or(p.getByTestId("replay-empty"));
    await runs.first().waitFor();
    if (await p.getByTestId("replay-empty").count()) s.note("Eli's public exit is not recorded on the testnet yet: no inset");
    else {
      await s.hold(1.5);
      const money = p.locator('[data-kind="publicExitRedeem"]').filter({ hasText: "140.00" });
      await money.waitFor();
      await s.show(money);
    }
    await s.hold(3);
  });

  await beat("A6", ana, "/app", async (s) => {
    await s.wait("decrypting Ana's balance", async () => {
      await s.page.getByTestId("show-balance").click();
      await s.page.getByTestId("bal-pool").filter({ hasText: /^2[34]\d\.\d\d/ }).waitFor();
    });
    facts["Ana's balance after the round"] = (await s.page.getByTestId("bal-pool").innerText()).trim();
    await s.hold(4);
    await s.show(s.page.getByTestId("outsider-worked-out"));
    await s.hold(5);
    await openFold(s.page, "who-reads");
    await s.show(s.page.getByTestId("decrypt-table"));
    await s.hold(4);
  });

  await beat("A7", "fay", "/app", async (s) => {
    await s.wait("decrypting Fay's balance", async () => {
      await s.page.getByTestId("show-balance").click();
      await s.page.getByTestId("bal-pool").filter({ hasText: /\d/ }).waitFor();
    });
    facts["Fay's balance"] = (await s.page.getByTestId("bal-pool").innerText()).trim();
    const position = s.page.getByTestId("position-card").or(s.page.getByTestId("position-value")).first();
    if (await position.count()) await s.show(position);
    else s.note("no recorded join of Fay is bundled, so there is no position card");
    await s.hold(5);
  });

  await beat("A8", ana, "/app", async (s) => {
    const mine = s.page.getByTestId("my-payments");
    const phone = await s.pane(ben);
    await phone.getByTestId("cash-out").click();
    await phone.getByTestId("cash-out-amount").pressSequentially("80", { delay: 150 });
    await s.wait("reading Ben's balance for the warning", () => phone.getByTestId("reveal-warning").waitFor());
    await s.show(phone.getByTestId("reveal-warning"));
    await s.hold(5);
    await phone.getByTestId("cash-out-amount").fill("30");
    await phone.getByTestId("reveal-warning").waitFor({ state: "detached" });
    await phone.getByTestId("cash-out-warning").filter({ hasText: "30.00 U" }).waitFor();
    await s.hold(2);
    await s.wait("cashing out in two steps", async () => {
      await phone.getByTestId("cash-out-confirm").click();
      await phone.getByTestId("cashed-out").waitFor();
    });
    facts["Ben leaves to Ben has public dollars"] = `${((Date.now() - started) / 60_000).toFixed(1)} minutes, recording included`;
    const rest = phone.getByTestId("bal-private-dollars").filter({ hasText: /^(49\.9\d|50\.00)/ });
    await rest.waitFor();
    facts["Ben's private dollars afterwards"] = (await rest.innerText()).trim();
    await s.show(rest);
    const worked = s.page.getByTestId("outsider-worked-out");
    const address = env.who(ben).address; // by address, as the page shortens it: on chain 97 Bens of earlier casts are listed too
    const about = worked.locator(".about li").filter({ hasText: `${address.slice(0, 6)}…${address.slice(-4)}` });
    await s.wait("the outsider panel catches up", () => about.getByText("paid at least 30.00").waitFor());
    await s.show(worked);
    await s.hold(4);
    await s.paneOff();
    await openFold(s.page, "history");
    await s.show(mine);
    await s.hold(4);
  });

  await beat("A9", null, "/limits", async (s) => {
    await s.show(s.page.getByTestId("if-fails").first());
    await s.hold(8);
    await s.show(s.page.getByTestId("limits-panel").locator(":scope > ul"));
    await s.hold(3);
    await s.page.goto(`${base}?capture=1#/`);
    const watch = s.page.getByTestId("watch-replay");
    if (await watch.isEnabled()) await watch.click();
    else await s.page.goto(`${base}?capture=1#/replay`);
    await s.page.getByTestId("replay-run").or(s.page.getByTestId("replay-empty")).first().waitFor();
    if (await s.page.getByTestId("replay-empty").count()) s.note("no run is recorded on the testnet yet, so the replay is empty");
    else {
      await s.hold(2);
      await s.show(s.page.getByTestId("story-result"));
      await s.hold(3);
      await openFold(s.page, "replay-evidence");
      const ticks = s.page.getByTestId("replay-tick");
      await s.wait("every transaction of the run is checked", () => s.page.getByTestId("replay-tally").filter({ hasNotText: "still being fetched" }).waitFor());
      await ticks.first().waitFor();
      for (let i = 0; i < (await ticks.count()); i += 2) await s.show(ticks.nth(i)), await s.hold(0.8);
    }
    await s.hold(3);
  });
}
let keeperProcess: ChildProcess | undefined;

/** Claims come after the settlement; the later beats need them. */
async function everyonePaid(): Promise<void> {
  const until = Date.now() + TIMEOUT;
  for (const m of (await readRound(env.pc, d!, ROUND)).members)
    while (((await env.pc.readContract({ address: d!.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(ROUND), m] })) as readonly [number, bigint, bigint])[2] === 0n) {
      if (Date.now() > until) throw new Error(`round ${ROUND}: ${m} was not paid out within 5 minutes`);
      await env.sleep(1000);
    }
  keeperProcess?.kill();
}

// ---------------------------------------------------------------- the silent cut

async function assemble(): Promise<number> {
  const stamps = new Map<number, string>();
  for (const s of new Set(beats.flatMap((b) => segments(b.seconds, b.waits).flatMap((x) => (x.stamp === undefined ? [] : [x.stamp]))))) {
    await canvas.setContent(box(`<div id="s" style="display:inline-block;padding:14px 26px;border-radius:10px;background:#102a33;color:#fff">${s} s wait cut</div>`));
    const file = join(OUT, `stamp-${s}.png`);
    await canvas.locator("#s").screenshot({ path: file });
    stamps.set(s, file);
  }
  const files: string[] = [];
  for (const b of beats) {
    const file = join(OUT, `cut-${b.id}.mp4`);
    const got = cutBeat(OUT, b, stamps, file);
    say(`${b.id}: ${b.seconds.toFixed(1)} s recorded, ${got.toFixed(1)} s kept (planned ${lengthOf(segments(b.seconds, b.waits)).toFixed(1)})`);
    files.push(file);
  }
  const total = joinCuts(files, join(OUT, "demo-cut.mp4"));
  for (const f of [...files, ...stamps.values()]) rmSync(f);
  return total;
}

let failure = "";
let total = 0;
try {
  await record();
  total = await assemble();
  writeText(join(OUT, "cuts.json"), JSON.stringify({
    chainId: env.CHAIN_ID, simulated: LOCAL, ...(LOCAL && { note: "LOCAL MOCK: a rehearsal of the recording, not the demo" }),
    recordedAt: new Date().toISOString(), site: LOCAL ? "local" : base, round: ROUND, totalSeconds: Number(total.toFixed(1)), measured: facts,
    beats: beats.map((b) => ({ ...b, faceCamAreaFree: corners[b.id] })),
  }, null, 2) + "\n");
} catch (error) {
  failure = reason(error);
}
for (const close of closers.reverse()) await Promise.resolve(close()).catch(() => {});
if (failure) fail(`${failure}\nWhat was recorded so far is in ${shown(OUT)}. Stage a fresh cast before trying again.`);
const covered = beats.filter((b) => !corners[b.id] && !b.notes.length);
for (const [k, v] of Object.entries(facts)) say(`measured: ${k}: ${v}`);
say(`${beats.length} clips and screenshots, demo-cut.mp4 ${total.toFixed(1)} s, in ${shown(OUT)}`);
if (total > LIMIT) fail(`the cut is longer than ${LIMIT} s`);
if (covered.length || !existsSync(join(OUT, "demo-cut.mp4"))) fail("the cut is not usable as it is");
finish(LOCAL ? "LOCAL MOCK rehearsal, not the demo." : "Next: `pnpm demo:stage --resume`");
