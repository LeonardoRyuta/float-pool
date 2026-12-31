// Beat A3 of the demo script, through the real page. How to run it: ./beat.ts.
import { readRound } from "@float/core";
import { LOCAL } from "../../fixtures";
import { disclose, openRoundDetails, openRoundPage, roundPage } from "../../pages/round";
import { card, closeCard } from "../../pages/tx";
import { picture } from "../../pictures";
import { chain, expect, nettedRound, pool, recordEncryption, recordSettlement, roundPanel, SLOW, test } from "../../stage";
import { record } from "../../timings";

const CHOSEN = "amounts we chose (not readable on chain)";
import { goldenBeat, readCard } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A3 300 in, 80 out, and Venus sees 220", async ({ golden }) => {
    const g = await golden.at("paid");
    const id = g.rounds.netted;
    const [ana, ben] = [await g.open("ana"), await g.open("ben", true)];
    await openRoundDetails(ana, id);
    await expect(roundPanel(ana, id).getByTestId("round-members")).toContainText("2 of 3 members");
    const pressed = Date.now();
    await nettedRound(g, ana, ben);
    record("Ben leaves to everyone in the netted round is paid out", (Date.now() - pressed) / 1000);

    const round = roundPanel(ana, id);
    await expect(round.getByTestId("member-row")).toHaveCount(4);
    await expect(round.getByTestId("member-row").getByTestId("sealed-amount")).toHaveCount(4);
    await expect(round.locator(".stepper li.done")).toHaveCount(4);
    for (const step of ["Closed", "Working out the difference", "Sent to Venus"]) await expect(round.locator(".stepper")).toContainText(step);
    const lines = round.getByTestId("round-lines").locator("li");
    await expect(lines.nth(0)).toHaveText("Join total: sealed. The pool never publishes it.");
    await expect(lines.nth(1)).toHaveText("Exit total: sealed. The pool never publishes it.");
    await expect(lines.nth(2)).toHaveText(LOCAL ? "Net 220.00 U into Venus: opened by the mock that stands in for Zama's key network." : "Net 220.00 U into Venus: decrypted by Zama's key network, checked on chain.");
    const caption = round.getByTestId("moved-vs-seen");
    // Ben opened his amount in this browser too, but Ana's page does not use it. Both are ours, so they are published for the film.
    await expect(caption).toHaveCount(0);
    await disclose(ana, pool().pool, id, { joins: { [g.address("ana")]: 200 }, exits: { [g.address("ben")]: 80 } });
    await expect(caption).toContainText("300 in, 80 out, both sealed", SLOW);
    await expect(caption).toContainText("Only 220 was made public.");
    await expect(caption.getByTestId("disclosed-label")).toContainText(`${CHOSEN}; 1 of 4 read by this browser's own wallet. This page has checked only that they add up to the net the chain shows, to within 0.05 U.`);
    await expect(ana.locator("body")).not.toContainText("moved between");

    // The keeper sent it; the card is there all the same.
    await readCard(ana, round.getByRole("button", { name: /^Sent to Venus/ }));
    await expect(ana.getByTestId("explorer-venus-row")).toHaveCount(1);
    await expect(ana.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
    await picture(ana, "A3", "settlement-card", "Ana opens the settlement's receipt", [card(ana)]);

    await closeCard(ana);
    const { netSupply } = await readRound(chain, pool(), id);
    expect(Math.abs(Number(netSupply! - 220_000_000n))).toBeLessThanOrEqual(50_000);
    await recordSettlement(id);
    await recordEncryption(ana);
    await recordEncryption(ben);
    await picture(ana, "A3", "netted-round", "Ben leaves with 80, Ana joins with 200, the keeper closes and settles", [round.getByTestId("round-lines"), caption]);

    // The same on the page of the round: a sum, with what Venus saw last.
    await openRoundPage(ana, id);
    const sum = roundPage(ana).locator(".ui-sum > li");
    await expect(sum).toHaveText([/300\.00$/, /80\.00$/, /^Venus saw .*220\.00$/], SLOW);
    await expect(roundPage(ana).getByTestId("disclosed-label")).toHaveText("300 and 80 are made of amounts we chose. This wallet's own amount, 200, was read here; we gave the others to this page, and it did not read them from the chain. It has checked only that they add up to the net the chain shows, to within 0.05 U.");
    await expect(roundPage(ana).getByTestId("tx-line")).toContainText("Settled", SLOW);
    await picture(ana, "A3", "round-page", "The page of the round: in, out, and what Venus saw", [roundPage(ana).locator(".ui-sum")]);

    const stranger = await g.stranger();
    await openRoundDetails(stranger, id);
    await expect(roundPanel(stranger, id).getByTestId("round-net")).toContainText("Net 220.00 U into Venus", SLOW);
    await stranger.waitForTimeout(LOCAL ? 3_000 : 15_000);
    await expect(stranger.getByTestId("moved-vs-seen")).toHaveCount(0);
    await openRoundPage(stranger, id);
    await expect(roundPage(stranger).locator(".ui-sum > li")).toHaveText([/sealed$/, /sealed$/, /220\.00$/], SLOW);
    await expect(stranger.locator("[data-money]")).toHaveCount(1);
    await stranger.context().close();
  });
});
