// Part B of the demo script: someone who has nothing to do with the team, on the site alone.
//   VITE_FLOAT_CHAIN=local pnpm e2e --grep "judge|lone visitor"
// On the mock chain a house keeper runs beside each test, as the hosted one does for the live site; nobody else acts. On
// chain 97 nothing is started here: the hosted keeper and the published guest wallets have to be there.
import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { abis, readRound, type Address } from "@float/core";
import { createWalletClient, formatEther, http, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { LOCAL, RPC } from "../fixtures";
import { gas, noFalseClaims, openHistory, tab } from "../local";
import { chain, expect, keyFile, keyOf, onEitherChain, openBalance, pendingSeen, pool, recordEncryption, recordSettlement, roundPanel, script, SLOW, test, watchPending, withKeeper } from "../stage";
import { go, inUse } from "../pages/entry";
import { lookOutside } from "../pages/outside";
import { openRoundDetails, openRoundPage, roundPage } from "../pages/round";
import { openPosition, openWallet } from "../pages/wallet";
import { card, closeCard } from "../pages/tx";
import { picture } from "../pictures";
import { record } from "../timings";

const currentRound = async () => Number(await chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "currentRound" }));
const members = async (id: number) => (await readRound(chain, pool(), id)).members;
/** Somebody to pay: an address nobody keeps the key of. */
const ANYONE = privateKeyToAccount(generatePrivateKey()).address;

/** Two house wallets wait in the open round, put there by the keeper. */
async function houseSeated(page: Page) {
  await openRoundDetails(page, await currentRound());
  await expect(page.getByTestId("house-note").first(), "no house in the open round: is the house keeper running?").toContainText("2 house members (ours)", SLOW);
}

/** The card behind the newest line of the activity list. */
async function newestCard(page: Page, title: RegExp) {
  await openHistory(page);
  await page.getByTestId("activity-row").filter({ hasText: title }).first().getByRole("button").click();
  await expect(card(page).locator(".rows .row").first()).toBeVisible(SLOW);
  if (!LOCAL) await expect(page.getByTestId("explorer-open-bscscan")).toBeVisible();
  const text = await card(page).innerText();
  await closeCard(page);
  return text;
}

async function add(page: Page, amount: string): Promise<number> {
  const id = await currentRound();
  await tab(page, "add");
  await page.getByTestId("add-to-pool-amount").fill(amount);
  await page.getByTestId("add-to-pool").click();
  await expect(page.getByTestId("added")).toContainText(`Your ${amount} `, SLOW);
  await openRoundDetails(page, id);
  await expect(roundPanel(page, id).getByTestId("own-pending")).toContainText(`Your ${amount} in`, SLOW);
  return id;
}

/** Presses the button if the keeper has not been faster, and waits until this wallet is paid. */
async function finish(page: Page, id: number, who: Address) {
  await openRoundPage(page, id);
  const button = page.getByTestId("close-round").or(page.getByTestId("finish-round"));
  await button.click({ timeout: 20_000 }).catch(() => {});
  await expect(roundPage(page)).toContainText(`Round ${id} is settled`, SLOW);
  await expect.poll(async () => ((await chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), who] })) as readonly [number, bigint, bigint])[2], SLOW).toBeGreaterThan(0n);
  await expect(page.getByTestId("pending-state")).toHaveCount(0, SLOW);
}

async function payAnyone(page: Page) {
  await tab(page, "pay");
  await page.getByTestId("pay-to").fill(ANYONE);
  await page.getByTestId("pay-amount").fill("10");
  await page.getByTestId("pay").click();
  await expect(page.getByTestId("sent-amount")).toContainText(/^You paid .+ 10\.00U$/, SLOW);
  expect(await newestCard(page, /Paid \d/)).toContain("sealed");
  await expect(page.getByTestId("my-payments").locator("li").first()).toContainText("Sent 10.00");
}

async function leaveWithEverything(page: Page): Promise<number> {
  await houseSeated(page);
  const id = await currentRound();
  await tab(page, "leave");
  await page.getByTestId("leave-everything").click();
  await page.getByTestId("leave-all").click();
  await expect(page.getByTestId("leaving")).toBeVisible(SLOW);
  await openRoundDetails(page, id);
  await expect(roundPanel(page, id).getByTestId("own-pending")).toContainText(/Your \d+\.\d\d out/, SLOW);
  return id;
}

