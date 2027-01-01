// Starting a program (the keeper, a staging script, a second Playwright run) means reading a few thousand files: two seconds
// on a quiet machine, minutes on a busy disk. That is no part of what a test measures.
import { test } from "./fixtures";

/** How long such a piece of work may take before it counts as hanging. */
const LIMIT = 900_000;

/** The pieces that run beside the clock now, by test: the clock starts again when the last of them is over. */
const beside = new WeakMap<object, { running: number; from: number; timeout: number }>();

/**
 * Runs `work` beside the clock of the test: it has a limit of its own, and the test has as much time left after it as before.
 * `what` is the work in words: one that hangs fails by that name, and not as "test timeout" somewhere else.
 */
export async function offTheClock<T>(what: string, work: () => Promise<T>, limit = LIMIT): Promise<T> {
  const info = test.info();
  const clock = beside.get(info) ?? { running: 0, from: Date.now(), timeout: info.timeout };
  if (!clock.running++) beside.set(info, Object.assign(clock, { from: Date.now(), timeout: info.timeout }));
  // Longer than the limit, so that it is the limit that speaks.
  test.setTimeout(clock.timeout + Date.now() - clock.from + limit + 60_000);
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      work(),
      new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(`${what}: still running after ${limit / 1_000} s`)), limit))),
    ]);
  } finally {
    clearTimeout(timer);
    if (!--clock.running) test.setTimeout(clock.timeout + Date.now() - clock.from);
  }
}
