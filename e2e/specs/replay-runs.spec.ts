// The recorded runs read as a story, and their list tells them apart.
import { readdirSync, readFileSync } from "node:fs";
import type { EvidenceRun } from "@float/core";
import { expect, isRpc, LOCAL, test } from "../fixtures";
import { shot } from "../local";

const RUNS = new URL("../../evidence/runs/", import.meta.url);
const runs = readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, RUNS), "utf8")) as EvidenceRun);
const CODE = /intendedDisclosure|secondsFromFirstClick|everythingYouWerePaid|equalsIncomingPayment|\w(Dollar|Share)Units|\d share units|0x[0-9a-fA-F]{64}/;

test.describe("replay of recorded runs", () => {
  test.skip(LOCAL, "run files are chain 97");

  test("Watch a real round lands on the netted round as a story, the result first", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("watch-replay").click();
    await expect(page.getByTestId("story-1")).toContainText("Ana paid Ben");
    await expect(page.getByTestId("story-1")).toContainText("80.00 U, an amount we chose (not readable on chain)");
    await expect(page.getByTestId("story-result")).toHaveText("300.00 in, 80.00 out, all sealed. Venus saw 220.00.");
    await expect(page.getByTestId("story-2")).toContainText("They add up to the net that the chain shows.");
    await expect(page.getByTestId("story-3")).toContainText("30.00 U, in public");
    expect(await page.getByTestId("story-result").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), "in the first screen").toBe(true);
    await expect(page.getByTestId("replay-step").first()).toBeHidden();
    await expect(page.getByTestId("replay-tally")).toContainText("0 contradict");
    await expect(page.getByTestId("replay-run").filter({ visible: true })).toHaveCount(runs.filter((r) => /^(netted|held|rescue|independent)-/.test(r.name)).length);
    await page.getByTestId("story-2").getByRole("button", { name: "What the explorer shows" }).click();
    await expect(page.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
  });

  for (const run of runs)
    test(`${run.name}: the result first, and no code names`, async ({ page }) => {
      await page.goto(`/#/replay/${run.name}`);
      await expect(page.getByTestId("run-result")).toBeVisible();
      await expect(page.getByTestId("run-story")).toBeVisible();
      expect((await page.getByTestId("run-result").boundingBox())!.y).toBeLessThan(400);
      await expect(page.getByTestId("replay-step")).toHaveCount(run.steps.length);
      expect(await page.locator("main").evaluate((e) => e.textContent)).not.toMatch(CODE);
      await expect(page.getByTestId("replay-audit")).not.toHaveAttribute("open");
    });

  test("redeem-01: what Venus saw is the figure in the receipt, and an all-public run has no amounts to disclose", async ({ page }) => {
    await page.goto("/#/replay/redeem-01");
    await page.getByTestId("replay-disclosed-toggle").check();
    await expect(page.getByTestId("moved-vs-seen")).toContainText("Venus saw 629.99 U. The sum matches the public net.");
    // The script's own recorded line has the old figure. It stays, with the right one beside it.
    await expect(page.getByTestId("replay-audit").getByText("629.97")).toContainText("Venus paid 629.99 U: see the receipt.");
    await page.goto("/#/replay/plain-01");
    await expect(page.getByTestId("replay-step").first()).toBeVisible();
    await expect(page.getByTestId("replay-disclosed-toggle")).toHaveCount(0);
  });

  test("no node answers: the replay does not say that it read the chain", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    await page.goto("/#/replay");
    await expect(page.getByTestId("replay-story")).toContainText("The 220.00 is our record of 2026-12-27: the chain is not answering now.", { timeout: 30_000 });
    await expect(page.getByTestId("replay-tally")).toContainText("0 agree with the chain", { timeout: 60_000 });
    expect(await page.locator("main").innerText()).not.toMatch(/read from the chain now|checked against the chain|agrees? with the net that the chain shows|just now/);
  });

  test("the list of runs tells them apart in plain words", async ({ page }) => {
    await page.goto("/#/replay");
    const rows = page.getByTestId("replay-run").filter({ visible: true });
    const texts = await rows.allInnerTexts();
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.join()).not.toMatch(/cast \d/);
    await expect(rows.filter({ hasText: "round 43" })).toContainText("27 Dec, 03:30 UTC · round 43 · 4 members · joins and a leave netted");
    // The one run in which the silence of Zama's network was staged says so in its title, and where it is linked.
    await expect(rows.filter({ hasText: "We held back the decryption on purpose: everyone gets their money back after an hour" })).toHaveCount(1);
    await shot(page, "run-list");
    await page.goto("/#/limits");
    await expect(page.getByTestId("if-fails")).toContainText("Our staged run on this pool");
  });
});
