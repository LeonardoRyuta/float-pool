// Beat A2 of the demo script, through the real page. How to run it: ./beat.ts.
import { readPublicFacts } from "@float/core";
import { LOCAL } from "../../fixtures";
import { openOnPay, openPay } from "../../pages/pay";
import { openReceived, received } from "../../pages/received";
import { card } from "../../pages/tx";
import { picture } from "../../pictures";
import { chain, expect, pendingSeen, pool, SLOW, test } from "../../stage";
import { record } from "../../timings";
import { goldenBeat, noSidewaysScroll, readCard } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A2 Ana pays Ben 80 and his phone reads it", async ({ golden }) => {
    const g = await golden.at("staged");
    const ana = await g.open("ana");
    await openPay(ana, g.address("ben"));
    expect(Number(await openOnPay(ana, SLOW))).toBeCloseTo(120, 1);
    await expect(ana.getByTestId("pay-to")).toHaveValue("Ben");
    await ana.getByTestId("pay-amount").fill("80");
    const clicked = Date.now();
    await ana.getByTestId("pay").click();
    await expect(ana.getByTestId("sent-amount")).toHaveText("You paid Ben 80.00U", SLOW);
    const sent = Date.now();
    const seen = await pendingSeen(ana);
    expect(seen).toContain("Encrypting on your device");
    expect(seen).toContain("Sending");
    await picture(ana, "A2", "paid", "Ana pays Ben 80", [ana.getByTestId("sent-amount"), ana.locator("main .ui-rows"), ana.getByTestId("tx-line")]);
    await readCard(ana, ana.getByTestId("paid-who"));
    await expect(card(ana)).toContainText("Ana");
    await expect(card(ana)).toContainText("Ben");
    await expect(card(ana).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await picture(ana, "A2", "payment-card", "Ana pays Ben 80 and opens the receipt", [card(ana)]);
    await expect(card(ana)).not.toContainText("80.00"); // the amount; a bare "80" also matches block 180 or 680

    const phone = await g.open("ben", true);
    await openReceived(phone);
    await phone.getByTestId("show-balance").click();
    await expect(received(phone)).toHaveText("Received from Ana. Worth now: 80.00U", SLOW);
    const readable = Date.now();
    await expect(phone.getByTestId("received-earning")).toHaveText(LOCAL ? "In the pool, on Venus." : "In the pool, earning on Venus.", SLOW);
    await noSidewaysScroll(phone);
    await picture(phone, "A2", "ben-phone", "Ben, on his phone, presses Show my balance", [received(phone), phone.getByTestId("received-earning")]);
    // Ben did not send that transaction and never put anything in, and still has its card.
    await readCard(phone, phone.getByRole("link", { name: "What the explorer shows" }));
    await expect(card(phone).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    expect((await readPublicFacts(chain, pool(), g.address("ben"))).madePrivate).toBe(0n);
    // His balance is on the page that pays.
    await openPay(phone);
    await expect(phone.getByTestId("bal-pool")).toHaveText(/^(79\.9\d|80\.00)U$/, SLOW);
    await phone.getByText("Private dollars and interest").click();
    await expect(phone.getByTestId("earning")).toContainText(LOCAL ? "a mock Venus market that pays no interest" : "grows at Venus's rate");
    record("Ana clicks Pay to payment sent", (sent - clicked) / 1000);
    record("payment sent to readable on Ben's phone", (readable - sent) / 1000);
  });
});
