// pnpm capture [--dry-run|--local] [--out <folder>] [--shot 2,3,5,6,7,8,9] [--cash-out 30]
// The nine shots of the video, recorded from the real pages at 1920x1080: nothing cropped, zoomed or written over them,
// a visible pointer that moves slowly, and 3 spare seconds before and after each. Every change on chain is a press by a
// wallet of ours. Before it: `tsx scripts/film-stage.ts fund --send` (the take and its Ben). Between shots 3 and 4 it
// runs the `joins` and `members` steps of film-stage itself. Waits fall between shots, so nothing is cut out of one.
// Output (evidence/capture, or out/local-mock/capture): shot-1.mp4 to shot-9.mp4 with their spare seconds, a picture of
// the end of each, shots.json and demo-cut.mp4 (the shots in order without the spare seconds). The site is
// FLOAT_SITE_URL, or this tree built and served here. shots.json is written after every shot, so a run that stops can be
// taken up: --shot records the shots that only read again (2, 3, 5, 8, 9), and 6 and 7 together as long as Ben has not
// cashed out. Shot 6 stops before the press when the warning offers another amount than --cash-out (the script's 30).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { formatDollars, readRound, type Address } from "@float/core";
import { rpcUrls, setting } from "@float/core/node";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { args, DRY, env, fail, finish, LOCAL, outPath, reason, ROOT, say, shown, start, zamaOf } from "./lib/common.js";
import {
  addressesOf, AMOUNTS, check, cornerOf, findTake, inOrder, joinShots, joins, members, missingKeys, readFilm, recordingOf, seconds, shotFile, SPARE, takeLateness,
  type Ctx, type Film, type Member, type Picture,
} from "./lib/film.js";
import { rawKey } from "./lib/key.js";

/** The shots of pitch/VIDEO_PLAN_V2.md, section 3, with their planned seconds. */
const SHOTS: Record<number, { title: string; seconds: number }> = {
  1: { title: "Ana pays Ben", seconds: 21 },
  2: { title: "Ben reads what he was paid", seconds: 8 },
  3: { title: "The payment seen from outside", seconds: 15 },
  4: { title: "The round, as Ben sees it; he closes it", seconds: 24 },
  5: { title: "300 in, 80 out, Venus saw 220", seconds: 16 },
  6: { title: "Ben's cash-out and its warning", seconds: 15 },
  7: { title: "What arrived in public, what stays sealed", seconds: 6 },
  8: { title: "The private network page", seconds: 20 },
  9: { title: "Check the payment yourself", seconds: 25 },
};
/** These only read, so they can be recorded again after the take. */
const READ_ONLY = [2, 3, 5, 8, 9];
/** Ben's cash-out sends: these two can be recorded again only together, and only while he has not asked for it. */
const CASH_OUT = [6, 7];

/**
 * How the script finds things on the pages: the routes of plan/REDESIGN.md, section 2, and the test ids that the redesign
 * keeps on the same elements (rule 6). Two buttons are found by their words: "Use …" of the warning, and "Ask again" of the
 * private network page.
 */
const PAGE = {
  pay: (to: Address) => `/pay?to=${to}`,
  received: "/received",
  tx: (hash: string) => `/tx/${hash}`,
  takeOut: "/take-out",
  round: (id: number) => `/round/${id}`,
  openRound: "/round",
  cashOut: "/cash-out",
  network: "/network",
};

