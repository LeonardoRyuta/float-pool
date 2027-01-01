// One member's whole way on chain 97, with a named test wallet of ours (Eli) behind an injected wallet, so that every
// transaction and every signature is asked for as MetaMask would. A keeper with the house has to run beside it:
//   pnpm keeper --loop --house
//   FLOAT_SITE_URL=http://localhost:4173 pnpm e2e member.spec.ts
// The mock chain's version of these steps is actions.spec.ts.
import type { Page } from "@playwright/test";
import { abis, readPublicFacts, readRound } from "@float/core";
import { privateKeyToAccount } from "viem/accounts";
import fixed from "../../evidence/wallets.json" with { type: "json" };
import { installInjectedWallet, LOCAL } from "../fixtures";
import { noFalseClaims, openHistory, tab } from "../local";
import { go } from "../pages/entry";
import { openRoundDetails } from "../pages/round";
import { picture } from "../pictures";
import {
  chain, expect, keyOf, onEitherChain, openBalance, pendingSeen, pendingTimes, pool, recordEncryption, recordSettlement, roundPanel, SLOW, test, watchPending,
} from "../stage";
import { record } from "../timings";

const BEAT = "A member, with the house";
const currentRound = async () => Number(await chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "currentRound" }));
const figure = async (page: Page, id: string) => parseFloat(await page.getByTestId(id).innerText());

/** The keeper closes, settles and pays out; the page only watches. */
async function keeperFinishes(page: Page, id: number, who: `0x${string}`) {
  await expect(roundPanel(page, id).getByTestId("round-state"), "is `pnpm keeper --loop --house` running?").toHaveText("settled", SLOW);
  await expect.poll(async () => ((await chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), who] })) as readonly [number, bigint, bigint])[2], SLOW).toBeGreaterThan(0n);
  await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
  await recordSettlement(id);
}

