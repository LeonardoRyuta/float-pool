// The round with outside testers: home's line and the replay of evidence/runs/independent-01.json. Until that file is
// recorded, the only one there is, is invented here and reaches the page through sessionStorage, like the replay
// fixtures. No node is asked anything: every request to one is dropped.
import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { EvidenceRun } from "@float/core";
import { expect, isRpc, test } from "../fixtures";

const RECORDED = existsSync(new URL("../../evidence/runs/independent-01.json", import.meta.url));
const SAID = "The members are people we asked. We sent them test BNB. We do not know their amounts.";
const netted: EvidenceRun = JSON.parse(readFileSync(new URL("../fixtures/replay/netted.json", import.meta.url), "utf8"));

/** The netted fixture as a round of three wallets that are not ours: numbers for names, and no amount of theirs. */
function invented(): EvidenceRun {
  const names = new Map(netted.wallets.filter((w) => w.label !== "Keeper").map((w, i) => [w.label, `Member ${i + 1}`]));
  return {
    ...netted,
    name: "independent-01",
    title: "A round of people we asked",
    wallets: netted.wallets.map((w) => (names.has(w.label) ? { label: names.get(w.label)!, address: w.address, ours: false } : w)),
    steps: netted.steps.filter((s) => s.kind !== "cashOutFinalize").map(({ disclosedByUs: _, ...s }, i) => ({ ...s, n: i + 1, actor: names.get(s.actor) ?? s.actor })),
  };
}

async function open(page: Page, path: string, run?: EvidenceRun) {
  await page.route(isRpc, (route) => route.abort());
  if (run) await page.addInitScript((runs) => sessionStorage.setItem("float.replayFixtures", runs), JSON.stringify([run]));
  await page.goto(path);
}

test.describe("outside round: without its run file", () => {
  test.skip(RECORDED, "independent-01.json is recorded now");

  test("home and the replay say nothing about outside users", async ({ page }) => {
    await open(page, "/#/");
    await expect(page.getByTestId("headline")).toBeVisible();
    await expect(page.getByTestId("outside-line")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("people we asked");
    await open(page, "/#/replay");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("outsiders-label")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("people we asked");
  });
});

test.describe("outside round: with an invented run file", () => {
  test.skip(RECORDED, "the recorded file is found before an invented one");

  test("home has one line, with no label of ours and no amount", async ({ page }) => {
    await open(page, "/#/", invented());
    const line = page.getByTestId("outside-line");
    await expect(line).toContainText("Round 2, 26 December 2026: 3 members, people we asked. We sent them test BNB. We do not know their amounts.");
    await expect(line).toContainText("Fixture, not a real run");
    await expect(line).not.toContainText(/\bours\b|\d\.\d\d/);
    // The recorded payments on the cards are ours; the top bar may not call everything on the page ours.
    await expect(page.locator(".topbar")).not.toContainText("All wallets on this screen are ours");
    await line.getByRole("link", { name: "Check the round against the chain" }).click();
    await expect(page.getByTestId("outsiders-label")).toHaveText(SAID);
  });

  test("the replay says who they are, labels none of them ours and shows no sum", async ({ page }) => {
    await open(page, "/#/replay/independent-01", invented());
    await expect(page.getByTestId("outsiders-label")).toHaveText(SAID);
    await expect(page.getByTestId("replay-step")).toHaveCount(invented().steps.length);
    await expect(page.getByTestId("ours-label")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("All wallets in this run are ours");
    await expect(page.getByTestId("replay-step").first().locator(".who")).toHaveText(/^Member 10x1111…1111round 2$|^Member 10x1111…1111$/);
    await expect(page.getByTestId("replay-disclosed-toggle")).toHaveCount(0);
    await expect(page.getByTestId("disclosed-label")).toHaveCount(0);
    await page.getByTestId("replay-audit").locator(":scope > summary").click();
    await expect(page.locator("main")).not.toContainText(/amounts of our own wallets|amounts we chose/);
    // It stands among the runs that are not folded away.
    await expect(page.locator(".runs > .run-list").getByTestId("replay-run").filter({ hasText: "A round of people we asked" })).toBeVisible();
  });

  test("home says nothing when a member of the round is marked ours", async ({ page }) => {
    const run = invented();
    run.wallets[0]!.ours = true;
    await open(page, "/#/", run);
    await expect(page.getByTestId("headline")).toBeVisible();
    await expect(page.getByTestId("outside-line")).toHaveCount(0);
  });
});
