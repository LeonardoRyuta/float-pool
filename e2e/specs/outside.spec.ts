// /outside, what somebody without a wallet sees.
import { abis, disclosedKey, dollarsToShares, exchangeRate, readRound } from "@float/core";
import { type AbiFunction, toFunctionSelector } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { expect, isRpc, test, useTestKey } from "../fixtures";
import { as, d, dev, DOLLAR, giveBalance, joinAs, onLocalChain, openRound, panelOf, PAYER, pc, seatHouse, shot, visitor } from "../local";
import { openOutside } from "../pages/outside";
import { openRoundDetails } from "../pages/round";

test.describe("outside", () => {
  test("app and outside: the outsider's page, who can read what, limits", async ({ page }) => {
    await page.goto("/#/app");
    await page.getByTestId("outside-link").click();
    await expect(page.getByTestId("outsider-panel")).toBeVisible();
    await expect(page.getByTestId("outsider-public")).toContainText("Public");
    await expect(page.getByTestId("outsider-hidden")).toContainText("Every payment amount");
    await expect(page.getByTestId("outsider-panel")).toContainText("What can be worked out");
    await expect(page.getByTestId("decrypt-table").locator("tr")).toHaveCount(5);
    await page.goBack();
    await page.getByTestId("limits-link").click();
    await expect(page.getByTestId("decrypt-table")).toBeVisible();
    for (const sentence of ["Testnet only", "three addresses, not three independent people", "shows what you were paid", "it can be stuck", "including the person being paid", "Venus's own risks apply"])
      await expect(page.getByTestId("limits-panel")).toContainText(sentence);
    await expect(page.getByTestId("decrypt-table")).toContainText("A member alone on a side can publish that side's total");
    await expect(page.getByTestId("decrypt-table")).not.toContainText(/nobody/i);
    // For a payment the other side can let somebody read as well (packages/core/test/chain.test.ts, "what a permission covers").
    await expect(page.getByTestId("decrypt-table")).toContainText("A wallet you give a permission to and, for a payment, one that the other side gave a permission to.");
    await expect(page.getByTestId("proof-links")).toContainText("README");
    await page.goto("/#/app");
    await expect(page.getByTestId("live-rate")).toBeVisible();
    // The steps are for an empty wallet of the visitor's own. Without one, and with a guest wallet, there is no bar.
    await expect(page.locator(".rail")).toHaveCount(0);
    await page.getByTestId("wallet-throwaway").click();
    for (const n of [1, 2, 3]) await expect(page.getByTestId(`rail-step-${n}`)).toBeVisible();
  });
});

