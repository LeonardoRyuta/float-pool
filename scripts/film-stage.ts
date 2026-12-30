// tsx scripts/film-stage.ts <check|fund|joins|members|close-47|clear|rehearsal> [--send] [--close-47] [--local] [--round N]
// The chain steps of one take of the video. A dry run unless --send: no transaction, no key made, no file written.
//   check      reads: the cast's balances, the open round, the keeper. Says what stands in the way.
//   fund       a new Ben if the last one was used, test BNB for the four, and the names and amounts the page shows.
//   joins      Cy 60, Dee 40, Ana 200 into the open round. Stops if anybody else is in it.
//   members    reads: exactly Ana, Cy, Dee and Ben are in the round, or it stops.
//   close-47   closes, settles and pays out round 47. Needs --close-47 beside --send.
//   clear      a take that stopped half way: takes back what its wallets have waiting, or finishes its closed round.
//   rehearsal  mock chain only: a stand-in for the cast, so the steps above can be run on a new chain.
// Ana's payment, Ben's leave, the close of the filmed round and the cash-out are presses on the page (`pnpm capture`).
import { args, fail, finish, LOCAL, reason, start, zamaOf, say } from "./lib/common.js";
import { check, clear, closeStuck, fund, joins, members, missingKeys, rehearsalCast, Stop, STUCK_ROUND, type Ctx } from "./lib/film.js";

const STEPS = ["check", "fund", "joins", "members", "close-47", "clear", "rehearsal"] as const;
const USAGE = `usage: tsx scripts/film-stage.ts <${STEPS.join("|")}> [--send] [--close-47] [--local] [--round N (mock chain)]`;

const flag = (name: string) => {
  const at = args.indexOf(name);
  if (at >= 0) args.splice(at, 1);
  return at >= 0;
};
const send = flag("--send");
const closeFlag = flag("--close-47");
const at = args.indexOf("--round");
const round = at < 0 ? undefined : Number(args.splice(at, 2)[1]);
const step = args[0] as (typeof STEPS)[number];
if (args.length !== 1 || !STEPS.includes(step)) fail(USAGE);
if (send && process.argv.includes("--dry-run")) fail("--send and --dry-run do not go together");

await start(`film-stage ${step}`);
if (!send) say("dry run: nothing is sent");
// The mock chain makes the cast's keys itself, with `rehearsal`; the deployer's stand-in comes from tools/local-keys.mjs.
const missing = missingKeys().filter((m) => !(step === "rehearsal" && m.startsWith("cast-")));
const hint = LOCAL ? "\nOn the mock chain `tsx scripts/film-stage.ts rehearsal --send --local` makes stand-ins for the cast." : "";
if (missing.length) fail(`film-stage cannot start, missing:\n${missing.map((m) => `- ${m}`).join("\n")}${hint}\nNothing sent.`);

const ctx: Ctx = { send, say, zamaOf };
let blocked = false;
try {
  if (step === "check") blocked = (await check(ctx)).length > 0;
  else if (step === "fund") await fund(ctx);
  else if (step === "joins") await joins(ctx);
  else if (step === "members") await members(ctx);
  else if (step === "close-47") await closeStuck(ctx, closeFlag, round ?? STUCK_ROUND);
  else if (step === "clear") await clear(ctx);
  else await rehearsalCast(ctx);
} catch (error) {
  fail(error instanceof Stop ? error.message : reason(error));
}
// finish() ends with 0; a check that found something in the way ends with 1.
if (blocked) fail("film-stage check: not ready. Nothing sent.");
finish();
