// node tools/zama-keys.mjs          copies Zama's public testnet key files into web/public/zama
// node tools/zama-keys.mjs --check  compares the copies with what Zama serves now, byte for byte
// The two files are the same for everybody. In private network mode the page takes them from its own site, so that Zama's
// file host does not see the member. Nothing about them is secret.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../web/public/zama/", import.meta.url));
const list = fileURLToPath(new URL("../web/src/app/zama-keys.json", import.meta.url));
const { response } = await (await fetch("https://relayer.testnet.zama.org/v2/keyurl")).json();
const urls = [response.fheKeyInfo[0].fhePublicKey.urls[0], response.crs["2048"].urls[0]];
const check = process.argv.includes("--check");
const files = {};
mkdirSync(dir, { recursive: true });
for (const url of urls) {
  const { pathname } = new URL(url);
  const bytes = Buffer.from(await (await fetch(url)).arrayBuffer());
  const name = `${pathname.split("/").at(-2)}-${pathname.slice(-8)}.bin`;
  files[pathname] = name;
  if (check && !readFileSync(dir + name).equals(bytes)) throw new Error(`${name} differs from ${url}`);
  if (!check) writeFileSync(dir + name, bytes);
  console.log(name, bytes.length, "bytes, sha256", createHash("sha256").update(bytes).digest("hex"));
}
const text = JSON.stringify(files, null, 2) + "\n";
if (check && readFileSync(list, "utf8").replaceAll("\r", "") !== text) throw new Error("web/src/app/zama-keys.json names other files");
if (!check) writeFileSync(list, text);
console.log(check ? "the copies are what Zama serves" : "written");
