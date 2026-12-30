// Every address of the app, in one place. Hash routes: "/pay" is "#/pay" in the address bar.
import type { Address, Hash } from "@float/core";

export const paths = {
  home: "/", app: "/app", pay: "/pay", received: "/received", add: "/add", takeOut: "/take-out", cashOut: "/cash-out",
  wallet: "/wallet", round: "/round", network: "/network", networkDetails: "/network/details", outside: "/outside", how: "/how",
  limits: "/limits", replay: "/replay", reader: "/reader",
} as const;
/** Fills the field, sends nothing. */
export const payTo = (to: Address) => `/pay?to=${to}`;
export const txPath = (hash: Hash, who?: boolean) => `/tx/${hash}${who ? "?who=1" : ""}`;
export const roundPath = (id: number, details?: boolean) => `/round/${id}${details ? "/details" : ""}`;
export const isTxHash = (text: string | null | undefined): text is Hash => /^0x[0-9a-fA-F]{64}$/.test(text ?? "");
