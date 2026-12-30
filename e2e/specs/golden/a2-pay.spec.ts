// Beat A2 of the demo script, through the real page. How to run it: ./beat.ts.
import { readPublicFacts } from "@float/core";
import { LOCAL } from "../../fixtures";
import { card } from "../../pages/tx";
import { picture } from "../../pictures";
import { chain, expect, openBalance, payBen, pendingSeen, pool, SLOW, test } from "../../stage";
import { record } from "../../timings";
import { goldenBeat, noSidewaysScroll, readCard } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A2 Ana pays Ben 80 and his phone reads it", async ({ golden }) => {
    const g = await golden.at("staged");
    const ana = await g.open("ana");
    expect(await openBalance(ana)).toBeCloseTo(120, 1);
    const { clicked, sent } = await payBen(g, ana);
    const seen = await pendingSeen(ana);
    expect(seen).toContain("Encrypting on your device");
    expect(seen).toContain("Sending");
    await readCard(ana, ana.locator("p.done", { has: ana.getByTestId("sent-amount") }).getByRole("button"));
    await expect(card(ana)).toContainText("Ana");
    await expect(card(ana)).toContainText("Ben");
    await expect(card(ana).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await picture(ana, "A2", "payment-card", "Ana pays Ben 80 and opens the receipt", [card(ana)]);
    await expect(card(ana)).not.toContainText("80.00"); // the amount; a bare "80" also matches block 180 or 680

    const phone = await g.open("ben", true);
    await phone.getByTestId("show-balance").click();
    await expect(phone.getByTestId("received-amount")).toHaveText("Received from Ana: 80.00 U", SLOW);
    const readable = Date.now();
    expect(await openBalance(phone)).toBeCloseTo(80, 1);
    await expect(phone.getByTestId("earning")).toContainText(LOCAL ? "a mock Venus market that pays no interest" : "grows at Venus's rate");
    await noSidewaysScroll(phone);
    await picture(phone, "A2", "ben-phone", "Ben, on his phone, presses Show my balance", [phone.getByTestId("bal-total"), phone.getByTestId("received-amount"), phone.getByTestId("earning")]);
    // Ben did not send that transaction and never put anything in, and still has its card.
    await readCard(phone, phone.locator(".received").getByRole("button"));
    await expect(card(phone).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    expect((await readPublicFacts(chain, pool(), g.address("ben"))).madePrivate).toBe(0n);
    record("Ana clicks Pay to payment sent", (sent - clicked) / 1000);
    record("payment sent to readable on Ben's phone", (readable - sent) / 1000);
  });
});
