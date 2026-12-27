// node tools/check-dist.mjs   before every deploy of web/dist, after `pnpm build`
// Fails if the built site holds a private key other than the published guest keys, or an e-mail address. A key looks like
// a transaction hash (64 hex digits), so every such string is turned into the address it would control, and that address
// is looked up among all wallets this repository names. With FLOAT_KEYS_DIR the key files themselves are looked for too.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { privateKeyToAddress } from "viem/accounts";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "web", "dist");
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const text = (file) => readFileSync(file, "latin1");

const guests = existsSync(join(dist, "guest-wallets.json")) ? JSON.parse(text(join(dist, "guest-wallets.json"))) : [];
const allowed = new Set(guests.map((g) => g.privateKey.slice(2).toLowerCase()));
const known = new Set(walk(join(root, "evidence")).flatMap((f) => text(f).match(/0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g) ?? []).map((a) => a.toLowerCase()));
const problems = [];
const fixed = JSON.parse(text(join(root, "evidence", "wallets.json")));
for (const g of guests) if (fixed.some((w) => w.address.toLowerCase() === g.address.toLowerCase())) problems.push(`${g.address}: one of our own wallets is published as a guest`);

const keysDir = process.env.FLOAT_KEYS_DIR;
const secrets = keysDir && existsSync(keysDir)
  ? walk(keysDir).filter((f) => f.endsWith(".key")).map((f) => text(f).trim().replace(/^0x/, "").toLowerCase()).filter((k) => /^[0-9a-f]{64}$/.test(k) && !allowed.has(k))
  : [];

const mails = new Set();
let strings = 0;
const files = walk(dist);
for (const file of files) {
  const body = text(file);
  const name = file.slice(dist.length + 1);
  for (const hex of new Set(body.match(/(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])/g) ?? [])) {
    if (allowed.has(hex.toLowerCase())) continue;
    strings++;
    let address;
    try {
      address = privateKeyToAddress(`0x${hex}`).toLowerCase();
    } catch {
      continue; // not a valid key
    }
    if (known.has(address)) problems.push(`${name}: holds the private key of ${address}`);
  }
  const lower = body.toLowerCase();
  if (secrets.some((k) => lower.includes(k))) problems.push(`${name}: holds the contents of a key file`);
  if (/\.(js|css|html|json|md|txt|svg)$/.test(name))
    for (const mail of new Set(body.match(/[\w.+-]{1,64}@[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|dev|me|ch|de|uk|fr|eu)\b/gi) ?? [])) mails.add(`${name}: ${mail}`);
}
// Addresses of the authors of bundled packages and fonts are public in their license texts; nobody else's belongs here.
const LICENSED = /^(THIRD_PARTY_NOTICES\.md|fonts[\\/]OFL\.txt): /;
for (const m of mails) if (!LICENSED.test(m)) problems.push(`e-mail address in ${m}`);

// Every bundled package's licence has to travel with it; the build writes them (web/vite.config.ts).
const notices = existsSync(join(dist, "THIRD_PARTY_NOTICES.md")) ? text(join(dist, "THIRD_PARTY_NOTICES.md")) : "";
for (const name of ["react-dom", "viem", "wagmi", "zustand", "@fhevm/sdk", "@nymproject/mix-fetch", "@nymproject/mix-tunnel"])
  if (!new RegExp(`^### ${name} [\\d.]+ `, "m").test(notices.split("## Every package in this build")[1] ?? "")) problems.push(`THIRD_PARTY_NOTICES.md: no licence text for ${name}`);

console.log(`${files.length} files, ${strings} strings of 64 hex digits checked, ${guests.length} guest wallets published, ${secrets.length} key files compared`);
if (problems.length) {
  console.error(problems.map((p) => `FAIL ${p}`).join("\n"));
  process.exit(1);
}
console.log("check-dist OK");