test.describe("outside of a round", () => {
  onLocalChain();

  test("the outsider's page never says joined of someone who left, and a settlement moves the pool's total with it", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    await seatHouse();
    await (await as(PAYER)).leave(dollarsToShares(30n * DOLLAR, await exchangeRate(pc, d.vToken))); // 100 in, 30 out
    const { id } = await openRound();
    const memberInfo = toFunctionSelector(abis.pool.find((x) => x.type === "function" && x.name === "memberInfo") as AbiFunction);
    await page.route(isRpc, async (route) => {
      const body = route.request().postData() ?? "";
      if (body.includes(memberInfo.slice(2))) await new Promise((r) => setTimeout(r, 2_000)); // as slow as the testnet can be
      return route.continue();
    });
    await page.addInitScript(() => {
      const said: string[] = [];
      Object.assign(window, { outsiderSaid: said });
      const look = () => document.querySelectorAll(".outside-wallets li").forEach((l) => said.push(l.textContent!));
      document.addEventListener("DOMContentLoaded", () => new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }));
    });
    await page.goto("/#/outside");
    const short = PAYER.address.slice(0, 6);
    await expect(page.locator(".outside-wallets li").filter({ hasText: short })).toContainText(`left round ${id}`);
    const said = (await page.evaluate(() => (window as any).outsiderSaid as string[])).filter((s) => s.includes(short));
    expect(said.some((s) => s.includes(`in round ${id}`)), "seen before it was read").toBe(true);
    expect(said.filter((s) => s.includes("joined"))).toEqual([]);

    // How many of the recent rounds were never settled: earlier tests leave rescued ones. This round must not add to them.
    // The whole paragraph has to be the known one, so that a new wording is not read as "none". Undefined if it is not.
    const unsettled = async () => {
      const said = /^From close to settled, recent rounds: median \d+ s, worst \d+ s \(last \d+, read from chain\)\.(?: (\d+) of them not settled\.)?$/
        .exec((await page.getByTestId("recent-rounds").first().innerText()).trim());
      return said ? Number(said[1] ?? 0) : undefined;
    };
    await page.goto(`/#/round/${id}/details`); // how long rounds take stands behind the round's page
    await expect.poll(unsettled, "the sentence about recent rounds is the known one").toBeDefined();
    const left = (await unsettled())!;
    // The page looks at the last 20 rounds before the open one: with this round in, the oldest of them is out.
    const gone = id > 20 && (await readRound(pc, d, id - 20)).state !== "settled" ? 1 : 0;
    await page.goBack();
    const total = page.getByTestId("outsider-public").locator(".figure");
    const before = await total.innerText();
    await (await as(PAYER)).finishRound();
    await expect(page.locator(".nets li").filter({ hasText: `Round ${id}:` })).toContainText("Venus");
    await expect(total).not.toHaveText(before, { timeout: 1_400 });
    await openRoundDetails(page, id);
    await expect(page.getByTestId("round-id").filter({ hasText: `Round ${id}` })).toHaveCount(1);
    await expect.poll(unsettled).toBe(left - gone);
  });

  test("a round of only joins, or only exits, says that its total is public; on camera only the staged cast is listed", async ({ page }) => {
    const cast = [dev(4), dev(5), dev(6)];
    const names = ["Ana", "Cy", "Dee"];
    const labels = Object.fromEntries(cast.map((a, i) => [a.address, { label: names[i]! }]));
    const amounts = (each: bigint[]) => Object.fromEntries(cast.map((a, i) => [a.address, String(each[i]! * DOLLAR)]));
    await seatHouse(); // an earlier round, with wallets that are not in this cast
    await joinAs(PAYER, 30n);
    await (await as(PAYER)).finishRound();

    const { id } = await openRound();
    for (const [i, dollars] of [120n, 60n, 40n].entries()) await joinAs(cast[i]!, dollars);
    await (await as(PAYER)).finishRound();
    await visitor(page, useTestKey, generatePrivateKey(), {
      labels,
      disclosed: {
        [disclosedKey(d.pool, id)]: { joins: amounts([120n, 60n, 40n]), exits: {} },
        [disclosedKey(d.pool, id + 1)]: { joins: {}, exits: amounts([30n, 20n, 10n]) },
      },
    });
    const caption = (round: number) => panelOf(page, round).getByTestId("moved-vs-seen");
    await openRoundDetails(page, id);
    await expect(caption(id)).toContainText("220 in, 0 out, each person's amount sealed. Only 220, the sum, was made public.");
    await expect(caption(id)).toContainText("In a round with only joins the net is that side's total, so it is public. Behind it are amounts we chose (not readable on chain).");
    await expect(caption(id)).not.toContainText(/Neither total|220 and 0 are/);
    await shot(page, "joins-only", panelOf(page, id));

    const rate = await exchangeRate(pc, d.vToken);
    for (const [i, dollars] of [30n, 20n, 10n].entries()) await (await as(cast[i]!)).leave(dollarsToShares(dollars * DOLLAR, rate));
    await (await as(PAYER)).finishRound();
    await openRoundDetails(page, id + 1);
    await expect(caption(id + 1)).toContainText(/0 in, 60 out, each person's amount sealed\. Only (60|59\.99|60\.01), what Venus paid out for all of them, was made public\./);
    await expect(caption(id + 1)).toContainText("In a round with only exits the net is that side's total, so it is public.");
    await expect(caption(id + 1)).not.toContainText(/Neither total|0 and 60 are/);
    await shot(page, "exits-only", panelOf(page, id + 1));

    // The recording layout. visitor() names the house and the payer too, so the cast is set again without them.
    const about = page.locator('[data-testid="outsider-worked-out"] .about li');
    await openOutside(page);
    await expect(page.getByTestId("nothing-yet")).toContainText(/^\d+ other wallets?/); // also those of earlier rounds, about whom something is known
    await page.addInitScript((c) => sessionStorage.setItem("float.cast", c), JSON.stringify({ labels, disclosed: {} }));
    await page.goto("/?capture=1#/outside");
    await expect(about).toHaveCount(4); // the cast, and the wallet of this page
    // By the start of the line: an address that ends in c, before the badge "you", contains "cy" as well.
    for (const name of names) await expect(about.filter({ hasText: new RegExp(`^\\s*${name}`) })).toContainText("nothing yet.");
    await expect(about.filter({ hasText: "Payer" })).toHaveCount(0);
    await expect(page.getByTestId("nothing-yet")).toHaveCount(0);
    await expect(page.getByTestId("camera-note")).toHaveText("Listed here: only the wallets of this recording.");
    await shot(page, "camera-panel");
  });
});