const USAGE = `usage: pnpm capture [--dry-run|--local] [--out <folder>] [--shot ${READ_ONLY.join(",")} and/or 6,7] [--cash-out ${AMOUNTS.cashOut}]`;
const option = (name: string) => {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  const [, value] = args.splice(at, 2);
  return value && !value.startsWith("--") ? value : fail(USAGE);
};
const shotOption = option("--shot");
const outOption = option("--out");
const expected = Number(option("--cash-out") ?? AMOUNTS.cashOut);
if (args.length || !(expected > 0)) fail(USAGE);
const only = shotOption?.split(",").map(Number);
const refused = only?.filter((n) => !READ_ONLY.includes(n) && !CASH_OUT.includes(n));
if (refused?.length) fail(`shot ${refused.join(", ")} cannot be recorded alone: it sends a transaction or shows what only the take itself has.\n${USAGE}`);
if (only && only.includes(6) !== only.includes(7)) fail(`shots 6 and 7 are one cash-out: name both.\n${USAGE}`);
const OUT = outOption ? resolve(outOption) : outPath("capture");
if (!only && outOption && existsSync(OUT) && readdirSync(OUT).length) fail(`${OUT} is not empty: name a new folder`);
type Shot = { shot: number; title: string; planned: number; length: number; file: string; recordedAt: string; cornerFree: boolean; failed?: boolean; notes: string[] };
type Recording = { chainId: number; simulated: boolean; take: number; round: number; payment: string; site: string; recordedAt: string; totalSeconds: number; measured: Record<string, string>; shots: Shot[] };
const SHOTS_FILE = join(OUT, "shots.json");
const earlier: Recording | null = existsSync(SHOTS_FILE) ? JSON.parse(readFileSync(SHOTS_FILE, "utf8")) : null;
await start("capture");

const missing = missingKeys();
const hint = LOCAL ? "\nOn the mock chain `tsx scripts/film-stage.ts rehearsal --send --local` makes stand-ins for the cast." : "";
if (missing.length) fail(`capture cannot start, missing:\n${missing.map((m) => `- ${m}`).join("\n")}${hint}\nNothing sent.`);

// ---------------------------------------------------------------- everything the shots need, before anything is sent

const borrow = (pkg: string, name: string) => import(pathToFileURL(createRequire(join(ROOT, pkg, "package.json")).resolve(name)).href);
const playwright = await borrow("e2e", "@playwright/test");
const { chromium } = playwright.default ?? playwright;
const film: Film | null = readFilm();
const ctx: Ctx = { send: true, say, zamaOf };
const flag = LOCAL ? " --local" : "";

/** Each entry says what is missing and what to run. A shot that waits for something absent would hang for minutes. */
async function lacking(): Promise<string[]> {
  const out: string[] = [];
  if (spawnSync("ffmpeg", ["-version"]).status !== 0) out.push("ffmpeg is not on the PATH: install it");
  if (!existsSync(chromium.executablePath())) out.push("the browser is not installed: run `pnpm --filter ./e2e exec playwright install chromium`");
  if (!film || !env.hasKey(film.keys.ben)) return [...out, `there is no take yet: run \`tsx scripts/film-stage.ts fund --send${flag}\``];
  if (only) {
    if (earlier && earlier.take !== film.take) out.push(`${shown(OUT)} holds the recording of take ${earlier.take}, not ${film.take}: name another folder with --out`);
    const found = await findTake(film);
    if (!found.pay) out.push("Ana has not paid in this take: there is nothing to record again");
    if (only.some((n) => [5, 6, 7].includes(n)) && (await readRound(env.pc, env.deployment(), film.round)).state !== "settled")
      out.push(`round ${film.round} is not settled: shots 5, 6 and 7 show its result`);
    if (only.includes(6)) {
      if (found.cashOutRequest) out.push("Ben has already asked to cash out in this take: shots 6 and 7 need a new take");
      const late = await takeLateness(found);
      if (late) say(late);
    }
    return out;
  }
  // The same reading as `film-stage check`: empty round, keeper off, enough in Ana's, Cy's and Dee's balances.
  out.push(...(await check({ ...ctx, say: () => {} })));
  const cast = addressesOf(film.keys) as Record<Member, Address>;
  if ((await findTake(film)).pay) out.push(`this take has been used (Ana has paid its Ben): run \`tsx scripts/film-stage.ts fund --send${flag}\` for a new one`);
  if ((await env.pc.getBalance({ address: cast.ben })) === 0n) out.push(`Ben has no test BNB: run \`tsx scripts/film-stage.ts fund --send${flag}\``);
  return out;
}
const stopping = await lacking();
if (stopping.length) {
  const text = `capture cannot start:\n${stopping.map((l) => `- ${l}`).join("\n")}`;
  if (!DRY) fail(`${text}\nNothing sent.`);
  say(`${text}\nA real run would stop here.`);
}
if (DRY) finish(`dry run: ${only ? `shot ${only.join(", ")}` : "the nine shots"} would be recorded into ${shown(OUT)}. Nothing sent.`);

