// Beat A9 of the demo script, through the real page. How to run it: ./beat.ts.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LOCAL } from "../../fixtures";
import { picture } from "../../pictures";
import { expect, ROOT, test } from "../../stage";

const BANNED = /unlinkable|anonymous|untraceable|production-ready/i;
import { goldenBeat, notChecked } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A9 if something fails, the limits, and the replay link", async ({ page }) => {
    await page.goto("/#/app");
    await page.getByTestId("limits-link").click();
    const fails = page.getByTestId("if-fails");
    await expect(fails.locator("li")).toHaveCount(4);
    for (const [i, line] of [/Venus refuses/, /Zama's network never answers/, /rate.*fixed when the round closes.*favours the pool as a whole/, /No owner, no upgrade.*no special rights/].entries())
      await expect(fails.locator("li").nth(i)).toContainText(line);
    // Each line has something behind it: a test or a contract of this repository, or a recorded run.
    const hrefs = await fails.getByRole("link").evaluateAll((all) => all.map((a) => a.getAttribute("href")!));
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    for (const href of hrefs) {
      const file = /\/blob\/main\/(.+)$/.exec(href)?.[1];
      expect(file ? existsSync(join(ROOT, file)) : /^#\/replay\/rescue|repo\.sourcify\.dev/.test(href), href).toBe(true);
    }
    const limits = page.getByTestId("limits-panel");
    for (const sentence of [
      /Testnet only/, /Every wallet with a name on this site is ours/, /pool total and each round's net are public/, /Addresses are public/,
      /Making dollars private or public shows that amount/, /With one team in the pool, the total is that team's cash/, /Zama says its BNB mainnet is planned for Q1 2027, so this cannot hold real money yet/,
      /not audited/, /three addresses, not three independent people/, /two house wallets are ours/, /Cashing out everything you were paid shows what you were paid/,
      /If Zama's network stops/, /Everyone needs a little BNB for fees/, /Venus's own risks apply/,
    ]) await expect(limits.locator("li").filter({ hasText: sentence })).not.toHaveCount(0);
    expect(await page.locator("body").innerText()).not.toMatch(BANNED);
    const proof = page.getByTestId("proof-links");
    await expect(proof.getByRole("link").first()).toHaveAttribute("href", /actions\/workflows\/ci\.yml$/);
    await expect(proof).toContainText("README");
    if (!LOCAL) await expect(proof).toContainText("Verified source on Sourcify");
    await picture(page, "A9", "limits", "Opens All limits", [fails, limits.locator(":scope > ul"), proof]);
    if (LOCAL) {
      // Nothing is recorded, so nothing leads there, and the page itself says why it is empty.
      await expect(limits.locator('a[href="#/replay"]')).toHaveCount(0);
      await page.goto("/#/replay");
      await expect(page.getByTestId("replay-empty")).toContainText("nothing to replay");
      notChecked("ticks in a recorded run, the rescue run and the verified source: none exists before the testnet deployment");
    } else {
      await limits.locator('a[href="#/replay"]').click();
      await expect(page.getByTestId("replay-run").first()).toBeVisible();
    }
  });

  test("A9 the proof links include the privacy page", async ({ page }) => {
    await page.goto("/#/limits");
    const link = page.getByTestId("proof-links").getByTestId("privacy-link");
    await expect(link).toContainText("Privacy: who can read what");
    const file = /\/blob\/main\/(.+)$/.exec((await link.getAttribute("href"))!)![1]!;
    expect(file).toBe("docs/PRIVACY.md");
    expect(readFileSync(join(ROOT, file), "utf8")).toContain("## What can be worked out");
  });
});
