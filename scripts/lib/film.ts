// The take behind the video (nine shots): who is in it, which amounts, the chain steps before and between the shots, and
// the two ffmpeg operations on a shot's recording. Used by film-stage.ts, capture.ts and record-film.ts.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { abis, disclosedKey, exchangeRate, formatDollars, LOGS_RPC_97, plainHttp, readRound, sharesToDollars, type Address, type CastInfo, type Hash, type ZamaClient } from "@float/core";
import { keysDir, ROOT } from "@float/core/node";
import { createPublicClient, formatEther, getAddress, parseAbiItem, parseEther, type PublicClient } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import * as env from "../../keeper/env.js";
import { finishRound } from "../../keeper/finish.js";
import { hostedRuns, switchedOn } from "../../keeper/hosted.js";
import { recentHouseKeepers } from "../../keeper/log.js";
import { GAS, gasOf } from "./gas.js";
import { refusePersistent } from "./persistent.js";

// ---------------------------------------------------------------- the take

/** The staged cast whose Ana, Cy and Dee are used again (the cast behind netted-07). Ben is new for every take. */
export const CAST_NUMBER = 8;
/** Whole dollars. 200 + 60 + 40 in, 80 out: Venus sees 220. */
export const AMOUNTS = { pay: 80n, joins: { cy: 60n, dee: 40n, ana: 200n }, leave: 80n, cashOut: 30n } as const;
/** The round that was open with three wallets of ours when the plan was written (30 December 2026). */
export const STUCK_ROUND = 47;
export const MEMBERS = ["ana", "ben", "cy", "dee"] as const;
export type Member = (typeof MEMBERS)[number];
export const NAMES: Record<Member, string> = { ana: "Ana", ben: "Ben", cy: "Cy", dee: "Dee" };
/** Ana, Cy and Dee come from the cast. */
const OLD = ["ana", "cy", "dee"] as const;
type Old = (typeof OLD)[number];

/** Test BNB each wallet is topped up to. Ben closes, settles and pays out. Mock coins are free and its gas is dearer. */
export const gasTargets = (local: boolean): Record<Member, bigint> => {
  const [ben, other] = local ? [parseEther("1"), parseEther("1")] : [parseEther("0.001"), parseEther("0.0005")];
  return { ana: other, ben, cy: other, dee: other };
};

export type Balances = { pool: bigint; private: bigint };

/** What the cast is short of for one take, in words; empty when it can be filmed. Balances in dollar units. */
export function shortfalls(b: Record<Old, Balances>): string[] {
  const out: string[] = [];
  const need = (who: string, what: string, have: bigint, want: bigint) => {
    if (have < want * env.DOLLAR) out.push(`${who} needs ${want} in ${what} and has ${formatDollars(have)}`);
  };
  need("Ana", "the pool (she pays from there)", b.ana.pool, AMOUNTS.pay);
  need("Ana", "private dollars (she joins with them)", b.ana.private, AMOUNTS.joins.ana);
  need("Cy", "private dollars", b.cy.private, AMOUNTS.joins.cy);
  need("Dee", "private dollars", b.dee.private, AMOUNTS.joins.dee);
  return out;
}

/** How many takes these balances pay for. */
export function takesLeft(b: Record<Old, Balances>): number {
  const per = [
    b.ana.pool / (AMOUNTS.pay * env.DOLLAR), b.ana.private / (AMOUNTS.joins.ana * env.DOLLAR),
    b.cy.private / (AMOUNTS.joins.cy * env.DOLLAR), b.dee.private / (AMOUNTS.joins.dee * env.DOLLAR),
  ];
  return Number(per.reduce((a, x) => (x < a ? x : a)));
}

/** A round against the take: who is in it and is not of the take (a stranger), and who of the four is not in it. */
export function judgeRound(members: readonly Address[], cast: Partial<Record<Member, Address>>): { strangers: Address[]; missing: Member[] } {
  const known = Object.values(cast).map((a) => a.toLowerCase());
  return {
    strangers: members.filter((m) => !known.includes(m.toLowerCase())),
    missing: MEMBERS.filter((n) => !cast[n] || !members.some((m) => env.sameAddress(m, cast[n]!))),
  };
}

