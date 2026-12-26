// One thing at a time: a member's action, the step it is at, and how it failed. Held outside React, so it survives the
// round panel moving from "open" to "closed" while a round is being finished.
import { actions, publicExit, type Address, type Deployment, type Hash, type ZamaClient } from "@float/core";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { BaseError, ContractFunctionRevertedError, InsufficientFundsError, UserRejectedRequestError } from "viem";
import { LOCAL, mainDeployment, pc } from "../../app/env";
import { useSigner, type Signer } from "../../app/signer";
import { recordActivity } from "../../app/stores";
import { zamaFor } from "../../app/zama";

export type Task = { key: string; phase?: string; step: string; usual?: string };

let task: Task | null = null;
const errors = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const changed = () => listeners.forEach((f) => f());

/** The wait for the input proof on chain 97. The local mock is instant, so it promises nothing. */
const ENCRYPT_USUAL = LOCAL ? undefined : "about 8 s";

/** The key network needs a moment after a transaction before it can open a new value. */
const PATIENCE_MS = 180_000;

export type Session = {
  d: Deployment;
  me: Address;
  a: ReturnType<typeof actions>;
  exit: ReturnType<typeof publicExit>;
  zama: ZamaClient;
  /** "Step 1 of 2" in front of whatever the action is doing. */
  phase(text: string | undefined): void;
  step(text: string, usual?: string): void;
  record(hash: Hash, title: string, detail?: string): void;
};

export async function openSession(signer: Signer, d: Deployment, show: (t: Partial<Task>) => void = () => {}): Promise<Session> {
  const base = await zamaFor(signer.walletClient);
  const me = signer.address;
  let now: Partial<Task> = {};
  const step = (text: string, usual?: string) => show((now = { step: text, usual }));
  const zama: ZamaClient = {
    ...base,
    async encrypt64(value, contract, user) {
      step("Encrypting on your device", ENCRYPT_USUAL);
      const sealed = await base.encrypt64(value, contract, user);
      step(signer.kind === "injected" ? "Sending: confirm it in your wallet" : "Sending");
      return sealed;
    },
    async userDecrypt(handle, contract) {
      const before = now;
      step("Reading your own amount");
      try {
        return await base.userDecrypt(handle, contract);
      } finally {
        if (before.step) step(before.step, before.usual);
      }
    },
    async publicDecrypt(handles) {
      const started = Date.now();
      for (;;)
        try {
          return await base.publicDecrypt(handles);
        } catch (error) {
          if (Date.now() - started > PATIENCE_MS) throw new Error("Zama's network did not answer. Your money is not lost, but it waits for the network; try again in a while", { cause: error });
          await new Promise((done) => setTimeout(done, 4_000));
        }
    },
  };
  const context = { pc, wc: signer.walletClient, zama, d };
  return {
    d, me, zama, step,
    a: actions(context),
    exit: publicExit(context),
    phase: (phase) => show({ phase }),
    record: (hash, title, detail) => recordActivity(me, { hash, title, detail }),
  };
}

const REVERTS: Record<string, string> = {
  RoundHeld: "The round needs more members before it can close",
  NothingPending: "Nothing of yours is waiting in the open round. It may have closed a moment ago",
  RateMoved: "Venus's rate moved too far while the round was closed. After the deadline anyone can rescue it and you get your exact amount back",
  TooLate: "The deadline of this round has passed. It can only be rescued now",
  TooEarly: "This round cannot be rescued before its deadline",
  VenusError: "Venus refused the transfer. Nothing moved",
  VenusShortfall: "Venus would have paid too little, so the pool refused. Nothing moved",
};

export function explain(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You declined it in your wallet. This step was not sent.";
    // Nodes word it differently, and viem knows only some of the wordings.
    const poor = (e: unknown) => e instanceof InsufficientFundsError || /(insufficient|enough) funds/i.test(`${(e as Error)?.message} ${(e as BaseError)?.details}`);
    if (error.walk(poor)) return "This wallet does not have enough test BNB for the fee. This step was not sent. Send it a little test BNB and try again.";
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const known = revert && REVERTS[revert.data?.errorName ?? ""];
    return `${known || error.shortMessage.split("\n")[0]}`.replace(/\.?$/, ".");
  }
  const text = (error instanceof Error ? error.message : String(error)).split("\n")[0]!;
  // The core library checks amounts against the decrypted balance before it sends.
  const refused = /^(cannot|join less|there is|there are|fewer)/.test(text);
  return `${text[0]?.toUpperCase()}${text.slice(1)}`.replace(/\.?$/, ".") + (refused ? " Nothing was sent." : "");
}

/** `await run("pay", "Checking…", async (s) => …)`: true when it went through. Refuses while something else is running. */
export function useRun() {
  const { signer } = useSigner();
  const queries = useQueryClient();
  return useCallback(
    async (key: string, first: string, work: (s: Session) => Promise<void>): Promise<boolean> => {
      const d = mainDeployment();
      if (!signer || !d || task) return false;
      const errorKey = `${signer.address}:${key}`;
      errors.delete(errorKey);
      task = { key, step: first };
      changed();
      const show = (t: Partial<Task>) => {
        task = { ...task!, ...t };
        changed();
      };
      try {
        await work(await openSession(signer, d, show));
        return true;
      } catch (error) {
        console.warn(`${key} failed`, error);
        errors.set(errorKey, explain(error));
        return false;
      } finally {
        task = null;
        changed();
        // Balances are decrypted again only when their handles change (see figures.ts).
        void queries.invalidateQueries({ predicate: (q) => !["figures", "received"].includes(q.queryKey[0] as string) });
      }
    },
    [signer, queries],
  );
}

export const useTask = () => useSyncExternalStore(subscribe, () => task);
export function useTaskError(key: string): string | undefined {
  const { signer } = useSigner();
  return useSyncExternalStore(subscribe, () => errors.get(`${signer?.address}:${key}`));
}
