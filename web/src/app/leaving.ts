// Before private mode is turned on. The page that is left has asked the chain's node directly, and a request of it does not end
// with it: a reload breaks it off, viem then asks the next address at once, and the site's service worker finishes that one
// while the private page is already there. So the old page first asks nothing more and waits for what is under way.
import { useSyncExternalStore } from "react";
import { PRIVATE } from "./route";

let left = false;
let held: (() => void)[] = [];
/** The page stays after all: what it wanted to ask meanwhile is asked now. */
const stay = () => {
  left = false;
  held.forEach((go) => go());
  held = [];
};
const underWay = new Set<object>();

if (!PRIVATE) {
  const own = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "object" && "url" in input ? input.url : String(input), location.href);
    if (!/^http/.test(url.protocol) || url.origin === location.origin) return own(input, init);
    while (left) await new Promise<void>((go) => held.push(go)); // neither sent nor failed: a failure would only be tried again
    const one = {};
    underWay.add(one);
    try {
      return await own(input, init);
    } finally {
      underWay.delete(one);
    }
  };
  // Another way to leave, such as an address typed over this page: at least nothing is asked again.
  addEventListener("pagehide", () => void (left = true));
  addEventListener("pageshow", ({ persisted }) => {
    stay();
    if (persisted) now(undefined);
  });
}

const LONGEST_MS = 5_000;
/** Long enough for a slow connection. When the new page begins to arrive this one is gone, so that one is never given up. */
const STILL_HERE_MS = 25_000;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** `asking`: requests are still under way. `loading`: the private page is asked for. `missed`: it did not load. */
type Step = "asking" | "loading" | "missed" | undefined;
let step: Step;
let press = 0;
const listeners = new Set<() => void>();
const now = (next: Step) => {
  step = next;
  listeners.forEach((f) => f());
};
/** The same on every page of the app: a member may go on to another one meanwhile and come back. */
export const useLeaving = () => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => step);

/**
 * Leaves by `go`, a reload. From now on this page asks no other host, and it goes when nothing is under way, or after five
 * seconds. If the page is still here twenty-five seconds later, because the load was stopped or brings no page, it goes on as
 * before. What is left of that load is given up first: it must not come through after the page has begun to ask again.
 */
export async function leaveBy(go: () => void): Promise<void> {
  const mine = ++press;
  left = true;
  now("asking");
  // An answer counts here when it begins to come in; the moment more is for the rest of it.
  for (const until = Date.now() + LONGEST_MS; underWay.size && Date.now() < until; ) await pause(20);
  await pause(200);
  now("loading");
  go();
  await pause(STILL_HERE_MS);
  if (!left || mine !== press) return; // it was away and has come back
  window.stop();
  stay();
  now("missed");
}