/** The names and amounts the page reads from sessionStorage["float.cast"]. All of them are chosen by us. */
export function stagingData(cast: Record<Member, Address>, pool: Address, round: number): CastInfo {
  const units = (n: bigint) => String(n * env.DOLLAR);
  const at = (n: Member) => getAddress(cast[n]);
  return {
    labels: Object.fromEntries(MEMBERS.map((n) => [at(n), { label: NAMES[n], role: n === "ben" ? "gets paid" : "member" }])),
    disclosed: {
      [disclosedKey(pool, round)]: {
        joins: { [at("ana")]: units(AMOUNTS.joins.ana), [at("cy")]: units(AMOUNTS.joins.cy), [at("dee")]: units(AMOUNTS.joins.dee) },
        exits: { [at("ben")]: units(AMOUNTS.leave) },
      },
    },
  };
}

// ---------------------------------------------------------------- the state of a take (beside the keys; no key in it)

export type Film = CastInfo & {
  chainId: number;
  pool: Address;
  take: number;
  /** The round this take joins, leaves and closes. */
  round: number;
  /** The block the take was funded at: its transactions are looked for from here. */
  startBlock: number;
  /** wallet -> key file name under FLOAT_KEYS_DIR */
  keys: Record<Member, string>;
};

const filmFile = () => join(env.stateDir(), `film-${env.CHAIN_ID}.json`);
const oldKeys = () => ({ ana: `cast-${CAST_NUMBER}/ana`, cy: `cast-${CAST_NUMBER}/cy`, dee: `cast-${CAST_NUMBER}/dee` });

/** The take in progress on this pool, or null. */
export function readFilm(): Film | null {
  const film = env.readJson<Film | null>(filmFile(), null);
  return film && env.sameAddress(film.pool, env.deployment().pool) ? film : null;
}

/** What every step needs and is not there, by name. Looked at before the chain is asked anything about wallets. */
export function missingKeys(): string[] {
  try {
    keysDir();
  } catch (error) {
    return [(error as Error).message];
  }
  return [...Object.values(oldKeys()), "deployer"].filter((n) => !env.hasKey(n)).map((n) => `${n}.key in FLOAT_KEYS_DIR`);
}

export const keysOf = (film: Film | null): Partial<Record<Member, string>> => ({ ...oldKeys(), ...(film && { ben: film.keys.ben }) });
export const addressesOf = (keys: Partial<Record<Member, string>>) =>
  Object.fromEntries(Object.entries(keys).filter(([, k]) => env.hasKey(k!)).map(([n, k]) => [n, env.who(k!).address])) as Partial<Record<Member, Address>>;

/** Why a chain step stops. The message is the whole story: nothing further was sent. */
export class Stop extends Error {}

export type Say = (line: string) => void;
export type ZamaOf = (name: string) => Promise<ZamaClient>;
/** `send`: false is a dry run, which sends no transaction and writes no file. */
export type Ctx = { send: boolean; say: Say; zamaOf: ZamaOf };

// ---------------------------------------------------------------- reading

const json = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);

/** A name for a member of a round, so that a stranger can be told from a wallet of ours that is in the way. */
function nameOf(address: Address, film: Film | null): string {
  for (const [n, a] of Object.entries(addressesOf(keysOf(film)))) if (env.sameAddress(a, address)) return NAMES[n as Member];
  const fixed = env.fixedWallets().find((w) => env.sameAddress(w.address, address));
  if (fixed) return fixed.label;
  const guests = json<{ address: string; label?: string }[]>(join(ROOT, "web/public/guest-wallets.json"), []);
  const g = guests.findIndex((w) => env.sameAddress(w.address, address));
  if (g >= 0) return guests[g]!.label ?? `Guest ${g + 1}`;
  const casts = json<CastInfo>(join(ROOT, "evidence/casts.json"), { labels: {}, disclosed: {} }).labels;
  return casts[getAddress(address)]?.label ?? "a wallet we do not know";
}

const list = (members: readonly Address[], film: Film | null) => members.map((m) => `${nameOf(m, film)} (${m})`).join(", ");
const bnb = (wei: bigint) => Number(formatEther(wei)).toFixed(6);
const sealedHandle = (token: Address, owner: Address) =>
  env.pc.readContract({ address: token, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [owner] }) as Promise<`0x${string}`>;
const isZero = (handle: string) => /^0x0*$/.test(handle);

async function openRound() {
  const id = await env.currentRound();
  return { id, members: (await readRound(env.pc, env.deployment(), id)).members };
}

