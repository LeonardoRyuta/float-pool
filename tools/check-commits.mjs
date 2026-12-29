// pnpm check:commits            every commit, every tracked file, and history against local key files
// check-commits.mjs --message F  commit-msg hook: the message and the author identity
// It rejects attribution lines because the owner asked for none in commit messages. That does not hide the use of AI: AI
// agents wrote the code under the owner's direction and also made commits. AI_USAGE.md says so and lists the work.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 29 });
const TRAILER = /^\s*co-authored-by\s*:|generated with .*claude|\u{1F916} generated with/imu;
const NOREPLY = /@users\.noreply\.github\.com$/i;
const COMMITTER_OK = (e) => NOREPLY.test(e) || e === "noreply@github.com";
const USERS_PATH = /(?:[A-Za-z]:|(?<![\w.])\/[a-z])[\\/]+Users[\\/]+[\w.-]+|(?<![\w])Users\\{1,2}[\w.-]+/;
const GUEST_FILE = "web/public/guest-wallets.json"; // published on purpose
const problems = [];

const msgAt = process.argv.indexOf("--message");
if (msgAt !== -1) {
  const msg = readFileSync(process.argv[msgAt + 1], "utf8").split("\n").filter((l) => !l.startsWith("#")).join("\n");
  if (TRAILER.test(msg)) problems.push("commit message carries an attribution line (co-author or generated-with)");
  for (const v of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"]) {
    const email = /<([^>]*)>/.exec(git("var", v))?.[1] ?? "";
    if (!NOREPLY.test(email)) problems.push(`${v} is not a GitHub noreply address; set the repository's user.email`);
  }
  finish();
}

const root = git("rev-parse", "--show-toplevel").trim();
process.chdir(root);

const commits = git("log", "--all", "--format=%H%x00%ae%x00%ce%x00%B%x01").split("\x01").map((s) => s.trim()).filter(Boolean);
for (const c of commits) {
  const [hash, author, committer, body] = c.split("\x00");
  const id = hash.slice(0, 8);
  if (!NOREPLY.test(author)) problems.push(`${id}: author email is not a GitHub noreply address`);
  if (!COMMITTER_OK(committer)) problems.push(`${id}: committer email is not a GitHub noreply address`);
  if (TRAILER.test(body)) problems.push(`${id}: attribution line in the commit message`);
}

function keysDir() {
  if (process.env.FLOAT_KEYS_DIR) return process.env.FLOAT_KEYS_DIR;
  if (!existsSync(".env")) return "";
  return /^FLOAT_KEYS_DIR=(.+)$/m.exec(readFileSync(".env", "utf8"))?.[1].trim().replace(/^["']|["']$/g, "") ?? "";
}
function needles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "guests") out.push(...needles(p)); continue; }
    const text = readFileSync(p, "utf8").trim();
    const hex = /^(?:0x)?([0-9a-fA-F]{64})$/.exec(text)?.[1];
    if (hex) out.push({ name: e.name, value: hex.toLowerCase() });
    else if (text.length >= 16) out.push({ name: e.name, value: text.toLowerCase() });
  }
  return out;
}
const dir = keysDir();
const keys = dir && existsSync(dir) ? needles(dir) : [];

const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
for (const file of tracked) {
  if (!existsSync(file)) continue;
  const text = readFileSync(file, "utf8");
  if (/\.(key|pem)$/.test(file) || /(^|\/)\.env$/.test(file)) problems.push(`${file}: secret file is tracked`);
  if (USERS_PATH.test(text)) problems.push(`${file}: contains a user profile path`);
  if (file === GUEST_FILE) continue;
  const lower = text.toLowerCase();
  for (const k of keys) if (lower.includes(k.value)) problems.push(`${file}: contains the contents of key file ${k.name}`);
}
if (keys.length && commits.length) {
  const history = git("log", "--all", "-p", "--no-color", "--", ".", `:(exclude)${GUEST_FILE}`).toLowerCase();
  for (const k of keys) if (history.includes(k.value)) problems.push(`git history contains the contents of key file ${k.name}`);
}

console.log(`checked ${commits.length} commits, ${tracked.length} tracked files, ${keys.length} key files${keys.length ? "" : " (no FLOAT_KEYS_DIR keys found: key scan skipped)"}`);
finish();

function finish() {
  if (problems.length) {
    console.error(problems.map((p) => "FAIL " + p).join("\n"));
    process.exit(1);
  }
  if (msgAt === -1) console.log("check:commits OK");
  process.exit(0);
}
