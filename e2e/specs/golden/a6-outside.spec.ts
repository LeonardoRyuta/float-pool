// Beat A6 of the demo script, through the real page. How to run it: ./beat.ts.
import { formatDollars, readPool, readPublicFacts, readRound } from "@float/core";
import { LOCAL } from "../../fixtures";
import { openOutside } from "../../pages/outside";
import { picture } from "../../pictures";
import { chain, expect, openBalance, pool, SLOW, test } from "../../stage";
import { cents, goldenBeat, named, short } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A6 what an outsider sees matches the chain", async ({ golden }) => {
    const g = await golden.at("netted");
    const { staged, netted } = g.rounds;
    const ana = await g.open("ana");
    expect(await openBalance(ana)).toBeCloseTo(239.99, 1);
    expect(Math.abs((await openBalance(ana)) - 239.99)).toBeLessThanOrEqual(LOCAL ? 0.0101 : 0.05); // on chain 97 it also earns
    await expect(ana.locator(".balance")).toContainText("so a balance can be a cent or so short");

    await openOutside(ana);
    const open = ana.getByTestId("outsider-public");
    const nets = open.locator(".nets li");
    const [first, second] = await Promise.all([staged, netted].map((id) => readRound(chain, pool(), id)));
    await expect(nets.filter({ hasText: `Round ${staged}:` })).toContainText("550.00 U into Venus");
    await expect(nets.filter({ hasText: `Round ${netted}:` })).toContainText("220.00 U into Venus");
    expect([formatDollars(first!.netSupply!), formatDollars(second!.netSupply!)]).toEqual(["550.00", "220.00"]);
    const total = Number((await readPool(chain, pool())).poolValueDollarUnits) / 1e6;
    expect(Math.abs(cents(await open.locator(".figure").innerText()) - total)).toBeLessThanOrEqual(0.05);
    // Still shown after the round was paid out: who did what, and what each of them made private.
    const wallets = open.locator(".outside-wallets li");
    for (const [who, did, made] of [["Ana", "joined", 1000n], ["Cy", "joined", 1000n], ["Dee", "joined", 1000n], ["Ben", "left", 0n]] as const) {
      await expect(named(wallets, who)).toContainText(`${did} round ${netted}; made ${made}.00 U private`, SLOW);
      const facts = await readPublicFacts(chain, pool(), g.address(who.toLowerCase() as "ana"));
      expect(facts.madePrivate).toBe(made * 1_000_000n);
    }

    const hidden = ana.getByTestId("outsider-hidden").locator("li");
    await expect(hidden).toHaveCount(3);
    for (const [i, what] of [/^Each member's amount/, /join total and exit total/, /^Every payment amount/].entries()) await expect(hidden.nth(i)).toContainText(what);
    await expect(hidden.getByTestId("sealed-amount")).toHaveCount(3);

    const worked = ana.getByTestId("outsider-worked-out");
    await expect(worked).toContainText(`Any member of round ${netted} knows what the other 3 put in or took out together`, SLOW);
    await expect(worked).toContainText(`Whoever holds 3 of the 4 seats in round ${netted} knows the last member's amount exactly.`);
    await expect(worked.locator(".about li").filter({ hasText: short(g.address("ben")) })).toContainText("nothing yet");
    await picture(ana, "A6", "outsider", "Ana looks at what an outsider sees", [open.locator(".nets"), ana.getByTestId("outsider-hidden"), worked]);
    const table = ana.getByTestId("decrypt-table").locator("tr");
    expect(await table.count()).toBeGreaterThanOrEqual(4);
    await expect(table.filter({ hasText: "A second reader" })).toContainText("A wallet you give a permission to and, for a payment, one that the other side gave a permission to.");
  });
});