/** On the testnet: the repository variable, the hosted runs and this machine. Off means that nothing of ours closes a round. */
export async function keeperState(): Promise<{ off: boolean; line: string }> {
  const local = recentHouseKeepers(env.CHAIN_ID, 60);
  if (local.length) return { off: false, line: `a house keeper on this machine passed in the last minute (process ${local.join(", ")})` };
  if (env.LOCAL) return { off: true, line: "no house keeper on this machine passed in the last minute" };
  const approved = switchedOn();
  const running = (await hostedRuns()).runs.filter((r) => r.status !== "completed").length;
  return {
    off: approved === false && running === 0,
    line: `KEEPER_APPROVED ${approved === undefined ? "could not be read" : `is ${approved}`}, ${running} hosted run(s) not finished, none on this machine`,
  };
}

/** A wallet's own balances, decrypted with its key. Sends nothing. */
async function balancesOf(key: string, zamaOf: ZamaOf): Promise<Balances> {
  const d = env.deployment();
  const zama = await zamaOf(key);
  const open = async (token: Address) => {
    const handle = await sealedHandle(token, env.who(key).address);
    return isZero(handle) ? 0n : zama.userDecrypt(handle, token);
  };
  const shares = await open(d.shares);
  const privateDollars = await open(d.dollars);
  return { pool: sharesToDollars(shares, await exchangeRate(env.pc, d.vToken)), private: privateDollars };
}

/** Reads everything a take needs and says what stands in the way. Returns the blockers. Sends nothing. */
export async function check({ say, zamaOf }: Ctx): Promise<string[]> {
  const blockers: string[] = [];
  const film = readFilm();
  const round = await openRound();
  say(`open round ${round.id}: ${round.members.length} member(s)${round.members.length ? `: ${list(round.members, film)}` : ""}`);
  const { strangers } = judgeRound(round.members, addressesOf(keysOf(film)));
  if (strangers.length) blockers.push(`round ${round.id} holds ${list(strangers, film)}${round.id === STUCK_ROUND ? "; close it first (close-47 --close-47 --send)" : ""}`);
  else if (round.members.length) blockers.push(`round ${round.id} is not empty: a take starts in an empty round`);
  if (round.id > 1) {
    const last = await readRound(env.pc, env.deployment(), round.id - 1);
    say(`round ${last.id}: ${last.state}${last.rescued ? ", rescued" : ""}`);
    if (last.state === "closed" && !last.rescued) blockers.push(`round ${last.id} is closed and not settled`);
  }

  say("test BNB:");
  const keys = { ...keysOf(film), deployer: "deployer", ...(env.hasKey("keeper") && { keeper: "keeper" }) };
  for (const [n, k] of Object.entries(keys)) say(`  ${n.padEnd(9)} ${bnb(await env.pc.getBalance({ address: env.who(k!).address }))}  ${env.who(k!).address}`);
  if (!film) say("  ben       no Ben yet: `fund` makes one");

  const b = {} as Record<Old, Balances>;
  for (const n of OLD) b[n] = await balancesOf(oldKeys()[n], zamaOf);
  say("decrypted with their own keys, in dollars:");
  for (const n of OLD) say(`  ${NAMES[n].padEnd(9)} in the pool ${formatDollars(b[n].pool).padStart(9)}   private dollars ${formatDollars(b[n].private).padStart(9)}`);
  blockers.push(...shortfalls(b));
  say(`these balances pay for ${takesLeft(b)} take(s)`);

  const keeper = await keeperState();
  say(`keeper: ${keeper.line}`);
  if (!keeper.off) blockers.push("the keeper must be off: it would close the round");
  say(blockers.length ? `not ready:\n${blockers.map((x) => `  - ${x}`).join("\n")}` : "ready for a take");
  return blockers;
}

// ---------------------------------------------------------------- the steps that send

/** Nothing is sent into a round that holds anybody else. */
async function onlyOurs(film: Film | null) {
  const round = await openRound();
  const { strangers } = judgeRound(round.members, addressesOf(keysOf(film)));
  if (strangers.length) throw new Stop(`STOP: round ${round.id} holds ${list(strangers, film)}, who is not in the take. Nothing further sent.`);
  return round;
}

async function requireKeeperOff() {
  const keeper = await keeperState();
  if (!keeper.off) throw new Stop(`STOP: the keeper must be off (${keeper.line}). Nothing sent.`);
}