test.describe("member", () => {
  onEitherChain();
  test.use({ actionTimeout: 120_000 });

  test("Eli joins beside the house, pays, leaves, leaves in public and cashes out", async ({ page }) => {
    test.skip(LOCAL, "actions.spec.ts plays these steps on the mock chain");
    const key = keyOf("eli");
    test.skip(!key, "eli.key is not here");
    const eli = privateKeyToAccount(key!).address;
    const dee = fixed.find((w) => w.name === "dee")!.address;
    const asked = await installInjectedWallet(page, key!);
    await watchPending(page);
    await page.goto("/#/wallet");
    await expect(page.getByTestId("signer-address")).toHaveText(eli);
    await openRoundDetails(page, await currentRound());
    await expect(page.getByTestId("house-note").first(), "is `pnpm keeper --loop --house` running?").toContainText("2 house members (ours)", SLOW);

    // 1. Own balance: a real user decryption.
    const inPool = await openBalance(page);
    const hidden = await figure(page, "bal-private-dollars");
    expect(asked.signatures, "one signature for everything").toBeLessThanOrEqual(1);
    await picture(page, BEAT, "own-balance", "Eli presses Show my balance; his wallet signs, nothing is sent", [page.getByTestId("bal-total"), page.locator(".split")]);

    // 2. Joins 100; the keeper finishes a round in which one house wallet joins and the other leaves.
    let id = await currentRound();
    await tab(page, "add");
    await page.getByTestId("add-to-pool-amount").fill("100.00");
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("added")).toBeVisible(SLOW);
    await picture(page, BEAT, "joined", "Eli adds 100 to the pool", [page.getByTestId("added")]);
    await openRoundDetails(page, id);
    await expect(roundPanel(page, id).getByTestId("own-pending")).toContainText("Your 100.00 in", SLOW);
    await keeperFinishes(page, id, eli);
    const joined = await readRound(chain, pool(), id);
    expect(joined.members).toHaveLength(3);
    await expect(roundPanel(page, id).getByTestId("round-lines")).toContainText("Exit total: sealed.");
    await openBalance(page);
    await expect.poll(() => figure(page, "bal-pool"), SLOW).toBeCloseTo(inPool + 100, 1);
    await expect.poll(() => figure(page, "bal-private-dollars"), SLOW).toBeCloseTo(hidden - 100, 1);
    await picture(page, BEAT, "round-settled", "The keeper closes, settles and pays out; Eli does nothing", [page.getByTestId("bal-total")]);
    expect(asked.signatures, "the row in the round needs no other").toBeLessThanOrEqual(1);

    // 3. Pays Dee 10.
    await tab(page, "pay");
    await page.getByTestId("pay-to").fill(dee);
    await page.getByTestId("pay-amount").fill("10");
    const clicked = Date.now();
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toHaveText("You paid Dee 10.00U", SLOW);
    record("click on Pay to payment sent, injected wallet", (Date.now() - clicked) / 1000);
    await openBalance(page);
    await expect.poll(() => figure(page, "bal-pool"), SLOW).toBeCloseTo(inPool + 90, 1);

    // 4. Leaves with 40, sealed, in the next round with the house.
    id = await currentRound();
    await openRoundDetails(page, id);
    await expect(page.getByTestId("house-note").first()).toContainText("2 house members (ours)", SLOW);
    await tab(page, "leave");
    await page.getByTestId("leave-amount").fill("40");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("leaving")).toBeVisible(SLOW);
    await openRoundDetails(page, id);
    await expect(roundPanel(page, id).getByTestId("own-pending")).toContainText("Your 40.00 out", SLOW);
    await keeperFinishes(page, id, eli);
    await openBalance(page);
    await expect.poll(() => figure(page, "bal-private-dollars"), SLOW).toBeCloseTo(hidden - 60, 1);
    await expect.poll(() => figure(page, "bal-pool"), SLOW).toBeCloseTo(inPool + 50, 1);

    // 5. Leaves with 20 more, alone and in public: no other member, no keeper.
    const publicBefore = (await readPublicFacts(chain, pool(), eli)).publicDollars;
    await tab(page, "leave");
    await page.getByTestId("leave-amount").fill("20");
    await page.getByTestId("leave-public").click();
    await expect(page.getByTestId("leave-public-warning")).toContainText("you took out 20.00 U");
    await picture(page, BEAT, "public-exit-warning", "Eli types 20 and presses Leave now, in public", [page.getByTestId("leave-public-warning")]);
    const leaving = Date.now();
    await page.getByTestId("leave-public-confirm").click();
    await openHistory(page);
    await openBalance(page);
    await expect(page.getByTestId("activity-row").filter({ hasText: "Left in public" })).toBeVisible(SLOW);
    record("public exit, all three steps", (Date.now() - leaving) / 1000);
    await expect.poll(async () => (await readPublicFacts(chain, pool(), eli)).publicDollars - publicBefore, SLOW).toBeGreaterThanOrEqual(19_990_000n);
    await expect.poll(() => figure(page, "bal-pool"), SLOW).toBeCloseTo(inPool + 30, 1);

    // 6. Cashing out what he left with is flagged; a part of it is not.
    await go(page, "#/cash-out");
    await page.getByTestId("cash-out-amount").fill("40");
    await expect(page.getByTestId("reveal-warning")).toContainText("It matches what you last asked to leave the pool with.", SLOW);
    await picture(page, BEAT, "cash-out-warning", "Eli types 40, the amount he left the pool with", [page.getByTestId("cash-out-warning"), page.getByTestId("reveal-warning")]);
    await page.getByTestId("cash-out-amount").fill("15");
    await expect(page.getByTestId("reveal-warning")).toHaveCount(0);
    const cashing = Date.now();
    await page.getByTestId("cash-out-confirm").click();
    await expect(page.getByTestId("cashed-out").locator('[data-money="public"]')).toHaveText("15.00", SLOW);
    record("cash-out, both steps", (Date.now() - cashing) / 1000);
    await picture(page, BEAT, "cashed-out", "Eli cashes out 15 instead", [page.getByTestId("cashed-out")]);
    await openBalance(page);
    await expect.poll(() => figure(page, "bal-private-dollars"), SLOW).toBeCloseTo(hidden - 75, 1);


    await recordEncryption(page);
    for (const s of await pendingTimes(page, "Waiting for Zama's network to open the amount")) record("Zama's network opens a cash-out or public exit, and it is sent", s);
    expect(await pendingSeen(page)).toMatch(/Step 3 of 3/);
    console.log(`      Eli's wallet was asked for ${asked.transactions} transactions and ${asked.signatures} signatures`);
    expect(asked.signatures).toBeLessThanOrEqual(3);
    await noFalseClaims(page);
  });
});