const take = film!;
const cast = addressesOf(take.keys) as Record<Member, Address>;
mkdirSync(OUT, { recursive: true });
// A new take does not mix its files with an earlier one's: those move into a folder of their own.
if (!only && earlier) {
  const aside = join(OUT, `take-${earlier.take}-${Date.now()}`);
  mkdirSync(aside);
  for (const f of readdirSync(OUT)) if (/^(shot-\d.*|shots\.json|demo-cut\.mp4)$/.test(f)) renameSync(join(OUT, f), join(aside, f));
  say(`the earlier recording is in ${shown(aside)}`);
}
rmSync(join(OUT, "demo-cut.mp4"), { force: true });
const WORK = join(OUT, "work");
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

// ---------------------------------------------------------------- the site, the browser, the pointer

const closers: (() => unknown)[] = [];

async function site(): Promise<string> {
  const live = setting("FLOAT_SITE_URL");
  if (live) return live.replace(/\/?$/, "/");
  process.env.VITE_FLOAT_CHAIN = LOCAL ? "local" : "";
  process.env.VITE_FLOAT_RPC_URL = LOCAL ? setting("FLOAT_LOCAL_RPC") || rpcUrls(31337)[0]! : rpcUrls(97)[0]!;
  const vite = await borrow("web", "vite");
  const root = join(ROOT, "web");
  const outDir = join(ROOT, "out", "capture-site");
  say("building the site");
  await vite.build({ root, logLevel: "error", build: { outDir, emptyOutDir: true } });
  const server = await vite.preview({ root, logLevel: "error", build: { outDir }, preview: { port: 0, host: "127.0.0.1" } });
  closers.push(() => server.close());
  return server.resolvedUrls.local[0];
}

const DESK = { width: 1920, height: 1080 };
/** The owner's webcam goes here. */
const FACE = { x: 1440, y: 0, width: 480, height: 300 };
/** Where the pointer rests before it moves and after it has pressed: on every page of the film this is empty ground. */
const REST = { x: 1640, y: 900 };
const TIMEOUT = 300_000;

/** A headless browser draws no pointer, so the page gets one that follows the real mouse events. It is all that is added. */
const POINTER = `addEventListener("DOMContentLoaded", () => {
  const p = document.createElement("div");
  p.id = "film-pointer";
  p.setAttribute("aria-hidden", "true");
  p.style.cssText = "position:fixed;left:${REST.x}px;top:${REST.y}px;width:30px;height:30px;z-index:2147483647;pointer-events:none";
  p.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 12h-7l4 7-3 1.5-4-7-5 4.5z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
  document.documentElement.appendChild(p);
  addEventListener("mousemove", (e) => { p.style.left = e.clientX - 5 + "px"; p.style.top = e.clientY - 2 + "px"; }, true);
});`;

let base = "";
let browser: any;
const pointers = new WeakMap<object, { x: number; y: number }>();