/** A Ben that was never used: nothing received, nothing held, so that all he ever receives is the take's payment. */
async function unused(key: string): Promise<boolean> {
  const d = env.deployment();
  const me = env.who(key).address;
  const received = (await env.pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "receivedCount", args: [me] })) as bigint;
  const held = await Promise.all([d.shares, d.dollars].map((t) => sealedHandle(t, me)));
  return received === 0n && held.every(isZero);
}

/** The next free `film-N/ben`. */
function newBen(): { take: number; key: string } {
  const taken = readdirSync(keysDir()).map((f) => Number(/^film-(\d+)$/.exec(f)?.[1] ?? 0));
  const take = Math.max(0, ...taken) + 1;
  return { take, key: `film-${take}/ben` };
}

function makeKey(name: string) {
  if (env.hasKey(name)) return;
  mkdirSync(join(keysDir(), dirname(name)), { recursive: true });
  writeFileSync(join(keysDir(), `${name}.key`), generatePrivateKey(), { flag: "wx", mode: 0o600 });
}

function write(keys: Record<Member, string>, take: number, round: number, startBlock: number, say: Say): void {
  const d = env.deployment();
  const cast = addressesOf(keys) as Record<Member, Address>;
  const film: Film = { chainId: env.CHAIN_ID, pool: d.pool, take, round, startBlock, keys, ...stagingData(cast, d.pool, round) };
  env.writeJson(filmFile(), film);
  say(`staging data written to film-${env.CHAIN_ID}.json in FLOAT_KEYS_DIR: Ana, Ben, Cy, Dee; 200, 60, 40 in and 80 out in round ${round}`);
}

/** A new Ben if the last one was used; test BNB for the four (Ben 0.001, the others 0.0005); the staging data. */
export async function fund({ send, say }: Ctx): Promise<void> {
  await requireKeeperOff();
  const before = readFilm();
  const film = before && env.hasKey(before.keys.ben) && (await unused(before.keys.ben)) ? before : null;
  const round = await onlyOurs(film ?? before);
  if (!film && round.members.length) throw new Stop(`STOP: round ${round.id} is not empty (${list(round.members, before)}). Nothing sent.`);
  const ben = film ? { take: film.take, key: film.keys.ben } : newBen();
  say(film ? `take ${ben.take}: Ben is unused and is kept` : `take ${ben.take}: ${send ? "a new Ben" : "a new Ben would be made"} (${ben.key}.key)`);

  const targets = gasTargets(env.LOCAL);
  const tops: { member: Member; key: string; missing: bigint }[] = [];
  for (const n of MEMBERS) {
    const key = n === "ben" ? ben.key : oldKeys()[n];
    const have = env.hasKey(key) ? await env.pc.getBalance({ address: env.who(key).address }) : 0n;
    const missing = targets[n] - have;
    say(`  ${NAMES[n].padEnd(4)} has ${bnb(have)}, wanted ${bnb(targets[n])}: ${missing > 0n ? `send ${bnb(missing)}` : "nothing to send"}`);
    if (missing > 0n) tops.push({ member: n, key, missing });
  }
  const total = tops.reduce((s, t) => s + t.missing, BigInt(tops.length * GAS.transfer) * (await env.pc.getGasPrice()));
  const has = await env.pc.getBalance({ address: env.who("deployer").address });
  say(`  from the deployer: ${bnb(total)} with gas; it has ${bnb(has)}`);
  if (has < total) throw new Stop(`STOP: the deployer is short of ${bnb(total - has)} test BNB. Nothing sent.`);
  if (!send) return say("dry run: nothing sent, nothing written");

  makeKey(ben.key);
  const keys = { ...oldKeys(), ben: ben.key };
  for (const n of MEMBERS) refusePersistent(env.who(keys[n]), "film with");
  for (const t of tops) {
    await env.sendBnb(env.who("deployer"), env.who(t.key).address, t.missing);
    say(`  sent ${bnb(t.missing)} to ${NAMES[t.member]}`);
  }
  write(keys, ben.take, round.id, film?.startBlock ?? Number(await env.pc.getBlockNumber()), say);
}

export function needFilm(): Film {
  const film = readFilm();
  if (!film || !env.hasKey(film.keys.ben)) throw new Stop("STOP: no take on this pool yet: run `film-stage fund --send` first. Nothing sent.");
  return film;
}

