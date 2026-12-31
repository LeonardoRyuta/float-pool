// Beat A8 of the demo script, through the real page. How to run it: ./beat.ts.
import { readFileSync } from "node:fs";
import { readPublicFacts } from "@float/core";
import { openHistory } from "../../local";
import { amount, confirm, openBalance, openCashOut, usePart } from "../../pages/cash-out";
import { go } from "../../pages/entry";
import { openOutside } from "../../pages/outside";
import { card, closeCard } from "../../pages/tx";
import { picture } from "../../pictures";
import { chain, expect, pendingSeen, pool, SLOW, test } from "../../stage";
import { record } from "../../timings";
import { goldenBeat, named, noSidewaysScroll, readCard, short } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A8 Ben takes out the offered part, not 80, and Ana keeps her own list", async ({ golden }) => {
    const g = await golden.at("netted");
    const ben = g.address("ben");
    const phone = await g.open("ben", true);
    const publicBefore = (await readPublicFacts(chain, pool(), ben)).publicDollars;
    await openCashOut(phone);
    await openBalance(phone);
    await amount(phone).fill("80");
    const warning = phone.getByTestId("reveal-warning");
    await expect(warning).toHaveText("Cash out all of it and anyone can read what you were paid.", SLOW);
    await picture(phone, "A8", "cash-out-warning", "Ben types 80, everything he was paid", [warning, usePart(phone)]);
    await usePart(phone).click();
    await expect(warning).toHaveCount(0);
    await expect(phone.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
    const part = await amount(phone).inputValue();
    const from = Date.now();
    await confirm(phone).click();
    const done = phone.getByTestId("cashed-out");
    await expect(done.locator('[data-money="public"]')).toHaveText(part, SLOW);
    record("cash-out, both steps", (Date.now() - from) / 1000);
    expect(await pendingSeen(phone)).toMatch(/Step 1 of 2.*Step 2 of 2/s);
    expect((await readPublicFacts(chain, pool(), ben)).publicDollars - publicBefore).toBe(BigInt(Number(part)) * 1_000_000n);
    await expect(phone.getByTestId("left-sealed")).toHaveText(/^(49\.9\d|50\.00) U$/, SLOW);
    await picture(phone, "A8", "cashed-out", "Ben takes out the part the page offers", [done]);
    await noSidewaysScroll(phone);
    await phone.evaluate(() => void (location.hash = "#/app"));
    await openHistory(phone);
    await readCard(phone, phone.getByTestId("activity-row").filter({ hasText: "Cashed out" }).getByRole("button"));
    await expect(card(phone)).toContainText("Ben");
    await expect(card(phone)).toContainText("30.00 U");
    await expect(card(phone)).not.toContainText("80.00"); // the amount; a bare "80" also matches block 180 or 680
    await closeCard(phone);

    // Everyone else: 30 at least, and no 80 beside Ben's address.
    const stranger = await g.stranger();
    await openOutside(stranger);
    const about = stranger.getByTestId("worked-out").locator(".about li").filter({ hasText: short(ben) }); // by address: earlier casts have a Ben too
    await expect(about).toContainText("was paid at least 30.00. How much more:", SLOW);
    await expect(about.getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await expect(stranger.locator("body")).not.toContainText(/(?<![\d.])80\.00/); // not the end of Eli's public 180.00
    await stranger.context().close();

    const ana = await g.open("ana");
    await openHistory(ana);
    const mine = named(ana.getByTestId("my-payments").locator("li"), "Ben");
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText("Sent 80.00");
    await expect(mine.locator("time")).toHaveAttribute("datetime", /^\d{4}-\d\d-\d\dT/);
    await expect(mine.getByRole("button", { name: "Transaction" })).toBeVisible();
    await picture(ana, "A8", "my-payments", "Ana looks at My payments", [ana.getByTestId("my-payments")]);
    const waiting = ana.waitForEvent("download");
    await ana.getByTestId("download-csv").click();
    expect(readFileSync(await (await waiting).path(), "utf8")).toMatch(new RegExp(`"Ben","${ben}","80\\.00","0x[0-9a-f]{64}"`));
  });
});
