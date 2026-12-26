// FLOAT_KEYS_DIR/stage.json (C5): the current cast and the amounts we chose, in the CastInfo shape the web app merges.
// No keys. A per-chain copy is what the scripts read back, so a local rehearsal never hides the testnet cast.
import { join } from "node:path";
import { disclosedKey, type Address, type CastInfo } from "@float/core";
import * as env from "./env.js";

export const CAST = ["ana", "ben", "cy", "dee", "eli"] as const;
export type CastName = (typeof CAST)[number];
export type Stage = CastInfo & {
  chainId: number;
  pool: Address;
  cast: number;
  /** wallet name -> key file name under FLOAT_KEYS_DIR */
  keys: Record<CastName, string>;
};

const chainFile = () => join(env.stateDir(), `stage-${env.CHAIN_ID}.json`);

export const readStage = () => env.readJson<Stage | null>(chainFile(), null);

export function writeStage(stage: Stage): string {
  const shared = join(env.stateDir(), "stage.json");
  env.writeJson(chainFile(), stage);
  env.writeJson(shared, stage);
  return shared;
}

/** Add an amount we chose to a round; a take-back passes null to remove the wallet's amounts. */
export function disclose(stage: Stage, round: number, member: Address, side: "joins" | "exits", dollarUnits: bigint | null): void {
  const entry = (stage.disclosed[disclosedKey(stage.pool, round)] ??= { joins: {}, exits: {} });
  if (dollarUnits === null) {
    delete entry.joins[member];
    delete entry.exits[member];
  } else entry[side][member] = String(BigInt(entry[side][member] ?? 0) + dollarUnits);
}
