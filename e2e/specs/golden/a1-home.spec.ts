// Beat A1 of the demo script, through the real page. How to run it: ./beat.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { txUrl } from "@float/core";
import { HEADLINE, SUBHEAD, TRUST_LINE, WHO_FOR } from "../../../web/src/app/copy";
import { LOCAL } from "../../fixtures";
import { openPayment } from "../../pages/home";
import { card, closeCard } from "../../pages/tx";
import { picture } from "../../pictures";
import { expect, ROOT, SLOW, test } from "../../stage";
import { goldenBeat, notChecked, readCard } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A1 the same amount, paid in public and in Float", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("headline")).toHaveText(HEADLINE);
    await expect(page.getByTestId("who-for")).toHaveText(WHO_FOR);
    for (const id of ["headline", "who-for", "try-it"])
      expect(await page.getByTestId(id).evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), `${id} is above the fold`).toBe(true);

    // One payment, read as an outsider reads it.
    await expect(page.locator("main").getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await expect(page.locator("main h1")).toHaveText(LOCAL ? "Ana pays Ben sealed" : "Ana paid Ben sealed");
    // First "Try it", then the replay. While no round is recorded the replay button says so and is disabled.
    const choices = page.locator(".cta").locator("a, button");
    await expect(choices).toHaveText(LOCAL ? ["Try it", "No real rounds on the mock chain"] : ["Try it", "Watch a real round (no wallet)", "Check this payment yourself"]);
    if (LOCAL) await expect(choices.last()).toBeDisabled();
    await picture(page, "A1", "home", "Opens the site", [page.getByTestId("headline"), page.locator("main h1")]);
    if (!LOCAL) {
      // The sealed payment opens the recorded payment it names, not any other.
      await openPayment(page);
      await picture(page, "A1", "sealed-payment-card", "Presses the payment's hash", [card(page)]);
      await expect(card(page)).toContainText("Ana");
      await expect(card(page)).toContainText("Ben");
      await expect(card(page).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
      await closeCard(page);
    }

    await page.getByTestId("how-link").click();
    await expect(page.getByTestId("subhead")).toHaveText(SUBHEAD);
    await expect(page.getByTestId("trust-line")).toHaveText(TRUST_LINE);
    const plain = page.getByTestId("plain-card");
    await expect(plain.locator(".pay-figure")).toHaveText("80.00 U");
    await expect(plain).toContainText("Anyone can read this.");
    await expect(plain).not.toContainText(/earning/i);
    await page.getByText("For people who are paid, or pay others, in dollars on a public chain").click();
    await expect(page.getByTestId("user-quote").first().getByRole("link")).toHaveAttribute("href", /news\.ycombinator\.com/);

    if (LOCAL) {
      // No recorded run exists for a mock chain, and the page has to say so instead of showing one.
      await expect(plain).toContainText("An example, not a recorded payment.");
      await expect(page.getByTestId("net-line")).toHaveCount(0);
      return notChecked("the recorded payments' cards and the 300 / 80 / 220 line: they come from recorded testnet runs");
    }
    await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year.*\d+\.\d{2} U/, SLOW);
    await expect(plain).toContainText("Plain Co. paid");
    await expect(page.getByTestId("net-line")).toContainText("four test wallets of ours in one round. Three put in 300.00 U, one took out 80.00", SLOW);
    await expect(page.getByTestId("net-line-label")).toContainText("(amounts we chose, not readable on chain)");
    await readCard(page, plain.getByRole("button", { name: "What the explorer shows" }));
    await expect(card(page)).toContainText("Plain Co.");
    await expect(card(page)).toContainText("Plain Ben");
    await expect(card(page)).toContainText("80.00 U");
    await picture(page, "A1", "public-payment-card", "Presses What the explorer shows on the public payment", [card(page)]);
    await expect(page.getByTestId("explorer-open-bscscan")).toHaveAttribute("href", /testnet\.bscscan\.com\/tx\/0x[0-9a-f]{64}$/);
    await closeCard(page);
    await readCard(page, page.getByTestId("net-line").getByRole("button"));
    await expect(page.getByTestId("explorer-venus-row")).toContainText("220.00 U supplied");
    await picture(page, "A1", "netted-card", "Presses the 220.00 in the proof line", [card(page)]);
    await closeCard(page);
    const settled = JSON.parse(readFileSync(join(ROOT, "evidence/runs/netted-07.json"), "utf8")).rounds[0].settleTx;
    await expect(page.getByTestId("net-line-tx")).toHaveAttribute("href", txUrl(settled));
    await expect(page.locator("main")).not.toContainText(/example|illustration|mock/i);
  });
});