/** A browser of its own for one person, or for an outsider with no wallet (`key` null). */
async function visit(key: string | null, url: string, query = ""): Promise<any> {
  const context = await browser.newContext({ viewport: DESK, colorScheme: "light", ...(!query && { serviceWorkers: "block" }) });
  await context.addInitScript((c: string) => sessionStorage.setItem("float.cast", c), JSON.stringify({ labels: take.labels, disclosed: take.disclosed }));
  if (key) await context.addInitScript((k: string) => sessionStorage.setItem("float.testKey", k), rawKey(key));
  await context.addInitScript({ content: POINTER });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  await page.goto(`${base}${query}#${url}`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.mouse.move(REST.x, REST.y);
  pointers.set(page, REST);
  return page;
}

/** To another page of the same app, without a reload: what the person opened stays open. */
async function to(page: any, url: string): Promise<void> {
  await page.evaluate((hash: string) => (location.hash = hash), url);
}

/** Opens the sealed balance if the page asks for a press first, and waits until the wallet's own figure stands there, or that not all of a payment is in the pool any more, and nothing is being opened any more. Off camera only. */
async function openBalance(page: any): Promise<void> {
  const show = page.getByTestId("show-balance").first();
  await show.or(page.locator("[data-money]").first()).or(page.getByTestId("received-amount")).first().waitFor();
  if (await show.isVisible()) await show.click();
  await page.locator('main [data-money="mine"]').or(page.getByTestId("received-left")).first().waitFor();
  for (const busy of ['[data-state="decrypting"]', '[data-testid="being-opened"]'])
    await until("nothing is being opened any more", async () => (await page.locator(`main ${busy}`).count()) === 0);
}

const inWindow = (box: { x: number; y: number; width: number; height: number }) => box.y >= 0 && box.y + box.height <= DESK.height && box.x >= 0 && box.x + box.width <= DESK.width;

/** The pointer goes back to where it began, off camera: what it pressed last may have become a figure. */
async function letGo(page: any): Promise<void> {
  await page.mouse.move(REST.x, REST.y);
  pointers.set(page, REST);
}

/** The same on camera, once something was pressed: it must not stand on a line that is read then. */
async function aside(page: any): Promise<void> {
  await page.waitForTimeout(200);
  await travel(page, REST, 20);
}

/** The pointer takes about a second to its target and rests half a second. A target below the window is scrolled to first, as a person would. */
async function glide(page: any, locator: any): Promise<void> {
  await locator.waitFor();
  if (!inWindow(await locator.boundingBox())) {
    await locator.evaluate((e: any) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
    await page.waitForTimeout(900);
  }
  const box = await locator.boundingBox();
  if (!inWindow(box)) throw new Error(`${locator} is outside the window, so the pointer cannot be seen to press it`);
  // In a field, to the right of what is going to be typed there.
  const field = await locator.evaluate((e: any) => e.tagName === "INPUT");
  await travel(page, { x: box.x + (field ? box.width * 0.7 : Math.min(box.width / 2, 120)), y: box.y + box.height / 2 });
  await page.waitForTimeout(500);
}

async function travel(page: any, aim: { x: number; y: number }, steps = 40): Promise<void> {
  const from = pointers.get(page) ?? REST;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const ease = t * t * (3 - 2 * t);
    await page.mouse.move(from.x + (aim.x - from.x) * ease, from.y + (aim.y - from.y) * ease);
    await page.waitForTimeout(22);
  }
  pointers.set(page, aim);
}

async function press(page: any, locator: any): Promise<void> {
  await glide(page, locator);
  await locator.click();
}

/**
 * What is drawn where the face cam goes: any text, field, button, link, picture, icon, or box with a ground or a border of its
 * own that reaches into the rectangle. It runs in the page as text: tsx adds a helper to named functions, which the page does
 * not have. The page looks about thirty times a second, so that what fails can be named; that no frame is missed is checked in
 * the finished file (cornerOf in lib/film.ts).
 */
const CORNER = `() => {
  const face = ${JSON.stringify(FACE)};
  const hits = (r) => r.width > 0 && r.height > 0 && r.right > face.x + .5 && r.left < face.x + face.width && r.bottom > face.y && r.top < face.y + face.height;
  const seen = (colour) => !/^transparent$|^rgba\\(.*, 0\\)$|\\/ 0\\)$/.test(colour);
  const out = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    const r = el.getBoundingClientRect();
    if (hits(r)) {
      const s = getComputedStyle(el);
      if (el.matches("input, button, select, textarea, img, canvas, video, iframe, svg, hr, a")) out.push(el.tagName.toLowerCase());
      // The frame and the root hold the ground of the whole page: that is not a box.
      else if (!el.matches("#root, .frame") && !el.closest("svg") && (seen(s.backgroundColor) || s.backgroundImage !== "none")) out.push("a box: " + el.tagName.toLowerCase());
    }
    for (const node of el.childNodes) {
      if (node.nodeType !== 3 || !node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      if (Array.from(range.getClientRects()).some(hits)) out.push(node.textContent.trim().slice(0, 40));
    }
  }
  return [...new Set(out)];
}`;
/** Begins to look, and says from then on what was ever there and how many seconds into the shot. */
const WATCH = `(() => {
  const look = ${CORNER};
  const from = performance.now();
  const w = (window.filmCorner = { looks: 0, hits: [], on: true });
  const tick = () => {
    if (!w.on) return;
    for (const what of look()) if (!w.hits.some((h) => h.what === what)) w.hits.push({ what, at: (performance.now() - from) / 1000 });
    w.looks++;
    setTimeout(tick, 30);
  };
  tick();
})()`;
const WATCHED = `(() => { const w = window.filmCorner; w.on = false; for (const what of (${CORNER})()) if (!w.hits.some((h) => h.what === what)) w.hits.push({ what, at: -1 }); return w; })()`;

// ---------------------------------------------------------------- one shot

/** Every shot recorded for this take, this run's and earlier ones'. */
const kept = new Map<number, Shot>((only ? (earlier?.shots ?? []) : []).map((s) => [s.shot, s]));
const measured: Record<string, string> = {};
/** The shots this run recorded or failed at. */
const ran: Shot[] = [];
/** The shots of this run, in order. */
const wanted = Object.keys(SHOTS).map(Number).filter((n) => !only || only.includes(n));
/** The shot being made ready or recorded, for the note when something throws. */
let doing = 0;
let payment = (only && earlier?.payment) || "";
const recordedAt = (only && earlier?.recordedAt) || new Date().toISOString();
let total = only ? (earlier?.totalSeconds ?? 0) : 0;

/** shots.json as it stands: written after every shot, so that a run that stops can be taken up. Never half a file. */
function save(): void {
  const temp = `${SHOTS_FILE}.tmp`;
  writeFileSync(temp, JSON.stringify({
    chainId: env.CHAIN_ID, simulated: LOCAL, ...(LOCAL && { note: "LOCAL MOCK: a rehearsal of the recording, not the demo" }),
    take: take.take, round: take.round, payment, site: LOCAL ? "local" : base, recordedAt,
    totalSeconds: total, measured: { ...(only && earlier?.measured), ...measured },
    shots: [...kept.values()].sort((a, b) => a.shot - b.shot),
  }, null, 2) + "\n");
  renameSync(temp, SHOTS_FILE);
}

type Cues = {
  /** Holds until `s` seconds into the shot proper (after the spare seconds). Returns at once when that has passed. */
  at(s: number): Promise<void>;
  note(text: string): void;
};

async function shot(n: number, page: any, play: (t: Cues) => Promise<void> = async () => {}): Promise<void> {
  if (only && !only.includes(n)) return;
  doing = n;
  const { title, seconds: planned } = SHOTS[n]!;
  const recording = join(WORK, `shot-${n}.mkv`);
  await letGo(page);
  const notes: string[] = [];
  const pictures: Picture[] = [];
  await page.screencast.start({ onFrame: (f: { data: Buffer; timestamp: number }) => void pictures.push({ at: f.timestamp, jpeg: f.data }), size: DESK, quality: 95 });
  const t0 = Date.now();
  const now = () => (Date.now() - t0) / 1000;
  const until = (s: number) => page.waitForTimeout(Math.max(0, s - now()) * 1000);
  // The corner is looked at all the way through: something drawn there for a moment is in the film all the same.
  let watched: { looks: number; hits: { what: string; at: number }[] };
  try {
    await page.evaluate(WATCH);
    await page.waitForTimeout(SPARE * 1000);
    await play({ at: (s) => until(SPARE + s), note: (text) => (notes.push(text), say(`  shot ${n}: ${text}`)) });
    if (LOCAL && Number(process.env.FLOAT_FILM_FAIL_SHOT) === n) throw new Error("a failure staged by a test (FLOAT_FILM_FAIL_SHOT)");
    // Its planned length and the spare seconds; longer when an action was slow, so the spare after it stays.
    await until(Math.max(planned + 2 * SPARE, now() + SPARE));
    watched = await page.evaluate(WATCHED); // gone when the page was loaded again meanwhile, and then the shot fails
  } catch (error) {
    await page.screenshot({ path: join(OUT, `shot-${n}-failed.png`) }).catch(() => {});
    throw new Error(`shot ${n} (${title}): ${reason(error)}`);
  }
  const length = Number(now().toFixed(1));
  await page.screencast.stop();
  if (length > planned + 2 * SPARE + 1) notes.push(`ran ${(length - planned - 2 * SPARE).toFixed(1)} s over its ${planned} s`);
  await page.screenshot({ path: join(OUT, `shot-${n}.png`) });
  const file = `shot-${n}.mp4`;
  const { frames, late } = inOrder(pictures, t0, length);
  if (late) say(`  shot ${n}: ${late} of ${pictures.length} pictures came after a later one, and were put in order`);
  recordingOf(frames, recording);
  shotFile(recording, length, join(WORK, file));
  renameSync(join(WORK, file), join(OUT, file));
  const { hits } = watched;
  const drawn = cornerOf(join(OUT, file), FACE);
  const covered = hits.length
    ? `drawn where the face cam goes at ${(hits[0]!.at < 0 ? length : hits[0]!.at).toFixed(1)} s: ${hits.map((h) => h.what).join(" | ")}`
    : drawn.length ? `drawn where the face cam goes in ${drawn.length} frame(s) of ${file}, from ${drawn[0]!.toFixed(2)} s on` : "";
  if (covered) notes.push(covered);
  // A shot with something in the corner fails, but the run goes on: stopping between two presses would lose the take.
  const done: Shot = { shot: n, title, planned, length, file, recordedAt: new Date().toISOString(), cornerFree: !covered, ...(covered && { failed: true }), notes };
  kept.set(n, done);
  ran.push(done);
  save();
  say(`shot ${n} recorded: ${length} s${covered ? `, FAILED: ${covered}` : ""}`);
  doing = wanted.find((m) => m > n) ?? 0; // what goes wrong off camera from here on is missing for the next one
}

/** Something slow that happens between shots, off camera. Its time is written down, not shown. */
async function wait<T>(what: string, work: () => Promise<T>): Promise<T> {
  const from = Date.now();
  if (LOCAL && Number(process.env.FLOAT_FILM_FAIL_WAIT) === doing) throw new Error(`${what}: a failure staged by a test (FLOAT_FILM_FAIL_WAIT)`);
  const result = await work();
  measured[what] = `${((Date.now() - from) / 1000).toFixed(1)} s`;
  say(`  off camera, ${what}: ${measured[what]}`);
  return result;
}

async function until(what: string, done: () => Promise<boolean>): Promise<void> {
  for (const started = Date.now(); !(await done()); await env.sleep(1000))
    if (Date.now() - started > TIMEOUT) throw new Error(`${what}: not within ${TIMEOUT / 60_000} minutes`);
}

// ---------------------------------------------------------------- the nine shots

async function record(): Promise<void> {
  base = await site();
  browser = await chromium.launch();
  closers.push(() => browser.close());
  const full = !only;
  if (only && !payment) payment = (await findTake(take)).pay!.tx;
  save();

  // Shot 1: her balance is opened before the camera runs.
  if (full) {
    doing = 1;
    const ana = await visit(take.keys.ana, PAGE.pay(cast.ben));
    await openBalance(ana);
    await ana.getByTestId("pay-to").waitFor();
    await shot(1, ana, async (t) => {
      await t.at(6);
      await glide(ana, ana.getByTestId("pay-amount"));
      await ana.getByTestId("pay-amount").focus();
      await ana.getByTestId("pay-amount").pressSequentially(String(AMOUNTS.pay), { delay: 400 });
      await t.at(10);
      await press(ana, ana.getByTestId("pay"));
      await aside(ana);
    });
    await wait("the payment", () => ana.getByTestId("sent-amount").waitFor());
    await until("the payment's transaction", async () => !!(payment = (await findTake(take)).pay?.tx ?? ""));
    save();
    await ana.context().close();
  }

  // Ben keeps one browser from here to shot 7, as the person himself would.
  const ben = await visit(take.keys.ben, PAGE.received);
  if (!only || only.includes(2)) {
    doing = 2;
    await openBalance(ben);
    await ben.getByTestId("received-amount").filter({ hasText: `${AMOUNTS.pay}.00` }).waitFor();
    await shot(2, ben);
  }

  if (!only || only.includes(3)) {
    doing = 3;
    const outsider = await visit(null, PAGE.tx(payment));
    await outsider.getByTestId("who-can-open").waitFor();
    await shot(3, outsider, async (t) => {
      await t.at(8);
      await press(outsider, outsider.getByTestId("who-can-open"));
      await outsider.getByTestId("who-anyone").waitFor();
      await aside(outsider);
    });
    await outsider.context().close();
  }

  if (full) {
    doing = 4;
    await wait("Cy, Dee and Ana join", () => joins(ctx));
    await wait("Ben asks to take everything out, in the round", async () => {
      await to(ben, PAGE.takeOut);
      await ben.getByTestId("leave-everything").click();
      await ben.getByTestId("leave-all").click();
      await ben.getByTestId("leaving").waitFor();
    });
    await members({ say });
    await to(ben, PAGE.openRound);
    await ben.getByTestId("close-round").waitFor();
    await until("the four rows", async () => (await ben.getByTestId("member-row").count()) === 4);
    await ben.locator('[data-testid="close-round"]:not([aria-disabled="true"], :disabled)').waitFor(); // it is grey for its first moment (press.ts)
    await shot(4, ben, async (t) => {
      await t.at(16);
      // Read again right before the press: the pool is public and anybody can join it.
      await members({ say });
      await t.at(20);
      await press(ben, ben.getByTestId("close-round"));
      await aside(ben);
    });
    await wait("closing, decrypting the net, settling and paying the four out", () =>
      until(`round ${take.round} settled and paid out`, async () => {
        if ((await readRound(env.pc, env.deployment(), take.round)).state !== "settled") return false;
        const paid = await Promise.all(Object.values(cast).map(async (m) => !(await env.hasPending(take.round, m))));
        return paid.every(Boolean);
      }),
    );
  }

  if (!only || only.includes(5)) {
    doing = 5;
    await to(ben, PAGE.round(take.round));
    for (const figure of ["300", "80", "220"]) await ben.locator("main").getByText(new RegExp(`\\b${figure}(\\.00)?\\b`)).first().waitFor();
    await shot(5, ben);
  }

  if (full) {
    const late = await takeLateness(await findTake(take));
    if (late) say(late);
  }

  if (full || only?.includes(6)) {
    doing = 6;
    await to(ben, PAGE.cashOut);
    await ben.getByTestId("cash-out-amount").waitFor();
    await wait("Ben's private dollars being opened", () => openBalance(ben));
    let part = "";
    await shot(6, ben, async (t) => {
      await t.at(2);
      await glide(ben, ben.getByTestId("cash-out-amount"));
      await ben.getByTestId("cash-out-amount").focus();
      await ben.getByTestId("cash-out-amount").pressSequentially(String(AMOUNTS.leave), { delay: 400 });
      await ben.getByTestId("reveal-warning").waitFor();
      const use = ben.getByRole("button", { name: /^Use \d/ });
      await t.at(8);
      part = (await use.innerText()).replace(/^Use\s+/, "").trim();
      // A cash-out cannot be undone, so another figure than the script's stops the shot before anything is pressed.
      if (Number(part.replaceAll(",", "")) !== expected)
        throw new Error(
          `the warning offers "Use ${part}", the script says ${expected.toFixed(2)}. Nothing was cashed out. If ${part} is right, tell the script writer and run ` +
            `\`pnpm capture --shot 6,7,8,9 --cash-out ${Number(part.replaceAll(",", ""))}${LOCAL ? " --local" : ""}\``,
        );
      await press(ben, use);
      await ben.getByTestId("reveal-warning").waitFor({ state: "detached" });
      await t.at(12);
      await press(ben, ben.getByTestId("cash-out-confirm"));
      await aside(ben);
    });
    await wait("cashing out in two steps", () => ben.getByTestId("cashed-out").waitFor());
    const rest = formatDollars(AMOUNTS.leave * env.DOLLAR - BigInt(Math.round(Number(part.replaceAll(",", "")) * 100)) * 10_000n);
    await wait("the new balance being opened", async () => {
      await openBalance(ben);
      const main = ben.locator("main");
      await main.getByText("being opened").first().waitFor({ state: "hidden" });
      // A hundredth either way (interest, the rounding of the leave). When the halves are equal, the figure is there twice.
      const near = new RegExp(`\\b(${rest.replace(".", "\\.")}|${(Number(rest) - 0.01).toFixed(2).replace(".", "\\.")})\\b`);
      await until(`${rest} left, opened`, async () => (await main.getByText(near).count()) >= (rest === part ? 2 : 1));
    });
    await shot(7, ben);
  }
  await ben.context().close();

  if (!only || only.includes(8)) {
    doing = 8;
    // The private mode is chosen in the address before the page loads. The mock chain build does not offer it.
    const hidden = await visit(take.keys.ben, PAGE.received, LOCAL ? "" : "?route=nym");
    await wait("reading through the mixnet", () => openBalance(hidden));
    await to(hidden, PAGE.network);
    const again = hidden.getByRole("button", { name: "Ask again" });
    if (LOCAL) await hidden.locator("main").waitFor();
    else await again.waitFor();
    await shot(8, hidden, async (t) => {
      if (LOCAL) return t.note("the local mock build has no private mode: this is a picture of the page, not of the mixnet");
      await t.at(11);
      await press(hidden, again);
    });
    await hidden.context().close();
  }

  if (!only || only.includes(9)) {
    doing = 9;
    const outsider = await visit(null, PAGE.tx(payment));
    await outsider.getByTestId("who-can-open").waitFor();
    // A wallet nobody has ever seen: a key made now and thrown away.
    const stranger = privateKeyToAccount(generatePrivateKey()).address;
    await shot(9, outsider, async (t) => {
      await t.at(15);
      await press(outsider, outsider.getByTestId("who-can-open"));
      await outsider.getByTestId("who-address").waitFor();
      await outsider.getByTestId("who-address").fill(stranger);
      await t.at(19);
      await press(outsider, outsider.getByTestId("who-ask"));
      await outsider.getByTestId("who-typed").getByTestId("who-answer").filter({ hasText: /^no$/ }).waitFor();
      await aside(outsider);
    });
    await outsider.context().close();
  }
}

// ---------------------------------------------------------------- run, then the cut

let failure = "";
try {
  await record();
  const all = [...kept.values()].sort((a, b) => a.shot - b.shot);
  total = 0;
  if (all.length === 9 && !all.some((s) => s.failed))
    total = Number(joinShots(all.map((s) => ({ file: join(OUT, s.file), length: seconds(join(OUT, s.file)) })), join(OUT, "demo-cut.mp4")).toFixed(1));
  save();
  say(`written ${shown(SHOTS_FILE)}`);
} catch (error) {
  failure = reason(error);
  // Marked in the file, unless an earlier recording of this shot is there and good.
  if (doing && (kept.get(doing)?.failed ?? !kept.has(doing)))
    kept.set(doing, { shot: doing, title: SHOTS[doing]!.title, planned: SHOTS[doing]!.seconds, length: 0, file: "", recordedAt: new Date().toISOString(), cornerFree: true, failed: true, notes: [failure.split("\n")[0]!] });
  total = 0;
  if (existsSync(OUT)) save();
}
for (const close of closers.reverse()) await Promise.resolve(close()).catch(() => {});
rmSync(WORK, { recursive: true, force: true });
if (failure)
  fail(`${failure}\nWhat was recorded is in ${shown(OUT)}, listed in shots.json. --shot records again any of 2, 3, 5, 8, 9, and 6,7 while Ben has not cashed out; anything else needs a new take (\`tsx scripts/film-stage.ts clear --send\`, then \`fund --send\`).`);
for (const [k, v] of Object.entries(measured)) say(`measured: ${k}: ${v}`);
const bad = ran.filter((s) => s.failed);
if (bad.length) fail(`failed: ${bad.map((s) => `shot ${s.shot} (${s.notes.join("; ")})`).join(", ")}. The page has to change, not the video.`);
finish(total ? `demo-cut.mp4 ${total.toFixed(1)} s and the nine shots in ${shown(OUT)}.${LOCAL ? " LOCAL MOCK rehearsal, not the demo." : ""}` : `${ran.length} shot(s) recorded in ${shown(OUT)}.`);
