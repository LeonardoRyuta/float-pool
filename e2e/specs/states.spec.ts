// docs/STATES.md on the page of a round, for the states that are easy to get wrong: closed with nobody at work, this page waiting
// for the net, and a refused settlement. Each is looked at by somebody else at the same time, who must not be told a cause.
import type { Page } from "@playwright/test";
import { abis, readRound } from "@float/core";
import { createWalletClient, http, parseAbi, toHex } from "viem";
import { hardhat } from "viem/chains";
import { expect, isRpc, RPC, test } from "../fixtures";
import { addToPool, advance, as, d, dev, emptyRound, joinAs, onLocalChain, openRound, panelOf, PAYER, pc, shot, visitor } from "../local";
import { lookOutside } from "../pages/outside";
import { openRoundDetails, openRoundPage, roundPage as says } from "../pages/round";

/** Venus answers every transfer with this error code; 0 is well again. */
async function venusRefuses(code: bigint) {
  const wc = createWalletClient({ account: dev(6), chain: hardhat, transport: http(RPC) });
  await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: d.vToken, abi: parseAbi(["function setFailCode(uint256)"]), functionName: "setFailCode", args: [code] }) });
}
const rescueAt = async (id: number) => new Date((await readRound(pc, d, id)).deadline! * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const button = (page: Page) => page.getByTestId("finish-round");
/** The steps and the net stand on the details page; the wallet and what the page is doing stay. */
async function lookAtDetails(page: Page, id: number, look: () => Promise<void>) {
  await openRoundDetails(page, id);
  await look();
  await openRoundPage(page, id);
}

/** What nobody but the page at work may say, and what QA found above a round that could be finished. */
async function namesNoCause(page: Page) {
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/network is slow|longer than usual|refuses? the transfer|refused the transfer|being decrypted|waiting for Zama|You could not finish/i);
  await expect(page.locator(".stepper .spinner")).toHaveCount(0);
}
/** A second time: the dollars are there already. */
async function addToPoolAgain(page: Page, amount: string) {
  await page.goto("/#/app");
  await page.getByTestId("tab-add").click();
  await page.getByTestId("add-to-pool-amount").fill(amount);
  await page.getByTestId("add-to-pool").click();
  await expect(page.getByTestId("own-pending").filter({ hasText: `Your ${amount} in` })).toBeVisible();
}
async function onlooker(page: Page, baseURL: string | undefined) {
  const context = await page.context().browser()!.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1366, height: 768 } });
  const other = await context.newPage();
  await openRoundPage(other);
  return other;
}

