// Beat A7 of the demo script, through the real page. How to run it: ./beat.ts.
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL } from "../../fixtures";
import { as } from "../../local";
import { openPosition } from "../../pages/wallet";
import { picture } from "../../pictures";
import { expect, keyOf, openBalance, script, SLOW, test } from "../../stage";
import { cents, goldenBeat, notChecked, readCard } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A7 the aged position", async ({ golden }) => {
    const g = await golden.at("netted");
    const fay = await g.open("fay");
    const now = await openBalance(fay);
    await openPosition(fay);
    const own = fay.getByTestId("position-value").or(fay.locator(".balance").getByTestId("position-card"));
    await expect(own).toContainText("Put in: 500.00 U", SLOW);
    const text = await own.innerText();
    expect(cents(/Now: (\d+\.\d\d) U/.exec(text)![0])).toBeCloseTo(now, 1);
    expect(text).toMatch(/= \d+\.\d{6} shares x Venus's rate \d+\.\d{8}/);
    // A cent earned is shown as such; before that the page says what is being waited for, and no figure.
    const interest = /Interest earned: \+(\d+\.\d\d) U in \d+ days?/.exec(text);
    if (interest) expect(Math.abs(cents(interest[0]) - (now - 500))).toBeLessThanOrEqual(0.0101);
    else {
      expect(now - 500).toBeLessThanOrEqual(0.0101);
      const part = /Interest so far: (0\.\d{4}) U, less than one cent\./.exec(text);
      if (part) expect(Math.abs(Number(part[1]) - (now - 500))).toBeLessThanOrEqual(0.0051); // "Now" is rounded to cents
      else expect(text).toContain("No interest to show yet.");
      expect(text).toContain(LOCAL ? "This mock market pays none by itself." : "At today's Venus rate");
    }
    await picture(fay, "A7", "position", "Fay presses Show my balance", [own]);
    if (LOCAL) {
      const held = await (await as(privateKeyToAccount(keyOf("fay")!))).balances();
      expect(Math.abs(now - Number(held.poolBalanceDollarUnits) / 1e6)).toBeLessThanOrEqual(0.01);
      return notChecked("interest and its live rate, the dated link to Fay's join, and the card's label: the mock market pays nothing and her join is not a recorded run");
    }
    await expect(own).toContainText("our own deposits lower it");
    const recorded = fay.getByTestId("position-card");
    await expect(recorded).toContainText("our wallet");
    // The label of the demo script, and only once there is interest to read. A position some hours old has none yet.
    if (now - 500 >= 0.011) await expect(own).toContainText(/proof that interest accrues/i);
    else if (now - 500 <= 0.009) await expect(own).not.toContainText(/proof that interest accrues/i);
    const said = await script(["scripts/position.ts", "fay"]);
    expect(Math.abs(cents(/now:\s+(\d+\.\d\d) U/.exec(said)![0]) - now)).toBeLessThanOrEqual(0.01);
    await readCard(fay, recorded.getByRole("button", { name: "See the join" }));
    expect(said).toContain((await fay.getByTestId("explorer-open-bscscan").getAttribute("href"))!);
  });
});