/** Cy 60, Dee 40, Ana 200 into the open round. One who is already in is not sent again. */
export async function joins({ send, say, zamaOf }: Ctx): Promise<void> {
  const film = needFilm();
  await requireKeeperOff();
  let round = await onlyOurs(film);
  const todo: (keyof typeof AMOUNTS.joins)[] = [];
  for (const n of Object.keys(AMOUNTS.joins) as (keyof typeof AMOUNTS.joins)[]) {
    const waiting = await env.hasPending(round.id, env.who(film.keys[n]).address);
    say(waiting ? `  ${NAMES[n]} is already in round ${round.id}` : `  ${NAMES[n]} joins ${AMOUNTS.joins[n]} in round ${round.id}`);
    if (!waiting) todo.push(n);
  }
  // Everything is looked at before the first join: half a round is worse than none.
  const price = await env.pc.getGasPrice();
  for (const n of todo) {
    const { private: held } = await balancesOf(film.keys[n], zamaOf);
    if (held < AMOUNTS.joins[n] * env.DOLLAR) throw new Stop(`STOP: ${NAMES[n]} has ${formatDollars(held)} private dollars, not ${AMOUNTS.joins[n]}. Nothing sent.`);
    if ((await env.pc.getBalance({ address: env.who(film.keys[n]).address })) < gasOf(["join"]) * price)
      throw new Stop(`STOP: ${NAMES[n]} has no gas for a join: run \`fund\`. Nothing sent.`);
  }
  if (!send) return say("dry run: nothing sent, nothing written");
  for (const n of todo) {
    round = await onlyOurs(film);
    const who = env.who(film.keys[n]);
    refusePersistent(who, "film with");
    await (await who.act()).join(AMOUNTS.joins[n] * env.DOLLAR);
    say(`  ${NAMES[n]}: joined ${AMOUNTS.joins[n]}`);
  }
  write(film.keys, film.take, round.id, film.startBlock, say);
}

/** The check before the press: exactly Ana, Cy and Dee putting in and Ben taking out. Reads only; throws otherwise. */
export async function members({ say }: Pick<Ctx, "say">): Promise<void> {
  const film = needFilm();
  const round = await onlyOurs(film);
  const cast = addressesOf(film.keys) as Record<Member, Address>;
  const { missing } = judgeRound(round.members, cast);
  if (missing.length)
    throw new Stop(`STOP: round ${round.id} is missing ${missing.map((n) => NAMES[n]).join(", ")} (it holds ${list(round.members, film) || "nobody"}).`);
  for (const n of MEMBERS) {
    if ((await env.memberKinds(round.id, cast[n])) !== (n === "ben" ? 2 : 1))
      throw new Stop(`STOP: ${NAMES[n]} should only be ${n === "ben" ? "taking out" : "putting in"} in round ${round.id}.`);
  }
  if (round.id !== film.round) throw new Stop(`STOP: the staging data is for round ${film.round}, the open round is ${round.id}: run \`joins --send\` again.`);
  say(`round ${round.id}: exactly Ana, Cy and Dee putting in and Ben taking out`);
}

/**
 * Closes the round that stands in the way (47 on the testnet), settles it and pays its members out. The owner allowed it;
 * it still only runs with its own flag. `number` can be another one on the mock chain alone.
 */
export async function closeStuck({ send, say }: Ctx, allowed: boolean, number: number = STUCK_ROUND): Promise<void> {
  if (number !== STUCK_ROUND && !env.LOCAL) throw new Stop(`STOP: only round ${STUCK_ROUND} may be closed on the testnet. Nothing sent.`);
  const d = env.deployment();
  const current = await env.currentRound();
  if (number > current) return say(`round ${number} does not exist yet (the open one is ${current}): nothing to close`);
  const view = await readRound(env.pc, d, number);
  say(`round ${number}: ${view.state}, ${view.members.length} member(s)${view.members.length ? `: ${list(view.members, readFilm())}` : ""}`);
  if (view.state === "open" && !view.members.length) return say("it is empty: nothing to close");
  if (view.state !== "open" && !(await Promise.all(view.members.map((m) => env.hasPending(number, m)))).some(Boolean)) return say("it is finished: nothing to do");
  if (view.state === "open" && view.members.length < d.minMembers) throw new Stop(`STOP: ${view.members.length} member(s), ${d.minMembers} are needed to close. Nothing sent.`);
  const gas = gasOf([...(view.state === "open" ? (["close"] as const) : []), "settle", ...view.members.map(() => "claim" as const)]) * (await env.pc.getGasPrice());
  say(`  the deployer spends about ${bnb(gas)} test BNB; it has ${bnb(await env.pc.getBalance({ address: env.who("deployer").address }))}`);
  if (!allowed) throw new Stop(`STOP: closing round ${number} needs its own flag, --close-47. Nothing sent.`);
  if (!send) return say("dry run: nothing sent");
  const deployer = await env.who("deployer").act();
  if (view.state === "open") await deployer.close();
  if (!(await finishRound(number, deployer, (event, extra) => say(`  ${event} ${String(extra?.tx ?? "")}`))))
    throw new Stop(`round ${number} is closed but not settled yet: run close-47 again, or wait for its rescue deadline`);
  say(`round ${number} finished; the open round is ${await env.currentRound()}`);
}

