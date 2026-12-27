// pnpm guests            create the guest keys (once) and their wallets file
// pnpm guests --status   each guest wallet's test BNB and private dollars
// pnpm guests --publish  write web/public/guest-wallets.json, which publishes the keys on purpose once committed.
//                        Needs the human's yes: it refuses unless FLOAT_GUESTS_APPROVED=1.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { abis, type Hex } from "@float/core";
import { keysDir, loadKey, setting } from "@float/core/node";
import { formatEther } from "viem";
import { generatePrivateKey } from "viem/accounts";
import * as env from "../keeper/env.js";
import { guestWallets, PUBLISHED, UNPUBLISHED, type GuestWallet } from "../keeper/guestfile.js";

/** Each needs gas for a visit. More can be added when there is more test BNB: raise this, publish, commit. */
const GUESTS = 3;

const args = process.argv.slice(2).filter((a) => a !== "--" && a !== "--local");
if (args.some((a) => a !== "--status" && a !== "--publish")) fail("usage: pnpm guests [--status | --publish]");

if (args.includes("--status")) await status();
else create(args.includes("--publish"));
env.closeZama();
process.exit(0);

function create(publish: boolean): void {
  if (publish && setting("FLOAT_GUESTS_APPROVED") !== "1")
    fail("publishing the guest keys needs the human's yes (HUMAN_TODO.md); then run with FLOAT_GUESTS_APPROVED=1");
  mkdirSync(join(keysDir(), "guests"), { recursive: true });
  let created = 0;
  const wallets: GuestWallet[] = Array.from({ length: GUESTS }, (_, i) => i + 1).map((n) => {
    const name = `guests/guest${n}`;
    const file = join(keysDir(), `${name}.key`);
    if (!existsSync(file)) {
      writeFileSync(file, generatePrivateKey(), { flag: "wx", mode: 0o600 });
      created++;
    }
    const { address } = loadKey(name); // validates the file
    // The one place a key leaves its own file: these are published on purpose (TASKS.md section 2, rule 3).
    return { address, privateKey: readFileSync(file, "utf8").trim() as Hex, label: `Guest ${n}` };
  });
  const target = publish ? PUBLISHED : UNPUBLISHED();
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(wallets, null, 2) + "\n");
  for (const w of wallets) console.log(`${w.label}  ${w.address}`);
  console.log(`${created} new keys; wallets file written ${publish ? "to web/public/guest-wallets.json (commit it to publish)" : "beside the keys, NOT published"}`);
}

async function status(): Promise<void> {
  await env.assertChain();
  const d = env.deployment();
  const wallets = guestWallets();
  if (!wallets.length) fail("no guest wallets yet: run `pnpm guests`");
  console.log(`chain ${env.CHAIN_ID}\nguest     address                                     tBNB        private dollars`);
  for (const g of wallets) {
    const zama = await env.whoIs(`guest ${g.address}`, g.privateKey).zama();
    const handle = (await env.pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [g.address] })) as Hex;
    const bnb = formatEther(await env.pc.getBalance({ address: g.address }));
    const dollars = Number(await zama.userDecrypt(handle, d.dollars)) / 1e6;
    console.log(`${g.label.padEnd(9)} ${g.address}  ${Number(bnb).toFixed(6)}  ${dollars.toFixed(2)}`);
  }
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
