// The keeper's status file: FLOAT_KEYS_DIR/keeper-status-<chain>.json, rewritten at every pass. It holds public facts
// only (addresses, balances, times), no key and no amount of ours, so it can be shown or served as it is.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Address } from "@float/core";
import * as env from "./env.js";

export type KeeperStatus = {
  at: string;
  chain: number;
  pid: number;
  /** ok: working. low: a wallet has gas for fewer than four rounds. stopped: it gave up and exited with an error. */
  state: "ok" | "low" | "paused" | "stopped";
  /** One sentence for a person. */
  line: string;
  house: boolean;
  payVisitors: boolean;
  /** Rounds the emptiest wallet can still pay for, at the current gas price. */
  roundsLeft?: number;
  wallets?: { name: string; address: Address; wei: string; roundsLeft: number }[];
  toppedUpTodayWei?: string;
  dailyCapWei?: string;
};

const file = () => join(env.stateDir(), `keeper-status-${env.CHAIN_ID}.json`);

export function writeStatus(status: Omit<KeeperStatus, "at" | "chain" | "pid">): void {
  const text = JSON.stringify({ at: new Date().toISOString(), chain: env.CHAIN_ID, pid: process.pid, ...status }, null, 2) + "\n";
  writeFileSync(`${file()}.tmp`, text);
  renameSync(`${file()}.tmp`, file()); // a reader never sees half a file
}

export const readStatus = (): KeeperStatus | null => (existsSync(file()) ? (JSON.parse(readFileSync(file(), "utf8")) as KeeperStatus) : null);

/** Whether the keeper is serving, from its last status. A loop writes every 15 s; one slow decryption can take minutes. */
export function judgeStatus(s: KeeperStatus | null, now = Date.now()): { ok: boolean; line: string } {
  if (!s) return { ok: true, line: "keeper on this machine: has not run here" };
  const seconds = Math.round((now - Date.parse(s.at)) / 1000);
  const line = `keeper on this machine: ${s.state}, ${seconds} s ago. ${s.line}`;
  return { ok: s.state !== "stopped", line: seconds > 600 && s.state !== "stopped" ? `${line} It has been silent for more than ten minutes.` : line };
}