/**
 * Mock chain only: a stand-in for cast 8 as the plan expects to find it (Ana about 240 in the pool, private dollars for all
 * three), so that the whole sequence can be rehearsed on a chain started a moment ago.
 */
export async function rehearsalCast({ send, say }: Ctx): Promise<void> {
  if (!env.LOCAL) throw new Stop("STOP: `rehearsal` makes a stand-in cast on the local mock chain only. Nothing sent.");
  const open = await openRound();
  if (open.members.length) throw new Stop(`STOP: round ${open.id} is not empty. Nothing sent.`);
  say("a stand-in cast 8: Ana joins 240, Cy 10, Dee 10; the deployer closes and pays out");
  if (!send) return say("dry run: nothing sent, nothing written");
  const keys = oldKeys();
  Object.values(keys).forEach(makeKey);
  for (const [n, units] of [["ana", 240n], ["cy", 10n], ["dee", 10n]] as const) {
    const who = env.who(keys[n]);
    await env.fund(who.address);
    const act = await who.act();
    await act.getTestDollars();
    await act.addToPool(units * env.DOLLAR);
  }
  const deployer = await env.who("deployer").act();
  await deployer.close();
  await finishRound(open.id, deployer, () => {});
  say(`stand-in cast ready: round ${open.id} settled, the open round is ${await env.currentRound()}`);
}

/**
 * Clears a take that stopped half way. What the take's wallets have waiting in the open round is taken back, each by its
 * own wallet; a round of the take that was closed and not paid out is settled and paid out (or rescued, after its
 * deadline). Anybody else in a round is left as they are.
 */
export async function clear({ send, say }: Ctx): Promise<void> {
  const film = readFilm();
  const mine = Object.entries(keysOf(film)).filter(([, key]) => env.hasKey(key!)) as [Member, string][];
  const d = env.deployment();
  const current = await env.currentRound();
  const waiting = async (round: number) => {
    const out: [Member, string][] = [];
    for (const [n, key] of mine) if (await env.hasPending(round, env.who(key).address)) out.push([n, key]);
    return out;
  };
  let found = false;
  for (const id of [...new Set([film?.round ?? 0, current - 1])].filter((id) => id >= 1 && id < current)) {
    const owed = await waiting(id);
    if (!owed.length) continue;
    found = true;
    say(`round ${id} is ${(await readRound(env.pc, d, id)).state} and ${owed.map(([n]) => NAMES[n]).join(", ")} are not paid out: the deployer finishes it`);
    if (!send) continue;
    const deployer = await env.who("deployer").act();
    if (!(await finishRound(id, deployer, (event, extra) => say(`  ${event} ${String(extra?.tx ?? "")}`))))
      throw new Stop(`round ${id} is closed but not settled yet: run clear again, or wait for its rescue deadline`);
  }
  const open = await waiting(current);
  const price = await env.pc.getGasPrice();
  for (const [n, key] of open) {
    found = true;
    const who = env.who(key);
    const gas = gasOf(["takeBack"]) * price;
    const short = (await env.pc.getBalance({ address: who.address })) < gas;
    say(`  ${NAMES[n]} takes back what waits in round ${current}${short ? `, after ${bnb(gas * 2n)} test BNB from the deployer` : ""}`);
    if (!send) continue;
    refusePersistent(who, "take back for");
    if (short) await env.fund(who.address, gas * 2n);
    await (await who.act()).withdrawPending();
  }
  if (!found) return say("nothing of the take waits in a round: nothing to clear");
  say(send ? "cleared: nothing of the take waits in a round. The next `fund` makes a new Ben" : "dry run: nothing sent");
}