test.describe("visitor", () => {
  onEitherChain();
  // A button that stays disabled fails within a minute instead of using up the whole test.
  test.use({ actionTimeout: 60_000 });

  test("judge path: a new wallet gets dollars, joins, reads its balance, pays and leaves", async ({ page }) => {
    const deployer = LOCAL ? null : keyOf("deployer");
    test.skip(!LOCAL && !deployer, "on chain 97 the new wallet needs 0.0015 test BNB from the deployer, whose key is not here");
    try {
      await withKeeper(["--house"], async () => {
        await watchPending(page);
        await page.goto("/#/app");
        await page.getByTestId("wallet-throwaway").click();
        const me = (await page.getByTestId("signer-address").innerText()) as Address;
        await expect(page.getByTestId("no-gas-note")).toBeVisible(SLOW);
        await expect(page.locator(".rail li")).toHaveText([/Get test dollars$/, /Join a round$/, /Finish the round$/]);
        if (LOCAL) await gas(me);
        else {
          const account = privateKeyToAccount(deployer!);
          const hash = await createWalletClient({ account, chain: bscTestnet, transport: http(RPC) }).sendTransaction({ to: me, value: parseEther("0.0015") });
          await chain.waitForTransactionReceipt({ hash });
        }
        await expect(page.getByTestId("no-gas-note")).toHaveCount(0, SLOW);
        await page.getByTestId("get-test-dollars").click();
        await expect(page.getByTestId("bal-public-dollars")).toHaveText("1000.00", SLOW);
        await houseSeated(page);
        const first = await add(page, "120.00");
        await finish(page, first, me);
        await recordSettlement(first);
        expect(await openBalance(page)).toBeCloseTo(120, 1);
        await expect(page.getByTestId("bal-private-dollars")).toHaveText("880.00", SLOW);
        const sent = await chain.getTransactionCount({ address: me });
        console.log(`      transactions this wallet sent from "Get test dollars" to its own balance: ${sent}`);
        await payAnyone(page);
        const second = await leaveWithEverything(page);
        await finish(page, second, me);
        await openBalance(page);
        await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U", SLOW);
        await expect(page.getByTestId("bal-private-dollars")).toHaveText(/^(989\.9\d|990\.00)$/, SLOW);
        for (const step of ["Making 1,000 dollars private", "Encrypting on your device", "Sending"]) expect(await pendingSeen(page)).toContain(step);
        await openHistory(page);
        expect((await page.getByTestId("activity-row").count())).toBeGreaterThanOrEqual(4);
        await noFalseClaims(page);
        await recordEncryption(page);
      });
    } finally {
      if (!LOCAL) await giveGasBack(page, privateKeyToAccount(deployer!).address);
    }
  });

  test("lone visitor: a guest wallet, nobody else acting, from the home page to money out", async ({ page }) => {
    let toBalance: number | null = null;
    try {
      if (LOCAL) {
        // The file the site would publish and the keeper tops up: made by the same script, not published here.
        await script(["tools/local-keys.mjs"]);
        await script(["scripts/guests.ts"]);
      }
      await withKeeper(["--house", "--guests"], async () => {
        toBalance = await loneVisitor(page);
      });
    } catch (error) {
      if (test.info().expectedStatus !== "skipped") record("lone visitor, page load to own balance", toBalance, false);
      throw error;
    }
    record("lone visitor, page load to own balance", toBalance);
  });
});

/** Test BNB is scarce: what the throwaway wallet did not spend goes back to the deployer. */
async function giveGasBack(page: Page, to: Address) {
  const key = (await page.evaluate(() => sessionStorage.getItem("float.throwaway"))) as `0x${string}` | null;
  if (!key) return;
  const account = privateKeyToAccount(key);
  const [have, gasPrice] = [await chain.getBalance({ address: account.address }), await chain.getGasPrice()];
  const value = have - 21_000n * gasPrice;
  if (value <= 0n) return;
  const hash = await createWalletClient({ account, chain: bscTestnet, transport: http(RPC) }).sendTransaction({ to, value, gas: 21_000n, gasPrice });
  await chain.waitForTransactionReceipt({ hash });
  console.log(`      ${formatEther(value)} test BNB of ${account.address} returned to the deployer`);
}