test.describe("states", () => {
  onLocalChain();
  test.use({ viewport: { width: 1366, height: 768 } });

  test("closed and not settled, nobody at work: everyone is told that it waits, and offered to finish it", async ({ page, baseURL }) => {
    await emptyRound();
    await visitor(page);
    await addToPool(page, "100.00");
    await joinAs(PAYER, 30n);
    await joinAs(dev(5), 30n);
    const { id } = await openRound();
    await openRoundPage(page);
    await (await as(PAYER)).close();
    await expect(says(page)).toContainText(`Round ${id} is closed. Next: try to finish it. It closed`);
    await expect(says(page)).toContainText("Whoever closed it may go on and try to settle it; anyone else can try as well.");
    await namesNoCause(page);
    await advance(200);
    await expect(says(page)).toContainText(/It closed \d+ (s|min) ago and is not settled\. Anyone can try to finish it\. Once it is settled, everyone in it can be paid out\./);
    await expect(says(page)).toContainText(`If it is not settled by ${await rescueAt(id)}, anyone can press Rescue and every member gets their exact amount back.`);
    await expect(button(page)).toHaveClass(/^button\s*$/); // the main one, not a secondary one
    await expect(button(page)).toBeInViewport();
    await lookAtDetails(page, id, () => expect(panelOf(page, id).locator(".stepper")).toContainText("Next: work out the difference"));
    await lookOutside(page, () => expect(page.getByTestId("outsider-public")).toContainText("closed, not settled yet"));
    await namesNoCause(page);
    await shot(page, "states-closed-member");

    // Without a wallet, and with one that is not in the round.
    const other = await onlooker(page, baseURL);
    await expect(says(other)).toContainText(`Round ${id} is closed and not finished yet.`);
    await expect(says(other)).toContainText("Choose a wallet to press the button.");
    await expect(says(other)).toBeInViewport();
    await expect(button(other)).toHaveCount(0);
    await namesNoCause(other);
    await shot(other, "states-closed-visitor");
    await other.goto("about:blank");
    await visitor(other);
    await openRoundPage(other);
    await expect(says(other)).toContainText(`Round ${id} is closed and not finished yet.`);
    await namesNoCause(other);
    // After half an hour it says not to wait for our keeper, and still not why nobody has settled it.
    await advance(35 * 60);
    for (const p of [page, other]) {
      await expect(says(p)).toContainText(/It closed (3|4)\d min ago and is not settled\. Do not wait for our keeper: anyone can try to finish it\. Once it is settled, everyone in it can be paid out\./);
      await expect(says(p)).not.toContainText(/probably|only while it runs/);
      await namesNoCause(p);
    }
    await button(other).click();
    await expect(panelOf(other, id).getByTestId("round-state")).toHaveText("settled");
    await expect(says(page)).toContainText(`Round ${id} is settled and paid out.`);
    await expect(says(other)).toContainText(`Round ${id} is settled and paid out.`);
    // Only now, with nothing left to finish, is a new round the question.
    await openRoundPage(other, id + 1);
    await expect(other.getByTestId("no-company")).toContainText("You could not finish a round here right now");
    await other.context().close();
  });

  test("a round that can close, with its waiting time read late: nothing said about the keeper is replaced, and rescue is on the details page", async ({ page }) => {
    await emptyRound();
    for (const who of [PAYER, dev(5), dev(4)]) await joinAs(who, 20n);
    const { id } = await openRound();
    await advance(40 * 60);
    // Since when it can close comes from memberInfo and then from the block its newest member acted in: that block is held back.
    const seats = await Promise.all((await openRound()).members.map((who) => pc.readContract({ address: d.pool, abi: abis.pool, functionName: "memberInfo", args: [BigInt(id), who] }) as Promise<readonly [number, bigint, bigint]>));
    const newest = toHex(seats.reduce((max, [, block]) => (block > max ? block : max), 0n));
    let hold = true;
    let held = 0;
    await page.route(isRpc, (route) => {
      const body = route.request().postData() ?? "";
      if (!hold || !body.includes("eth_getBlockByNumber") || !body.includes(`"${newest}"`)) return route.continue();
      held++;
      return route.abort();
    });
    await visitor(page);
    await openRoundDetails(page, id);
    const words = panelOf(page, id).locator(".round-says");
    const fold = words.getByTestId("if-stuck");
    const RESCUE = "If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back.";
    const FINAL = "Once it closes, nobody can take their part back.";
    await expect(words.getByTestId("round-status")).toHaveText(`Round ${id} can close. It has 3 members, so it can close, and anyone can do it. ${FINAL}`);
    await expect.poll(() => held, "the time was asked for").toBeGreaterThan(0);
    await expect(fold.locator("p")).toHaveText(RESCUE); // and nothing about the keeper
    // Everything the panel says from here on.
    await words.evaluate((e) => {
      const seen = ((window as unknown as { seen: string[] }).seen = [e.textContent!]);
      new MutationObserver(() => seen.push(e.textContent!)).observe(e, { childList: true, characterData: true, subtree: true });
    });
    hold = false;
    await expect(words.getByTestId("round-status")).toHaveText(new RegExp(`^Round ${id} can close\\. It has 3 members, and nobody has closed it for 4\\d min\\. Anyone can\\. ${FINAL}$`));
    const KEEPER = "While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it.";
    await expect(fold.locator("p")).toHaveText(`${KEEPER} ${RESCUE}`);
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen.length).toBeGreaterThan(1);
    for (const text of seen) expect(text.replace(KEEPER, ""), "one sentence about the keeper, or none").not.toMatch(/keeper/i);

    await expect(words.getByText(FINAL), "in view").toBeVisible();
    await expect(fold.locator("p"), "open on this page").toBeVisible();
    await shot(page, "n1-ready", panelOf(page, id));
    // On the page of the round the same stands beside the button, what cannot be undone first, and the way here is a link.
    await openRoundPage(page);
    await expect(says(page).getByTestId("round-status")).toContainText(new RegExp(`^${FINAL}This page then asks for the settlement and the payouts too\\. It has 3 members, and nobody has closed it for 4\\d min\\. Anyone can\\.$`));
    await expect(says(page)).not.toContainText(/keeper/i);
    await says(page).getByRole("link", { name: "Receipts, and what if it gets stuck?" }).click();
    await expect(fold.locator("p")).toBeVisible();
    await (await as(PAYER)).finishRound();
  });

  test("the net is asked for and not answered: this page says that it asks, another says only that the round waits", async ({ page, baseURL }) => {
    await emptyRound();
    await visitor(page);
    await addToPool(page, "100.00");
    await joinAs(PAYER, 30n);
    await joinAs(dev(5), 30n);
    const { id } = await openRound();
    await (await as(PAYER)).close();
    const closed = await readRound(pc, d, id);
    const nets = [closed.netSupplyHandle!, closed.netRedeemHandle!].map((h) => h.slice(2).toLowerCase());
    let hold = true;
    await page.route(isRpc, (route) => {
      const body = (route.request().postData() ?? "").toLowerCase();
      return hold && nets.some((h) => body.includes(h)) ? route.abort() : route.continue();
    });
    await advance(100);
    await openRoundPage(page);
    await button(page).click();
    await expect(says(page)).toContainText(/This page is finishing round \d+\. It has been asking for the difference for \d+ s; Zama's key network has to answer\./);
    await expect(button(page)).toBeDisabled();
    await lookAtDetails(page, id, async () => {
      await expect(panelOf(page, id).locator(".stepper .spinner")).toHaveCount(1);
      await expect(panelOf(page, id).getByTestId("round-net")).toHaveText("Net: this page has asked for it and has no answer yet.");
    });
    await expect(page.getByTestId("slow-state"), "seconds are not long, however old the round is").toHaveCount(0);
    await expect(page.getByTestId("no-company")).toHaveCount(0);
    await shot(page, "states-asking");
    const other = await onlooker(page, baseURL);
    await expect(says(other)).toContainText(`Round ${id} is closed and not finished yet.`);
    await namesNoCause(other);
    await other.context().close();
    hold = false;
    await expect(says(page)).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("a refused settlement: the page that tried says who refused, when, and from when on rescue helps; it can be tried again", async ({ page, baseURL }) => {
    await emptyRound();
    await visitor(page);
    await addToPool(page, "100.00");
    await joinAs(PAYER, 30n);
    await joinAs(dev(5), 30n);
    const { id } = await openRound();
    await openRoundPage(page);
    try {
      await venusRefuses(1n);
      await page.getByTestId("close-round").click();
      const refused = new RegExp(`Round ${id} is closed, and its settlement was refused\\. When this page tried at \\d\\d:\\d\\d, Venus refused the transfer\\. Nothing moved`);
      await expect(says(page)).toContainText(refused);
      await expect(says(page)).toContainText(`If it is not settled by ${await rescueAt(id)}, anyone can press Rescue`);
      await expect(button(page)).toHaveText("Try to settle it again");
      await expect(says(page).getByTestId("round-status")).toBeInViewport({ ratio: 1 });
      await lookAtDetails(page, id, () => expect(panelOf(page, id).locator(".stepper")).toContainText("Settlement refused so far"));
      await expect(page.getByTestId("no-company")).toHaveCount(0);
      await shot(page, "states-refused");
      await page.reload();
      await expect(says(page), "also after a reload").toContainText(refused);
      // Nobody else can see a refusal: the chain has no trace of it.
      await advance(100);
      const other = await onlooker(page, baseURL);
      await expect(says(other)).toContainText(`Round ${id} is closed and not finished yet.`);
      await namesNoCause(other);
      // Venus goes on refusing. Nothing may promise that somebody could finish the round, and what comes instead is said.
      await advance(35 * 60);
      await expect(says(other)).toContainText(/It closed (3|4)\d min ago and is not settled\. Do not wait for our keeper: anyone can try to finish it\. Once it is settled, everyone in it can be paid out\./);
      await expect(says(other)).toContainText(`If it is not settled by ${await rescueAt(id)}, anyone can press Rescue and every member gets their exact amount back.`);
      await expect(says(other)).not.toContainText(/can finish|then everyone/);
      await namesNoCause(other);
      await other.context().close();
    } finally {
      await venusRefuses(0n);
    }
    await button(page).click();
    await expect(says(page)).toContainText(`Round ${id} is settled and paid out.`);
  });

  /** Three other wallets fill a round, close it and finish it: whatever waits is older then. */
  async function roundOfOthers() {
    for (const who of [PAYER, dev(5), dev(4)]) await joinAs(who, 20n);
    const id = (await openRound()).id;
    const a = await as(PAYER);
    await a.close();
    await a.settle(id, await a.decryptNet(id));
    for (const who of [PAYER, dev(5), dev(4)]) await a.claim(id, who.address);
  }

  test("rounds older than the last one still wait: member, visitor and a member who has joined again are all offered them", async ({ page, baseURL }) => {
    await emptyRound();
    await visitor(page);
    await addToPool(page, "100.00");
    await joinAs(PAYER, 30n);
    await joinAs(dev(5), 30n);
    const { id } = await openRound();
    await (await as(PAYER)).close();
    await roundOfOthers();
    await advance(200);
    await openRoundPage(page);

    const older = /closed \d+ min ago and is not settled, though a newer round has closed since\. Anyone can try to finish it\. Once it is settled, everyone in it can be paid out\./;
    await expect(says(page)).toContainText(`Round ${id} is closed. Next: try to finish it.`);
    await expect(says(page)).toContainText(older);
    await expect(says(page)).toContainText(`If it is not settled by ${await rescueAt(id)}, anyone can press Rescue`);
    await expect(button(page)).toHaveClass(/^button\s*$/); // the main one, not a secondary one
    await expect(button(page)).toBeInViewport();
    await expect(page.getByTestId("no-company")).toHaveCount(0);
    await namesNoCause(page);
    await shot(page, "states-older-member");

    const other = await onlooker(page, baseURL);
    await expect(says(other)).toContainText(`Round ${id} is closed and not finished yet.`);
    await expect(says(other)).toContainText(older);
    await expect(says(other)).toContainText("Choose a wallet to press the button.");
    await expect(says(other).getByTestId("round-status")).toBeInViewport({ ratio: 1 });
    await expect(panelOf(other, id).getByTestId("round-state")).toHaveText("closed");
    await namesNoCause(other);
    await shot(other, "states-older-visitor");

    // The member joins the open round too. The older one still comes first, and the open one says where it is.
    await addToPoolAgain(page, "50.00");
    const open = (await openRound()).id;
    await openRoundPage(page);
    await expect(says(page)).toContainText(`Round ${id} is closed. Next: try to finish it.`);
    await page.getByTestId("other-round").filter({ hasText: `Round ${open}, open` }).click();
    await expect(says(page).getByTestId("round-status")).toContainText("It needs 2 more members to close");

    // That one closes too, and a newer one goes past it: two wait at once, the oldest first.
    await joinAs(PAYER, 30n);
    await joinAs(dev(5), 30n);
    await (await as(PAYER)).close();
    await roundOfOthers();
    await advance(200);
    await openRoundPage(page);
    for (const p of [page, other]) {
      await expect(says(p)).toContainText(`Round ${open} waits to be finished as well, further down.`);
      await expect(p.getByTestId("other-round").filter({ hasText: `Round ${open}, closed` }), "and there it is").toBeVisible();
    }
    await shot(page, "states-two-older-member");

    // Somebody who is in neither finishes the first; the next takes its place, and nothing says that no round could be finished.
    await other.goto("about:blank");
    await visitor(other);
    await openRoundPage(other);
    await expect(says(other)).toContainText(`Round ${id} is closed and not finished yet.`);
    await button(other).click();
    // The page stays with the round whose button was pressed. The other one is a link, and comes first from now on.
    await expect(says(other)).toContainText(`Round ${id} is settled and paid out.`);
    await openRoundPage(other);
    await expect(says(other)).toContainText(`Round ${open} is closed and not finished yet.`);
    await expect(says(other)).toContainText(older);
    await expect(says(other)).not.toContainText("as well, further down");
    await expect(other.getByTestId("other-round").filter({ hasText: `Round ${id},` }), "nothing waits in it").toHaveCount(0);
    await expect(other.getByTestId("no-company")).toHaveCount(0);
    await page.goto("about:blank");
    await page.goto("/#/app");
    await openRoundPage(page);
    await expect(says(page)).toContainText(`Round ${open} is closed. Next: try to finish it.`);
    await button(page).click();
    await expect(says(page)).toContainText(`Round ${open} is settled and paid out.`);
    await openRoundPage(other, (await openRound()).id);
    await expect(other.getByTestId("no-company")).toContainText("You could not finish a round here right now");
    await other.context().close();
  });
});
