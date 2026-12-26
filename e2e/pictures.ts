// Numbered pictures with an index.md, for readers who will not run the app. Off unless FLOAT_WALKTHROUGH_DIR (the local
// walkthrough) or FLOAT_PICTURES_DIR (a chain 97 test run, photographed as it goes) names a folder.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, LOCAL } from "./fixtures";

const DIR = process.env.FLOAT_WALKTHROUGH_DIR || process.env.FLOAT_PICTURES_DIR;

const WHERE = LOCAL
  ? "by `pnpm walkthrough` on the LOCAL MOCK CHAIN: nothing in these pictures is encrypted for real, no market pays interest, and none of it is evidence about BSC testnet. All wallets are ours and all amounts are seeded. The page, the contracts and every click are the real ones."
  : "on BSC TESTNET (chain 97) by the browser tests, during runs that sent real transactions: the encryption, the decryptions by Zama's network and the Venus market are the real ones. Test dollars, no real money. All wallets are ours and we chose the amounts.";

const HEAD = "Each line: picture | beat of the demo script | what the user did | the words on screen that matter, read from the page (/ is a line break). Pictures show the whole page, except explorer cards, which show the window. On a phone the dark 'What an outsider sees' button stays at the bottom of the window; in a picture of the whole page it lies across the middle.";

/** `says`: the parts of the page whose words matter in this shot. The sentences are read off the page, never typed here. */
export async function picture(page: Page, beat: string, name: string, did: string, says: Locator[]): Promise<void> {
  if (!DIR) return;
  const words: string[] = [];
  for (const part of says) {
    await expect(part.first()).toBeVisible({ timeout: LOCAL ? 90_000 : 300_000 });
    words.push((await part.first().innerText()).replace(/\s*\n\s*/g, " / ").replace(/\s+/g, " ").trim());
  }
  await expect(page.getByTestId("local-mock-badge")).toHaveCount(LOCAL ? 1 : 0);
  const cardOpen = await page.getByTestId("explorer-card").isVisible();
  if (!cardOpen) await page.evaluate(() => scrollTo(0, 0));
  mkdirSync(DIR, { recursive: true });
  const index = join(DIR, "index.md");
  // The tests of one pack can run in several processes, so the count is read back from the file.
  const lines = existsSync(index) ? readFileSync(index, "utf8").split("\n").filter((l) => /^\d+\. \[/.test(l)) : [];
  const n = lines.length + 1;
  const file = `${String(n).padStart(2, "0")}-${beat.replace(/\W+/g, "-")}-${name}.png`;
  // A card is a dialog over the window, so it is photographed as the window shows it.
  await page.screenshot({ path: join(DIR, file), fullPage: !cardOpen, animations: "disabled" });
  lines.push(`${n}. [${file}](${file}) | **${beat}** | ${did} | ${words.map((w) => `"${w}"`).join(" · ")}`);
  writeFileSync(index, ["# Float walkthrough", "", `Taken ${new Date().toISOString().slice(0, 10)} ${WHERE}`, "", HEAD, "", ...lines, ""].join("\n"));
}
