// What the nine files of the golden path share: `goldenBeat()` at the top of each, and small readers.
//   once            VITE_FLOAT_CHAIN=local pnpm e2e --grep "A[1-9]"
//   three times     VITE_FLOAT_CHAIN=local pnpm e2e --grep "A[1-9]" --repeat-each 3
// Each beat can also run alone: e2e/stage.ts brings the cast to where the beat starts. What only the testnet can show
// (BscScan, recorded runs, interest) is asserted there and named in a "not checked here" note on the mock chain.
import type { Locator, Page } from "@playwright/test";
import * as tx from "../../pages/tx";
import { sidewaysScroll } from "../../pages/frame";
import { LOCAL } from "../../fixtures";
import { expect, onEitherChain, prepareStage, SLOW, test } from "../../stage";
import { record } from "../../timings";

/** As the page shortens an address. */
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const cents = (text: string) => parseFloat(/(\d+\.\d\d)/.exec(text)![1]!);

/** The rows about one of the cast, by the whole of our label: as text, "Cy" is also inside an address like "…1c2cyou". */
export const named = (rows: Locator, name: string) => rows.filter({ has: rows.page().locator(".who > strong", { hasText: new RegExp(`^${name}$`) }) });
/** Said out loud in the report, so that a green local run is not read as more than it is. */
export function notChecked(what: string) {
  test.info().annotations.push({ type: "not checked on the mock chain", description: what });
  console.log(`      not checked on the mock chain: ${what}`);
}
export const noSidewaysScroll = async (page: Page) => expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
export const readCard = (page: Page, open: Locator) => tx.readCard(page, open, SLOW);

/** Call at the top of a file. */
export function goldenBeat() {
  onEitherChain();
  test.use({ actionTimeout: 60_000 });
  // The first beat that runs finds no cast. Staging it is a dozen transactions and three scripts, and not part of any beat.
  if (LOCAL) test.beforeAll(prepareStage);
  test.afterEach(({}, info) => {
    const beat = /^A\d/.exec(info.title)?.[0];
    if (beat && info.status !== "skipped" && info.expectedStatus !== "failed") record(`beat ${beat}, whole test`, info.duration / 1000, info.status === "passed");
  });
}
