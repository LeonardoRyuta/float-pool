// Beat A5 of the demo script, through the real page. How to run it: ./beat.ts.
import { abis, readRound } from "@float/core";
import { LEAVING_NEEDS } from "../../../web/src/app/copy";
import { LOCAL } from "../../fixtures";
import { noFalseClaims, tab } from "../../local";
import { go } from "../../pages/entry";
import { openRoundPage } from "../../pages/round";
import { openWallet } from "../../pages/wallet";
import { picture } from "../../pictures";
import { chain, expect, openBalance, pool, SLOW, test } from "../../stage";
import { goldenBeat, notChecked } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A5 Dee leaves alone: the round is held", async ({ golden }) => {
    const g = await golden.at("netted");
    const dee = await g.open("dee");
    const before = await openBalance(dee);
    const current = () => chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "currentRound" });
    const open = await current();
    const nonce = () => chain.getTransactionCount({ address: g.address("dee") });
    const sent = await nonce();
    await tab(dee, "leave");
    await dee.getByTestId("leave-everything").click();
    await dee.getByTestId("leave-all").click();
    await expect(dee.getByTestId("leaving")).toBeVisible(SLOW);
    await openRoundPage(dee, Number(open));
    await dee.getByTestId("close-round").click();
    const held = dee.getByTestId("round-held");
    await expect(held).toContainText("Round held. 1 of 3 members.", SLOW);
    await expect(held).toContainText("Closing now would publish Dee's amount.");
    await expect(held).toContainText(`You never need other members to get your money. With others your amount stays sealed; alone it is public. ${LEAVING_NEEDS}`);
    await expect(held.getByTestId("take-back")).toHaveText("Take it back");
    await expect(held.getByTestId("leave-public")).toHaveText("Leave now, in public");
    await picture(dee, "A5", "round-held", "Dee leaves alone and presses Close the round", [held]);
    expect(await current(), "no close transaction").toBe(open);
    expect(await nonce(), "only the leave was sent").toBe(sent + 1);
    await held.getByTestId("take-back").click();
    await expect(held).toHaveCount(0, SLOW);
    await expect.poll(async () => (await readRound(chain, pool(), Number(open))).members.length, SLOW).toBe(0);
    await dee.goto("/#/app");
    await openWallet(dee);
    await expect(dee.getByTestId("bal-pool")).toHaveText(`${before.toFixed(2)} U`, SLOW);
    await go(dee, "#/limits"); // the link to it stands on the way in (A9)
    await expect(dee.getByTestId("limits-panel")).toContainText("whoever controls two seats in a round of three can work out the third amount, and on this site two house wallets are ours");
    await noFalseClaims(dee);
    await dee.goBack();
    if (LOCAL) return notChecked("the inset with Eli's recorded public exit");
    await dee.goto("/#/replay/publicexit-01");
    await expect(dee.locator("main")).toContainText("140.00", SLOW);
  });
});