// ---------------------------------------------------------------- the take's transactions, found again on the chain

export type Found = { tx: Hash; block: bigint; index: number };
export type Take = {
  pay?: Found;
  joins: Partial<Record<Member, Found>>;
  leave?: Found;
  close?: Found;
  settle?: Found;
  claims: Partial<Record<Member, Found>>;
  cashOutRequest?: Found;
  /** What arrived in public, in dollar units. */
  cashOutFinalize?: Found & { dollarUnits: bigint };
};

/** The newest of each, from the take's first block. The public testnet node that serves logs takes 5,000 blocks a time. */
export async function findTake(film: Film): Promise<Take> {
  const d = env.deployment();
  const logs = env.LOCAL ? env.pc : (createPublicClient({ chain: bscTestnet, transport: plainHttp(LOGS_RPC_97) }) as PublicClient);
  const cast = addressesOf(film.keys) as Record<Member, Address>;
  const member = (a: string) => MEMBERS.find((n) => env.sameAddress(cast[n], a));
  const found = (l: { transactionHash: Hash | null; blockNumber: bigint | null; logIndex: number | null }): Found => ({ tx: l.transactionHash!, block: l.blockNumber!, index: l.logIndex! });
  const transfer = parseAbiItem("event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)");
  const requested = parseAbiItem("event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 amount)");
  const finalized = parseAbiItem("event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 encryptedAmount, uint64 cleartextAmount)");
  const poolEvents = abis.pool.filter((x) => x.type === "event");
  const out: Take = { joins: {}, claims: {} };
  const last = await env.pc.getBlockNumber();
  for (let from = BigInt(film.startBlock); from <= last; from += 5_000n) {
    const range = { fromBlock: from, toBlock: from + 4_999n < last ? from + 4_999n : last };
    const [paid, asked, done, pool] = await Promise.all([
      logs.getLogs({ address: d.shares, event: transfer, args: { from: cast.ana, to: cast.ben }, ...range }),
      logs.getLogs({ address: d.dollars, event: requested, args: { receiver: cast.ben }, ...range }),
      logs.getLogs({ address: d.dollars, event: finalized, args: { receiver: cast.ben }, ...range }),
      logs.getLogs({ address: d.pool, events: poolEvents, ...range }),
    ]);
    for (const l of paid) out.pay = found(l);
    for (const l of asked) out.cashOutRequest = found(l);
    for (const l of done) out.cashOutFinalize = { ...found(l), dollarUnits: l.args.cleartextAmount! };
    for (const l of pool) {
      const { eventName, args } = l as unknown as { eventName: string; args: { round?: bigint; member?: Address } };
      if (Number(args.round) !== film.round) continue;
      const who = args.member && member(args.member);
      if (eventName === "Joined" && who) out.joins[who] = found(l);
      else if (eventName === "Left" && who) out.leave = found(l);
      else if (eventName === "Claimed" && who) out.claims[who] = found(l);
      else if (eventName === "RoundClosed") out.close = found(l);
      else if (eventName === "RoundSettled") out.settle = found(l);
    }
  }
  return out;
}

/** A warning when the four were paid out more than three hours after Ana's payment, in words; else null. Unix seconds. */
export function lateness(paidAt: number, paidOutAt: number): string | null {
  const hours = (paidOutAt - paidAt) / 3600;
  return hours > 3 ? `WARNING: ${hours.toFixed(1)} hours lie between Ana's payment and the payout, more than 3` : null;
}

/** `lateness` of a take, from the blocks of its payment and of Ben's payout (now, if he is not paid out yet). */
export async function takeLateness(found: Take): Promise<string | null> {
  if (!found.pay) return null;
  const at = async (blockNumber: bigint) => Number((await env.pc.getBlock({ blockNumber })).timestamp);
  return lateness(await at(found.pay.block), found.claims.ben ? await at(found.claims.ben.block) : Number((await env.pc.getBlock()).timestamp));
}

// ---------------------------------------------------------------- the recordings

export const FPS = 25;
/** Seconds recorded before and after each shot's planned length, for the owner to fit it to the voice. */
export const SPARE = 3;

