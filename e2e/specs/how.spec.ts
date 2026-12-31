// "How this works": every item that may be one click away is reached from it by clicking, its length, its layout, and that
// in private mode Home and this page ask nothing directly.
import { readFileSync } from "node:fs";
import { expect, LOCAL, test } from "../fixtures";
import { shot } from "../local";
import { layoutFaults } from "../pages/home";
import { part, screens, settled } from "../pages/how";

const README = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
const all = JSON.parse(readFileSync(new URL(`../../packages/core/deployments/${LOCAL ? 31337 : 97}.json`, import.meta.url), "utf8")).deployments as Record<string, string>[];
const BLOCKS = ".how h2, .how h3, .how p, .how li, .how .way-card, .how figure, .how details, .page-title, .frame-foot";

test.describe("how this works", () => {
  test("six parts, the subhead first, and what may be one click away is", async ({ page, context }) => {
    await page.goto("/#/how");
    await settled(page);
    await expect(page.locator(".how > *").first()).toHaveAttribute("data-testid", "subhead");
    await expect(page.locator(".how > section h2")).toHaveText(
      ["What stays public", "Why a round?", "Who can read what", "What can go wrong", "Private network", "Check it yourself"]);
    await expect(part(page, "public")).toContainText("Two seats of three can work out the third.");
    await expect(part(page, "network")).toContainText("No round has been closed or settled through the mixnet yet.");
    await expect(part(page, "network")).toContainText("they can carry the address of a wallet in use");
    await expect(part(page, "read")).toContainText("In a round's result only the net is read from the chain.");
    await expect(part(page, "read")).toContainText("is today's worth of the pool shares that arrived, not the amount that was sent");
    await expect(part(page, "read")).toContainText("it asks Zama's access list, on the chain");

    // Contract addresses: on the page itself, each one whole.
    const main = all.find((d) => d.purpose === "main")!;
    const listed = page.getByTestId("how-contracts");
    for (const key of ["pool", "dollars", "shares", "vToken", "underlying"]) await expect(listed).toContainText(main[key]!);
    await expect(listed.getByRole("link")).toHaveCount(LOCAL ? 0 : 5);

    // Who can read what: one press.
    await expect(page.getByTestId("decrypt-table")).toBeHidden();
    await part(page, "read").locator("summary").click();
    await expect(page.getByTestId("decrypt-table")).toBeVisible();

    await expect(page.getByTestId("user-quote").first()).toBeHidden();
    await page.getByText("For people who are paid, or pay others, in dollars on a public chain").click();
    await expect(page.getByTestId("user-quote").first()).toContainText("they'd know my salary");

    // The comparison with other projects is in the README, under the heading the link names.
    await context.route(/github\.com/, (route) => route.fulfill({ contentType: "text/html", body: "stand-in" }));
    const [readme] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: "What other projects do, and what Float does" }).click()]);
    expect(readme.url()).toBe("https://github.com/LeonardoRyuta/float-pool#what-other-projects-do-and-what-float-does");
    expect(README).toContain("\n## What other projects do, and what Float does\n");
    await readme.close();

    const back = async () => {
      await page.goto("/#/how");
      await settled(page);
    };
    await part(page, "wrong").getByRole("link", { name: "All limits, and what happens when something fails" }).click();
    await expect(page.getByTestId("limits-panel").locator(":scope > ul > li")).toHaveCount(LOCAL ? 17 : 18);
    await back();
    await page.getByRole("link", { name: "What this hides, what it does not, and where this page's requests went" }).click();
    await expect(page).toHaveURL(/#\/network\/details$/);
    await expect(page.getByTestId("network-measured")).toBeVisible();
    await back();
    const round = page.getByTestId("how-round");
    const id = /\d+/.exec(await round.innerText())![0];
    await round.click();
    await expect(page).toHaveURL(new RegExp(`#/round/${id}/details$`));
    await expect(page.locator("main")).toContainText(new RegExp(`Round ${id}(?!\\d)`));
    await back();
    await page.getByRole("link", { name: "What an outsider sees" }).click();
    await expect(page.getByTestId("outsider-hidden")).toBeVisible();
    await back();
    // Replays: offered where a run is recorded, which the mock build has none of.
    if (LOCAL) return void (await expect(page.getByTestId("replay-button")).toHaveCount(0));
    await part(page, "check").getByRole("link", { name: "Watch a real round (no wallet)" }).click();
    await expect(page.getByTestId("replay-run").first()).toBeVisible();
  });

  for (const [width, height] of [[1920, 1080], [1440, 900], [390, 844]] as const)
    test(`at ${width} x ${height}: short enough, nothing on anything else, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/#/how");
      await settled(page);
      if (!LOCAL) await expect(page.getByTestId("net-line-label")).toBeVisible();
      const long = await screens(page);
      console.log(`      how, ${width} x ${height}: ${long.toFixed(2)} screens`);
      if (width === 1440) expect(long).toBeLessThanOrEqual(2.2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await layoutFaults(page, BLOCKS)).toEqual([]);
      await shot(page, `how-${width}`);
    });

  test("private mode: Home and this page ask only this site and Nym; what goes to a node or to Zama goes inside the mixnet", async ({ page, context, baseURL }) => {
    test.skip(LOCAL, "the mock chain cannot be reached through the mixnet");
    test.setTimeout(600_000);
    const hosts = new Set<string>();
    const ports = new Set<string>();
    context.on("request", (r) => {
      const url = new URL(r.url());
      if (/^https?:$/.test(url.protocol)) hosts.add(url.host);
    });
    page.on("websocket", (s) => ports.add(new URL(s.url()).port));
    const strip = page.getByTestId("network-strip");
    await page.goto("/?route=nym#/");
    await expect(strip).toHaveAttribute("data-phase", "ready", { timeout: 300_000 });
    await expect(page.getByTestId("recorded-payment").getByTestId("tx-line")).toContainText("block ", { timeout: 180_000 });
    await page.getByTestId("how-link").click();
    await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year.*\d+\.\d{2} U/, { timeout: 300_000 });
    await expect(page.getByTestId("net-line-label")).toBeVisible({ timeout: 300_000 });
    expect([...hosts].sort()).toEqual([new URL(baseURL!).host, "validator.nymtech.net"].sort());
    expect([...ports]).toEqual(["9001"]);
  });
});
