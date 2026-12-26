// The one place a script needs the key itself: to hand a test wallet to a browser this process controls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keysDir, loadKey } from "@float/core/node";
import type { Hex } from "viem";

/** Never print or store the result. `loadKey` checks the name and the format first. */
export function rawKey(name: string): Hex {
  loadKey(name);
  return readFileSync(join(keysDir(), `${name}.key`), "utf8").trim() as Hex;
}
