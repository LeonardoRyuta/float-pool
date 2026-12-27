// The guest wallets file the site reads: [{ address, privateKey, label }]. The published copy is
// web/public/guest-wallets.json; until publishing is approved it lives beside the keys, outside the repository.
import { join } from "node:path";
import { ROOT, keysDir } from "@float/core/node";
import { LOCAL } from "./env.js";
import { existsSync, readFileSync } from "node:fs";
import type { Address, Hex } from "@float/core";

export type GuestWallet = { address: Address; privateKey: Hex; label: string };
export const PUBLISHED = join(ROOT, "web", "public", "guest-wallets.json");
export const UNPUBLISHED = () => join(keysDir(), "guests", "guest-wallets.json");

export function guestWallets(): GuestWallet[] {
  // The hosted keeper has only the published file; on the team machine the unpublished one works too.
  // The published ones belong to BSC testnet: the mock chain has its own.
  for (const path of LOCAL ? [UNPUBLISHED()] : [PUBLISHED, UNPUBLISHED()]) if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8")) as GuestWallet[];
  return [];
}
