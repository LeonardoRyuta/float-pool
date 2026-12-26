// Fay, Gus and Hal hold the aged position. Every script that takes money out of the pool, cashes out or sweeps a wallet
// asks here first. A wallet is known by its key file's name and by its address in evidence/wallets.json; either one is
// enough to refuse, and so is a key that belongs to another entry than its name says.
import * as env from "../../keeper/env.js";

/** The key file and evidence/wallets.json do not describe the same wallet, so nothing should be sent with it. */
export class KeyMismatch extends Error {}

/** `standIns`: on the mock chain the deployer, keeper and house names are played by development accounts. */
export function judgeWallet(name: string, address: string, doing: string, fixed: env.FixedWallet[], standIns: boolean): void {
  const named = fixed.find((w) => w.name === name);
  const listed = fixed.find((w) => env.sameAddress(w.address, address));
  const kept = [named, listed].find((w) => w?.persistent);
  if (kept) throw new Error(`refused to ${doing}: ${kept.label} is persistent and is never part of a cleanup, sweep or fresh cast`);
  if (listed && listed.name !== name)
    throw new KeyMismatch(`refused to ${doing}: ${name}.key is the key of ${listed.label} (${address}). Nothing sent with it.`);
  if (named && !listed && !standIns)
    throw new KeyMismatch(`refused to ${doing}: ${name}.key gives ${address}, evidence/wallets.json says ${named.address}. Nothing sent with it.`);
}

export const refusePersistent = (w: { name: string; address: string }, doing: string) =>
  judgeWallet(w.name, w.address, doing, env.fixedWallets(), env.LOCAL);
