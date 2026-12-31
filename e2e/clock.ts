// Starting a program (the keeper, a staging script, a second Playwright run) means reading a few thousand files: two seconds
// on a quiet machine, minutes on a busy disk. That is no part of what a test measures.
import { test } from "./fixtures";

/** How long such a piece of work may take before it counts as hanging. */
const LIMIT = 900_000;

/** Runs `work` beside the clock of the test: it has a limit of its own, and the test has as much time left after it as before. */
export async function offTheClock<T>(work: () => Promise<T>): Promise<T> {
  const { timeout } = test.info();
  const from = Date.now();
  test.setTimeout(timeout + LIMIT);
  try {
    return await work();
  } finally {
    test.setTimeout(timeout + Date.now() - from);
  }
}