export function ffmpeg(args: string[]): void {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { encoding: "utf8" });
  if (r.error) throw new Error("ffmpeg is not on the PATH");
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr ?? "").trim().slice(-1200)}`);
}

export function seconds(file: string): number {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  const n = Number(r.stdout);
  if (!(n > 0)) throw new Error(`${file} has no readable duration`);
  return n;
}

const X264 = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), "-movflags", "+faststart"];

/** A picture of the page, and when it was on the screen (ms). */
export type Picture = { at: number; jpeg: Buffer };
/**
 * For every frame of a shot that began at `from`, the newest picture of that moment. Chromium may hand over a picture after a
 * later one; written down as they come, the old one would stand on the film until the page changes again.
 */
export function inOrder(pictures: Picture[], from: number, length: number): { frames: Picture[]; late: number } {
  const sorted = [...pictures].sort((a, b) => a.at - b.at);
  if (!sorted.length) throw new Error("the browser sent no picture of the page");
  let n = 0;
  const frames = Array.from({ length: Math.round(length * FPS) }, (_, i) => {
    while (sorted[n + 1] && sorted[n + 1]!.at <= from + (i * 1000) / FPS) n++;
    return sorted[n]!;
  });
  return { frames, late: pictures.filter((p, i) => i > 0 && p.at < pictures[i - 1]!.at).length };
}
/** The pictures as they are, not encoded again, in a file for `shotFile`. */
export function recordingOf(frames: Picture[], out: string): void {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-c:v", "copy", out], { input: Buffer.concat(frames.map((f) => f.jpeg)) });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr ?? r.error).trim().slice(-1200)}`);
}

/**
 * One shot as an mp4 of `length` seconds: the recording as it is, nothing cropped, scaled or drawn on it. A page that stood
 * still at the end leaves the recording short, so its last frame is held.
 */
export function shotFile(recording: string, length: number, out: string): number {
  ffmpeg(["-i", recording, "-vf", `fps=${FPS},tpad=stop_mode=clone:stop_duration=${Math.ceil(length)},setpts=PTS-STARTPTS`, "-t", length.toFixed(3), "-an", ...X264, out]);
  return seconds(out);
}

/** How far apart the lightest and the darkest point of an empty corner may be: the noise of the encoder on one plain colour. */
const PLAIN = 12;
/**
 * The frames of a finished shot, as seconds from its start, in which the rectangle is not one plain colour. Every frame that is
 * kept is looked at. What lies within 8 px of the edges is left to the look into the page: letters just outside blur that far.
 */
export function cornerOf(file: string, face: { x: number; y: number; width: number; height: number }): number[] {
  const crop = `crop=${face.width - 8}:${face.height - 8}:${face.x + 8}:${face.y}`;
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", file, "-vf", `${crop},signalstats,metadata=mode=print:file=-`, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`the corner of ${file} could not be looked at: ${(r.stderr ?? "").trim().slice(-600)}`);
  const frames = r.stdout.split(/^frame:/m).slice(1);
  if (!frames.length) throw new Error(`${file} has no frame to look at`);
  const read = (frame: string, name: string) => Number(new RegExp(`signalstats\\.${name}=([\\d.]+)`).exec(frame)?.[1]);
  return frames.flatMap((frame) => {
    const wide = ["Y", "U", "V"].map((c) => read(frame, `${c}MAX`) - read(frame, `${c}MIN`));
    if (wide.some(Number.isNaN)) throw new Error(`${file}: a frame without its values`);
    return wide.some((w) => w > PLAIN) ? [Number(/pts_time:([\d.]+)/.exec(frame)?.[1])] : [];
  });
}

/** The film: the shots in order, each without its spare seconds, with plain cuts. */
export function joinShots(shots: { file: string; length: number }[], out: string): number {
  ffmpeg([
    ...shots.flatMap((s) => ["-ss", String(SPARE), "-t", (s.length - 2 * SPARE).toFixed(3), "-i", s.file]),
    "-filter_complex", `${shots.map((_, i) => `[${i}:v]setsar=1,setpts=PTS-STARTPTS[v${i}]`).join(";")};${shots.map((_, i) => `[v${i}]`).join("")}concat=n=${shots.length}:v=1:a=0[out]`,
    "-map", "[out]", "-an", ...X264, out,
  ]);
  return seconds(out);
}
