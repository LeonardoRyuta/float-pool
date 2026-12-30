// Before private mode is turned on. The page that is left has asked the chain's node directly, and a request of it does not end
// with it: a reload breaks it off, viem then asks the next address at once, and the site's service worker finishes that one
// while the private page is already there. So the old page first asks nothing more and waits for what is under way.
import { PRIVATE } from "./route";

let left = false;
const underWay = new Set<object>();

if (!PRIVATE) {
  const own = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "object" && "url" in input ? input.url : String(input), location.href);
    if (!/^http/.test(url.protocol) || url.origin === location.origin) return own(input, init);
    if (left) return new Promise<never>(() => {}); // neither sent nor failed: a failure would only be tried again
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
  addEventListener("pageshow", () => void (left = false));
}

const LONGEST_MS = 5_000;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** From now on this page asks no other host. Resolves when nothing is under way, or after five seconds. */
export async function askNothingMore(): Promise<void> {
  left = true;
  // An answer counts here when it begins to come in; the moment more is for the rest of it.
  for (const until = Date.now() + LONGEST_MS; underWay.size && Date.now() < until; ) await pause(20);
  await pause(200);
}
