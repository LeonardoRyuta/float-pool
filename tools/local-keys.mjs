// node tools/local-keys.mjs: stand-in wallets for the keeper and the staging script on the local mock chain only.
// Writes Hardhat's published development accounts 6 to 9 into FLOAT_KEYS_DIR (they are funded by `pnpm local` and are
// worthless anywhere else) and prints the line that signs the app in as account 1. An existing key file is never touched.
// The house accounts come from local-house.json, which the local app reads to label them as ours.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

const dir = process.env.FLOAT_KEYS_DIR;
if (!dir) {
  console.error("set FLOAT_KEYS_DIR to a directory outside the repository first");
  process.exit(1);
}
const dev = (i) => toHex(mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: i }).getHdKey().privateKey);

mkdirSync(dir, { recursive: true });
const house = JSON.parse(readFileSync(new URL("./local-house.json", import.meta.url), "utf8"));
[{ name: "deployer", account: 6 }, { name: "keeper", account: 7 }, ...house].forEach(({ name, account }) => {
  const file = join(dir, `${name}.key`);
  if (existsSync(file)) return console.log(`${name}.key exists: left as it is`);
  writeFileSync(file, dev(account), { flag: "wx", mode: 0o600 });
  console.log(`${name}.key written (development account ${account})`);
});
console.log(`\nTo use the app as a member, run this in the browser console on http://localhost:4173 and reload:`);
console.log(`sessionStorage.setItem("float.testKey", "${dev(1)}")`);