async function loneVisitor(page: Page): Promise<number> {
  if (LOCAL) {
    const guests = guestFile();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    // The keeper's first pass gives every guest gas and 300 private dollars, and seats the house.
    for (const g of guests)
      await expect.poll(async () => (await chain.readContract({ address: pool().dollars, abi: abis.wrapper, functionName: "publicIn", args: [g.address] })) as bigint, { timeout: 120_000 }).toBeGreaterThan(0n);
    await expect.poll(async () => (await members(await currentRound())).length, { timeout: 120_000 }).toBeGreaterThanOrEqual(2);
  }
  // 0.002 is plenty at the testnet's gas price; the mock chain charges about ten times more.
  if (LOCAL) for (const g of guestFile()) await gas(g.address);
  await watchPending(page);
  const loaded = Date.now();
  await page.goto("/");
  if (!LOCAL) await expect(page.getByTestId("watch-replay")).toHaveText("Watch a real round (no wallet)");
  await page.getByTestId("try-it").click(); // B1
  const guest = page.getByTestId("wallet-guest");
  await expect(guest.or(page.getByText("no guest wallets are set up")).first()).toBeVisible();
  await expect(guest).toBeEnabled({ timeout: 15_000 }).catch(() => {}); // the list of guest wallets is still being fetched
  test.skip(!LOCAL && (await guest.isDisabled()), "the live site has no guest wallets yet");
  await expect(page.locator(".wallets")).toContainText("A guest wallet is shared, not private: other visitors use it too.");
  await guest.click();
  await expect(page).not.toHaveURL(/#\/app$/);
  const me = await inUse(page);

  await houseSeated(page); // B4, before B3: what is on screen when the visitor arrives
  const round = page.locator(".round", { has: page.getByTestId("house-note") }).first();
  await expect(round.locator(".house > p").first()).toContainText(/house members? \(ours\).*we can work out/i);
  await expect(round.getByTestId("house-truth")).toContainText("We know what our wallets moved, and can subtract it.");
  await expect(page.getByTestId("recent-rounds").first()).toContainText(/From close to settled, recent rounds: median \d+ s, worst \d+ s|No round has been settled yet/);
  await picture(page, "Guest", "guest-arrives", "Presses Use a guest wallet; the two house wallets already wait in the round", [round.getByTestId("house-note")]);
  // A shared wallet can still hold what an earlier visitor left in it.
  await openWallet(page);
  const held = await page.getByTestId("show-balance").or(page.getByTestId("bal-pool")).first().waitFor(SLOW).then(() => openBalance(page));

  const id = await add(page, "100.00"); // B3
  await go(page, "#/add");
  await expect(page.getByTestId("added")).toContainText("Your 100.00 is sealed on the explorer, but this guest wallet is ours and we hand its key to visitors, so anyone with it can open the amount. We run the house wallets in this round");
  await openRoundDetails(page, id);
  await expect(roundPanel(page, id).getByTestId("independent-members")).toHaveText("Members not known to be ours: 0 of 3");
  await expect(roundPanel(page, id).getByTestId("guest-members")).toContainText("Guest wallets count as ours: they are, and we hand their keys to visitors");
  await expect(roundPanel(page, id).getByTestId("outsider-bound")).toContainText("between");
  await noFalseClaims(page);
  await picture(page, "Guest", "guest-joined", "Adds 100 to the pool", [roundPanel(page, id).getByTestId("own-pending")]);
  await finish(page, id, me); // B5
  // B6. The keeper may have filled this guest wallet's pool balance meanwhile, up to 50.
  await expect.poll(async () => {
    const more = (await openBalance(page)) - held - 100;
    return Math.abs(more) <= 0.011 || (held < 50 && Math.abs(more + held - 50) <= 0.021);
  }, SLOW).toBe(true);
  const seconds = (Date.now() - loaded) / 1000;
  console.log(`      page load to the visitor's own decrypted balance: ${seconds.toFixed(1)} s`);
  expect(seconds).toBeLessThanOrEqual(180);
  await openPosition(page);
  await picture(page, "Guest", "guest-balance", "Opens the balance after the round has settled", [page.getByTestId("bal-pool"), page.getByTestId("earning")]);
  const again = Date.now();
  await houseSeated(page);
  if (LOCAL) expect((Date.now() - again) / 1000, "the house is back within a minute").toBeLessThanOrEqual(60);

  await payAnyone(page); // B7
  const second = await leaveWithEverything(page); // B8
  await finish(page, second, me);
  await openBalance(page);
  await expect(page.getByTestId("bal-pool"), "empty, or filled again for the next visitor").toHaveText(/^(0\.00|49\.99|50\.00) U$/, SLOW);

  const before = parseFloat(await page.getByTestId("bal-public-dollars").innerText()); // B9
  await go(page, "#/cash-out");
  await page.getByTestId("cash-out-amount").fill("25");
  await expect(page.getByTestId("cash-out-warning")).toHaveText("Anyone will see this amount arrive at your address.");
  await expect(page.getByTestId("cash-out-amount")).toHaveValue("25");
  await expect(page.getByTestId("cash-out-confirm")).toBeEnabled(SLOW);
  await page.getByTestId("cash-out-confirm").click();
  await expect(page.getByTestId("cashed-out").locator('[data-money="public"]')).toHaveText("25.00", SLOW);
  await openWallet(page);
  await expect.poll(async () => parseFloat(await page.getByTestId("bal-public-dollars").innerText()) - before, SLOW).toBeCloseTo(25, 2);
  expect(await newestCard(page, /Cashed out/)).toContain("25.00 U");
  // The visitor's own public line stays once the house has filled the next round.
  await expect.poll(async () => (await members(await currentRound())).length, SLOW).toBeGreaterThanOrEqual(2);
  await page.waitForTimeout(5_000);
  await lookOutside(page, async () => {
    await expect(page.getByTestId("outsider-public").locator(".outside-wallets li").filter({ hasText: me.slice(0, 6) })).toContainText(/\d+\.\d\d U public again/, SLOW);
    await picture(page, "Guest", "guest-cashed-out", "Leaves the pool with everything and cashes out 25; the outsider's page keeps this wallet's line beside the next round", [page.getByTestId("outsider-public").locator(".outside-wallets")]);
  });
  await noFalseClaims(page);
  for (const step of ["Encrypting on your device", "Sending", "Step 2 of 2"]) expect(await pendingSeen(page)).toContain(step);
  return seconds;
}

function guestFile(): { address: Address; privateKey: string; label: string }[] {
  const file = keyFile("guests/guest-wallets.json");
  if (!existsSync(file)) throw new Error("scripts/guests.ts wrote no guest wallets file");
  return JSON.parse(readFileSync(file, "utf8"));
}
