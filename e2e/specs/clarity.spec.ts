// What the second review of the running app asked for: the page says what is true at that moment, and the recorded runs
// read as a story. One test for each thing.
import { readdirSync, readFileSync } from "node:fs";
import { abis, disclosedKey, dollarsToShares, exchangeRate, WEB_RPCS_97, type EvidenceRun } from "@float/core";
import type { Page } from "@playwright/test";
import { createWalletClient, encodeFunctionResult, http, parseAbi, toFunctionSelector, type AbiFunction } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { addToPool, advance, as, d, dev, DOLLAR, emptyRound, gas, giveBalance, HOUSE, joinAs, onLocalChain, openRound, panelOf, PAYER, pc, seatHouse, shot, tab, visitor } from "../local";

const opacity = (page: Page, id: string) => page.getByTestId(id).evaluate((e) => {
  let o = 1;
  for (let x: Element | null = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
  return o;
});

test.describe("clarity", () => {
  onLocalChain();

  test("a settled round is not called closed, and paying out is offered at once, as the second thing", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    const { id } = await openRound();
    const keeper = await as(PAYER);
    await keeper.close();
    const next = page.getByTestId("next-step");
    await expect(next).toContainText(`Round ${id} is closed.`);
    await keeper.settle(id, await keeper.decryptNet(id));
    await expect(next).toContainText(`Round ${id} is settled. 0 of 3 members paid out; yours is still to come. Whoever settled it may go on and pay out the rest; anyone else can do it as well: one press pays everyone.`);
    await expect(next).not.toContainText(/closed|finish it/);
    // It scrolls away with the page instead of covering the result.
    expect(await next.evaluate((e) => getComputedStyle(e).position)).toBe("static");
    await shot(page, "settled-unpaid");
    await expect(page.getByTestId("next-finish")).toHaveText("Pay out this round");
    await expect(page.getByTestId("next-finish")).toHaveClass(/secondary/);
    await keeper.claim(id, HOUSE[0].address);
    await expect(next).toContainText("1 of 3 members paid out");
    await page.getByTestId("next-finish").click();
    await expect(next).toContainText(`Round ${id} is settled and paid out.`);
  });

  test("the outsider column never says joined of someone who left, and a settlement moves the pool's total with it", async ({ page }) => {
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
    await page.goto("/#/app");
    const short = PAYER.address.slice(0, 6);
    await expect(page.locator(".outside-wallets li").filter({ hasText: short })).toContainText(`left round ${id}`);
    const said = (await page.evaluate(() => (window as any).outsiderSaid as string[])).filter((s) => s.includes(short));
    expect(said.some((s) => s.includes(`in round ${id}`)), "seen before it was read").toBe(true);
    expect(said.filter((s) => s.includes("joined"))).toEqual([]);

    const total = page.getByTestId("outsider-public").locator(".figure");
    const before = await total.innerText();
    await (await as(PAYER)).finishRound();
    await expect(page.locator(".nets li").filter({ hasText: `Round ${id}:` })).toContainText("Venus");
    await expect(total).not.toHaveText(before, { timeout: 1_400 });
    await expect(page.getByTestId("recent-rounds").first()).not.toContainText("not settled");
  });

  test("while a new balance is opened the old one is dimmed and called old", async ({ page }) => {
    await giveBalance(PAYER, 100n);
    const key = generatePrivateKey();
    const { address } = privateKeyToAccount(key);
    await (await as(PAYER)).pay(address, 80n * DOLLAR);
    await seatHouse();
    await page.addInitScript(() => sessionStorage.setItem("float.mockKeys", "slow:6"));
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await tab(page, "leave");
    await page.getByTestId("leave-all").click();
    await expect(page.getByTestId("bal-updating")).toContainText("Updating");
    await expect(page.getByTestId("bal-total")).toHaveText("80.00 U");
    for (const id of ["bal-total", "bal-pool"]) expect(await opacity(page, id), id).toBeCloseTo(0.35, 2);
    await expect(page.locator(".balance")).toContainText("These are the figures from before the last change.");
    // The old figure still counts what now waits in the round, so the page must not say that it does not.
    await expect(page.getByTestId("bal-waiting")).toHaveCount(0);
    await shot(page, "updating", page.locator(".balance"));
    await expect(page.getByTestId("bal-pool")).toHaveText("0.00 U");
    await expect(page.getByTestId("bal-updating")).toHaveCount(0);
    expect(await opacity(page, "bal-total")).toBe(1);
    await expect(page.getByTestId("bal-waiting")).toBeVisible();
    await emptyRound();
  });

  test("somebody who has money never sees the first steps, also while the page loads", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () =>
      new MutationObserver(() => {
        if (document.querySelector('[data-testid="rail-step-1"]')) (window as any).railSeen = true;
      }).observe(document.body, { subtree: true, childList: true })));
    await page.route(isRpc, async (route) => (await new Promise((r) => setTimeout(r, 400)), route.continue()));
    await visitor(page, useTestKey, key);
    await expect(page.getByTestId("show-balance")).toBeVisible();
    expect(await page.evaluate(() => (window as any).railSeen ?? false)).toBe(false);
  });

  test("interest: what is waited for is said until a cent is there, then the cent is shown", async ({ page }) => {
    await visitor(page);
    await seatHouse();
    await addToPool(page, "100.00");
    await (await as(PAYER)).finishRound();
    await page.getByTestId("show-balance").click();
    const card = page.getByTestId("position-card");
    await expect(card.getByTestId("interest-waiting")).toContainText("No interest to show yet.");
    await expect(card).not.toContainText("+0.00");
    // The mock market pays interest only when its rate is moved: by 0.5% here, and back again.
    const market = { address: d.vToken, abi: parseAbi(["function setExchangeRate(uint256)", "function exchangeRateStored() view returns (uint256)"]) } as const;
    const rate = await pc.readContract({ ...market, functionName: "exchangeRateStored" });
    const wc = createWalletClient({ account: PAYER, chain: hardhat, transport: http(RPC) });
    const move = async (to: bigint) => pc.waitForTransactionReceipt({ hash: await wc.writeContract({ ...market, functionName: "setExchangeRate", args: [to] }) });
    await move((rate * 1005n) / 1000n);
    try {
      await expect(card.getByTestId("interest")).toHaveText(/^Interest earned: \+0\.(49|50) U in less than a day\.$/);
      await expect(card.getByTestId("interest-waiting")).toHaveCount(0);
      await shot(page, "interest", page.locator(".balance"));
    } finally {
      await move(rate);
    }
  });

  test("capture mode keeps the tabs and is larger", async ({ page }) => {
    const key = generatePrivateKey();
    await giveBalance(privateKeyToAccount(key), 100n);
    await useTestKey(page, key);
    const widths: number[] = [];
    for (const url of ["/#/app", "/?capture=1#/app"]) {
      await page.goto(url);
      await expect(page.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("leave-all")).toBeHidden();
      widths.push((await page.getByTestId("tab-pay").boundingBox())!.height);
    }
    expect(widths[1]! / widths[0]!).toBeGreaterThan(1.3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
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
    await expect(caption(id)).toContainText("220 in, 0 out, each person's amount sealed. Only 220, the sum, was made public.");
    await expect(caption(id)).toContainText("In a round with only joins the net is that side's total, so it is public. Behind it are amounts we chose (not readable on chain).");
    await expect(caption(id)).not.toContainText(/Neither total|220 and 0 are/);
    await shot(page, "joins-only", panelOf(page, id));

    const rate = await exchangeRate(pc, d.vToken);
    for (const [i, dollars] of [30n, 20n, 10n].entries()) await (await as(cast[i]!)).leave(dollarsToShares(dollars * DOLLAR, rate));
    await (await as(PAYER)).finishRound();
    await expect(caption(id + 1)).toContainText(/0 in, 60 out, each person's amount sealed\. Only (60|59\.99|60\.01), what Venus paid out for all of them, was made public\./);
    await expect(caption(id + 1)).toContainText("In a round with only exits the net is that side's total, so it is public.");
    await expect(caption(id + 1)).not.toContainText(/Neither total|0 and 60 are/);
    await shot(page, "exits-only", panelOf(page, id + 1));

    // The recording layout. visitor() names the house and the payer too, so the cast is set again without them.
    const about = page.locator('[data-testid="outsider-worked-out"] .about li');
    await expect(page.getByTestId("nothing-yet")).toContainText(/^\d+ other wallets?/); // also those of earlier rounds, about whom something is known
    await page.addInitScript((c) => sessionStorage.setItem("float.cast", c), JSON.stringify({ labels, disclosed: {} }));
    await page.goto("/?capture=1#/app");
    await expect(about).toHaveCount(4); // the cast, and the wallet of this page
    // By the start of the line: an address that ends in c, before the badge "you", contains "cy" as well.
    for (const name of names) await expect(about.filter({ hasText: new RegExp(`^\\s*${name}`) })).toContainText("nothing yet.");
    await expect(about.filter({ hasText: "Payer" })).toHaveCount(0);
    await expect(page.getByTestId("nothing-yet")).toHaveCount(0);
    await expect(page.getByTestId("camera-note")).toHaveText("Listed here: only the wallets of this recording.");
    await shot(page, "camera-panel");
  });

  test("the limits do not promise that more members hide an amount from someone who knows the others", async ({ page }) => {
    await page.goto("/#/limits");
    const limits = page.getByTestId("limits-panel");
    await expect(limits).toContainText("The same holds in a round of any size for whoever knows every amount but one");
    await expect(limits).not.toContainText("With four or more members");
    await shot(page, "limits");
  });

  test("with nobody to finish a round with, the page says so before anything is added, and stops when the house is there", async ({ page }) => {
    await seatHouse();
    await emptyRound();
    await page.goto("/#/app");
    const note = page.getByTestId("no-company");
    // Said at once. Whether the house comes back depends on the keeper, and the page says that it does not know.
    await expect(note).toContainText("You could not finish a round here right now", { timeout: 45_000 });
    await expect(note).toContainText(/If our keeper is running, they take seats in round \d+ about a minute later and this note goes away\. If it is not, they do not come\./);
    await shot(page, "house-unsure");
    await advance(200); // and nobody came
    await expect(note).toContainText("take seats only while our keeper runs, and they are not there now", { timeout: 45_000 });
    await expect(note).toContainText("nobody is in the open one");
    await expect(note).toContainText("until 2 more members join besides you");
    await page.goto("about:blank"); // or the next address would only change the hash
    await visitor(page);
    await expect(note).toBeVisible({ timeout: 45_000 });
    await shot(page, "no-company");
    await seatHouse();
    await expect(note).toHaveCount(0);
  });

  test("keeper off: a guest joins beside the seated house, is told at once to finish, and does; the next one is told that he cannot", async ({ page, browser, baseURL }) => {
    const guests = ["Guest 1", "Guest 2"].map((label) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label };
    });
    const publish = (p: Page) => p.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    for (const g of guests) await giveBalance(privateKeyToAccount(g.privateKey), 50n); // what our keeper leaves in them
    await seatHouse();
    await advance(5 * 3600); // the house has sat there since the keeper went off
    await publish(page);
    await page.goto("/#/app");
    await expect(page.getByTestId("house-note").first()).toContainText("2 house members (ours)");
    await expect(page.getByTestId("no-company")).toHaveCount(0);
    await expect(page.locator(".wallets")).toContainText("our keeper refills it only while it runs");
    await page.getByTestId("wallet-guest").click();
    await tab(page, "add"); // it opens on paying
    await expect(page.getByTestId("first-step")).toHaveText("Join the open round with 100. Any other amount will do as well. One more member and it can close. Once it closes, nobody can take their part back.");
    await expect(page.getByTestId("add-to-pool")).not.toHaveClass(/secondary/);
    const me = await page.getByTestId("signer-address").innerText();
    const { id } = await openRound();
    await addToPool(page, "100.00");
    const next = page.getByTestId("next-step");
    await expect(next).toContainText(`You are in round ${id}. Next: finish it.`, { timeout: 5_000 }); // no waiting for anybody
    const KEEPER = "While it runs, our keeper usually closes a round like this within minutes. This page cannot see whether it runs, so do not wait for it.";
    await expect(next.getByTestId("if-stuck")).toContainText(KEEPER);
    await expect(next.getByText(KEEPER), "folded away").toBeHidden();
    await expect(next).not.toContainText("probably");
    await advance(40 * 60); // a keeper that runs would have closed it long ago
    await expect(next).toContainText(/It has 3 members, and nobody has closed it for 4\d min\. Anyone can\. Once it closes, nobody can take their part back\./);
    await expect(next).not.toContainText(/probably|only while it runs/);
    await next.getByText("What if it gets stuck?").click();
    await expect(next.getByText(`${KEEPER} If the round is not settled within one hour after it closes, anyone can press Rescue and every member gets their exact amount back.`), "one press away").toBeVisible();
    await expect(next).not.toContainText(/nothing to do/i);
    await expect(page.getByTestId("next-finish")).toHaveText("Finish this round");
    await expect(page.getByTestId("next-finish")).toHaveClass("button");
    await shot(page, "keeper-off-joined");
    await page.getByTestId("next-finish").click();
    await expect(next).toContainText(`Round ${id} is settled and paid out.`);
    await expect(page.getByTestId("house-returning")).toContainText(`Round ${id + 1} cannot be finished right now: it has 0 of 3 members.`);
    await page.getByTestId("next-balance").click();
    await expect(page.getByTestId("bal-pool")).toHaveText("150.00 U");
    await shot(page, "keeper-off-paid");

    // The next visitor, at once and with the same guest wallet: the house is gone, and nobody will seat it again.
    const context = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const second = await context.newPage();
    await publish(second);
    await second.goto(`/?guest=${me}#/app`);
    // A guest wallet that can pay gets one line instead of the panel.
    await expect(second.getByTestId("house-returning")).toContainText(`Round ${id + 1} cannot be finished right now: it has 0 of 3 members.`);
    await expect(second.getByTestId("house-returning")).toContainText("Paying someone needs no round.");
    await expect(second.getByTestId("no-company")).toHaveCount(0);
    await expect(second.getByTestId("next-step"), "what became of an earlier visitor's round").toHaveCount(0);
    await expect(second.getByTestId("first-step")).toContainText('A join would only wait right now: the open round has too few members to finish. Paying needs no round: press "Pay someone".');
    // One house wallet alone finishes nothing either.
    await joinAs(HOUSE[0], 60n);
    await expect(second.getByTestId("house-returning")).toContainText("it has 1 of 3 members.");
    // Who joins all the same is told that nothing happens by itself, and can take it back.
    await addToPool(second, "20.00");
    await expect(second.getByTestId("next-step")).toContainText(`You are in round ${id + 1}. It needs 1 more member to close, and nothing happens until then. You can take your part back until it closes.`);
    await expect(second.getByTestId("next-finish")).toHaveCount(0);
    await shot(second, "keeper-off-alone");
    await second.getByTestId("take-back").click();
    await expect(second.getByTestId("next-step").filter({ hasText: `You are in round ${id + 1}` })).toHaveCount(0);
    await context.close();
    await emptyRound();
  });

  test("the limits say that guest keys are shared only where guest wallets are set up", async ({ page }) => {
    const said = page.getByTestId("limits-panel").getByText(/every visitor can have their keys/);
    await page.goto("/#/limits");
    await expect(page.getByTestId("limits-panel")).toContainText("Every wallet with a name on this site is ours.");
    await expect(said).toHaveCount(0);
    const privateKey = generatePrivateKey();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: [{ address: privateKeyToAccount(privateKey).address, privateKey, label: "Guest 1" }] }));
    await page.reload();
    await expect(said).toBeVisible();
  });

  test("a bare refusal of the contract is said in words, not in its bytes", async ({ page }) => {
    const wrap = toFunctionSelector(abis.wrapper.find((x) => x.type === "function" && x.name === "wrap") as AbiFunction);
    await visitor(page);
    await seatHouse();
    // What a second tab gets when the first has just used the same dollars: ERC20InsufficientBalance of the token below.
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      const call = body?.params?.[0];
      if (!["eth_call", "eth_estimateGas"].includes(body?.method) || !(call?.data ?? call?.input)?.startsWith(wrap)) return route.continue();
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, error: { code: 3, message: "execution reverted", data: `0xe450d38c${"0".repeat(192)}` } } });
    });
    await page.getByTestId("get-test-dollars").click();
    await page.getByTestId("add-to-pool-amount").fill("100");
    await page.getByTestId("add-to-pool").click();
    await expect(page.getByTestId("action-error")).toContainText("The contract refused this step, so it moved nothing.");
    await expect(page.getByTestId("action-error")).not.toContainText(/signature|0x|revert/);
    await emptyRound();
  });

  test("a guest whose pool balance is empty: the form says why, and nothing is sent", async ({ page }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    const account = privateKeyToAccount(guests[0]!.privateKey);
    await giveBalance(account, 50n);
    await (await as(account)).leave("all");
    for (const who of HOUSE) await joinAs(who, 40n);
    await (await as(PAYER)).finishRound();
    await page.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto(`/?guest=${account.address}#/app`);
    await expect(page.getByTestId("pay-first")).toHaveText("Paying needs no round. Your pool balance is opened first; if it holds too little, nothing is sent.");
    const sent = await pc.getTransactionCount({ address: account.address });
    await page.getByTestId("pay").click();
    await expect(page.locator(".actions").getByTestId("action-error")).toHaveText("Cannot pay 10.00: the pool balance is 0.00. Nothing was sent.");
    expect(await pc.getTransactionCount({ address: account.address })).toBe(sent);
    await expect(page.getByTestId("paid-who")).toHaveCount(0);
  });

  test("a guest pays another guest and sees it as the person paid", async ({ page, context }) => {
    const guests = [1, 2].map((n) => {
      const privateKey = generatePrivateKey();
      return { address: privateKeyToAccount(privateKey).address, privateKey, label: `Guest ${n}` };
    });
    await giveBalance(privateKeyToAccount(guests[0]!.privateKey), 50n);
    await gas(guests[1]!.address);
    await seatHouse();
    await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.goto(`/?guest=${guests[0]!.address}#/app`);
    await expect(page.getByTestId("signer-address")).toHaveText(guests[0]!.address);
    // This wallet already holds money, and paying needs no round: the form for it is filled in. Nothing to close in a round it is not in.
    await expect(page.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("pay-first")).toBeVisible();
    await expect(page.getByTestId("pay-to")).toHaveValue(guests[1]!.address);
    await expect(page.locator(".field", { has: page.getByTestId("pay-to") })).toContainText("To: Guest 2");
    await expect(page.getByTestId("pay-amount")).toHaveValue("10");
    await expect(page.getByTestId("add-to-pool-amount")).toHaveValue("100"); // one tab away
    await expect(page.locator(".rail")).toHaveCount(0);
    await expect(page.getByTestId("close-round")).toHaveCount(0);
    // design-15: at the size of a small laptop the first step is in view, and it is the only main button.
    await page.setViewportSize({ width: 1366, height: 768 });
    const pay = (await page.getByTestId("pay").boundingBox())!;
    expect(pay.y + pay.height).toBeLessThanOrEqual(768);
    const main = page.locator(".you .button:not(.secondary):visible");
    await expect(main).toHaveText(["Pay"]);
    await shot(page, "guest-first-step");
    // One press sends it, with no round involved.
    const { id, members } = await openRound();
    await page.getByTestId("pay").click();
    await expect(page.getByTestId("sent-amount")).toHaveText("Sent 10.00 U to Guest 2");
    expect(await openRound()).toMatchObject({ id, members });
    // One more shows who can open it.
    await expect(main).toHaveText(["Who can open this?"]);
    await expect(page.getByTestId("paid-who")).toBeInViewport({ ratio: 1 });
    await page.getByTestId("paid-who").click();
    for (const g of guests) await expect(page.locator(`[data-testid=who-row][data-address="${g.address}" i]`).getByTestId("who-answer")).toHaveText("yes");
    await expect(page.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await page.getByTestId("explorer-card").getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByTestId("explorer-card")).toHaveCount(0); // while it is open, nothing under it takes a key
    // Another address can be typed, and one press brings the guest wallet back.
    await page.getByTestId("pay-to").fill("");
    await page.getByTestId("pay-another-guest").click();
    await expect(page.getByTestId("pay-to")).toHaveValue(guests[1]!.address);
    await expect(page.getByTestId("pay-another-guest")).toHaveCount(0);
    const [payee] = await Promise.all([context.waitForEvent("page"), page.getByTestId("see-as-payee").click()]);
    await expect(payee.getByTestId("signer-address")).toHaveText(guests[1]!.address);
    // No button to find, no first steps: what arrived comes first, then what to do with it.
    await expect(payee.getByTestId("received-reading").or(payee.getByTestId("received-amount")).first()).toBeVisible();
    await expect(payee.getByTestId("received-amount")).toHaveText("Received from Guest 1: 10.00 U");
    await expect(payee.getByTestId("paid-can-do")).toContainText("What you cash out, anyone can read.");
    await expect(payee.getByTestId("tab-pay")).toHaveAttribute("aria-selected", "true");
    for (const id of ["rail-step-1", "first-step", "show-balance"]) await expect(payee.getByTestId(id), id).toHaveCount(0);
    expect((await payee.getByTestId("received-amount").boundingBox())!.y).toBeLessThan((await payee.getByTestId("bal-lead").boundingBox())!.y);
    await shot(payee, "payee-arrival");
    await expect(page.getByTestId("signer-address"), "the first tab stays who it was").toHaveText(guests[0]!.address);
  });
});

test.describe("clarity on recorded runs", () => {
  test.skip(LOCAL, "run files are chain 97");
  const RUNS = new URL("../../evidence/runs/", import.meta.url);
  const runs = readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(new URL(f, RUNS), "utf8")) as EvidenceRun);
  const CODE = /intendedDisclosure|secondsFromFirstClick|everythingYouWerePaid|equalsIncomingPayment|\w(Dollar|Share)Units|\d share units|0x[0-9a-fA-F]{64}/;

  test("Watch a real round lands on the netted round as a story, the result first", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("watch-replay").click();
    await expect(page.getByTestId("story-1")).toContainText("Ana paid Ben");
    await expect(page.getByTestId("story-1")).toContainText("80.00 U, an amount we chose (not readable on chain)");
    await expect(page.getByTestId("story-result")).toHaveText("300.00 in, 80.00 out, all sealed. Venus saw 220.00.");
    await expect(page.getByTestId("story-2")).toContainText("They add up to the net that the chain shows.");
    await expect(page.getByTestId("story-3")).toContainText("30.00 U, in public");
    expect(await page.getByTestId("story-result").evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), "in the first screen").toBe(true);
    await expect(page.getByTestId("replay-step").first()).toBeHidden();
    await expect(page.getByTestId("replay-tally")).toContainText("0 contradict");
    await expect(page.getByTestId("replay-run").filter({ visible: true })).toHaveCount(runs.filter((r) => /^(netted|held|rescue|independent)-/.test(r.name)).length);
    await page.getByTestId("story-2").getByRole("button", { name: "What the explorer shows" }).click();
    await expect(page.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
  });

  for (const run of runs)
    test(`${run.name}: the result first, and no code names`, async ({ page }) => {
      await page.goto(`/#/replay/${run.name}`);
      await expect(page.getByTestId("run-result")).toBeVisible();
      await expect(page.getByTestId("run-story")).toBeVisible();
      expect((await page.getByTestId("run-result").boundingBox())!.y).toBeLessThan(400);
      await expect(page.getByTestId("replay-step")).toHaveCount(run.steps.length);
      expect(await page.locator("main").evaluate((e) => e.textContent)).not.toMatch(CODE);
      await expect(page.getByTestId("replay-audit")).not.toHaveAttribute("open");
    });

  test("redeem-01: what Venus saw is the figure in the receipt, and an all-public run has no amounts to disclose", async ({ page }) => {
    await page.goto("/#/replay/redeem-01");
    await page.getByTestId("replay-disclosed-toggle").check();
    await expect(page.getByTestId("moved-vs-seen")).toContainText("Venus saw 629.99 U. The sum matches the public net.");
    // The script's own recorded line has the old figure. It stays, with the right one beside it.
    await expect(page.getByTestId("replay-audit").getByText("629.97")).toContainText("Venus paid 629.99 U: see the receipt.");
    await page.goto("/#/replay/plain-01");
    await expect(page.getByTestId("replay-step").first()).toBeVisible();
    await expect(page.getByTestId("replay-disclosed-toggle")).toHaveCount(0);
  });

  test("home says whose wallets are on it before anything is opened", async ({ page }) => {
    await page.goto("/");
    // With the outside testers' round recorded, home speaks of people who are not us, so it claims only the named wallets.
    const outside = runs.some((r) => r.name === "independent-01");
    await expect(page.getByTestId("ours-label")).toHaveText(outside ? "Wallets with a name are ours (test wallets)." : "All wallets on this screen are ours (test wallets).");
    await expect(page.getByTestId("net-line")).toContainText("four test wallets of ours in one round. Three put in 300.00 U, one took out 80.00");
  });

  test("with nobody to finish a round with, watching a recorded one is the first thing to do", async ({ page }) => {
    const members = toFunctionSelector("function membersOf(uint256)");
    await page.route(isRpc, async (route) => {
      const body = route.request().postDataJSON();
      if (body?.method !== "eth_call" || !(body.params[0].data ?? body.params[0].input)?.startsWith(members)) return route.continue();
      return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: encodeFunctionResult({ abi: abis.pool, functionName: "membersOf", result: [] } as never) } });
    });
    await page.goto("/#/app");
    const replay = page.getByTestId("replay-instead");
    await expect(replay).toHaveText("Watch a real round (no wallet)", { timeout: 60_000 });
    await expect(replay).toHaveClass("button");
    await expect(page.getByTestId("wallet-guest")).toHaveClass(/secondary/);
    await shot(page, "replay-instead");
    // A guest wallet can pay without a round: that is its main button, one line stands for the panel, and a join is not offered as the main thing.
    await page.getByTestId("wallet-guest").click();
    await expect(page.getByTestId("first-step")).toContainText("A join would only wait right now", { timeout: 60_000 });
    await expect(page.getByTestId("add-to-pool")).toHaveClass(/secondary/);
    await expect(page.getByTestId("house-returning")).toContainText(/Round \d+ cannot be finished right now: it has 0 of 3 members\..*Paying someone needs no round\./);
    await expect(page.getByTestId("pay")).not.toHaveClass(/secondary/);
    await expect(replay).toHaveCount(0);
    await shot(page, "replay-instead-guest");
    await page.getByRole("button", { name: "Disconnect" }).click();
    await replay.click();
    await expect(page.getByTestId("replay-story")).toBeVisible();
  });

  test("no node answers: the recorded figures stay and are called recorded, and no sentence ends twice", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByTestId("net-line-recorded")).toContainText("Our record of 2026-12-27: the chain is not answering now.", { timeout: 30_000 });
    await expect(page.getByTestId("net-line")).toContainText("one deposit of 220.00");
    await expect(page.getByTestId("plain-card")).toContainText("80.00 U");
    await expect(page.getByTestId("plain-card")).toContainText("the chain is not answering now");
    await expect(page.getByTestId("live-numbers")).toContainText("not known, because the chain is not answering");
    await expect(page.getByTestId("live-numbers")).not.toContainText("just now");
    expect(await page.locator("main").innerText()).not.toMatch(/[^.]\.\.(?!\.)/);
    await shot(page, "chain-silent-home");
  });

  test("no node answers: the replay does not say that it read the chain", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    await page.goto("/#/replay");
    await expect(page.getByTestId("replay-story")).toContainText("The 220.00 is our record of 2026-12-27: the chain is not answering now.", { timeout: 30_000 });
    await expect(page.getByTestId("replay-tally")).toContainText("0 agree with the chain", { timeout: 60_000 });
    expect(await page.locator("main").innerText()).not.toMatch(/read from the chain now|checked against the chain|agrees? with the net that the chain shows|just now/);
  });

  test("the home page: what moved and what Venus saw on the first screen, why there are rounds, and that it earns", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto("/");
    const delta = page.getByTestId("net-delta");
    await expect(delta).toHaveText("300.00 in, 80.00 out, Venus saw 220.00.");
    const box = (await delta.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(768);
    await expect(page.getByTestId("why-rounds")).toContainText("Paying inside the pool needs no round.");
    await expect(page.getByTestId("why-rounds")).toContainText("Zama's FHE (fully homomorphic encryption). Only the difference is decrypted.");
    // From the round's public share price and Venus's rate now. It can only grow: 500.0099 on 27 December.
    const earned = page.getByTestId("earned-line");
    await expect(earned).toContainText("500.00 U that we put into round 1 on 26 December");
    const now = Number(/is worth (\d+\.\d{4}) U now/.exec(await earned.innerText())![1]);
    expect(now).toBeGreaterThanOrEqual(500.0099);
    expect(now).toBeLessThan(502);
    await page.goto("/#/replay");
    await expect(page.getByTestId("story-why")).toContainText("Leaving alone, Ben would have shown his 80.00.");
    await expect(page.getByTestId("story-why")).toContainText("Zama's FHE");
  });

  const eliAlone = runs.find((r) => r.name === "publicexit-01")!.steps.find((s) => s.kind === "publicExitRedeem")!;
  const benInRound = runs.find((r) => r.name === "netted-07")!.steps.find((s) => s.kind === "leave")!;
  for (const [width, height] of [[1366, 768], [390, 844]] as const)
    test(`alone beside round at ${width} px: both cards on home and in the replay, and each opens its own transaction`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const [path, id] of [["/", "why-rounds"], ["/#/replay", "story-why"]] as const) {
        await page.goto("about:blank");
        await page.goto(path);
        const why = page.getByTestId(id);
        const [alone, round] = [why.getByTestId("left-alone"), why.getByTestId("left-in-round")];
        await expect(alone).toContainText("Eli left alone140.00 UAnyone can read it.");
        await expect(round).toContainText("Ben left in a round");
        await expect(round.getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
        await expect(round).toContainText("Venus saw the net, 220.00 U.");
        await expect(round).not.toContainText("80.00");
        await expect(why.getByTestId("ways-label")).toHaveText("Recorded on BSC testnet: Eli on 26 December 2026, Ben on 27 December 2026. Both are test wallets of ours.");
        const [a, b] = [(await alone.boundingBox())!, (await round.boundingBox())!];
        expect(Math.abs(a.y - b.y), "side by side").toBeLessThanOrEqual(1);
        // The paragraph is behind "How".
        await expect(why.getByText("Paying inside the pool needs no round.")).toBeHidden();
        await why.getByText("How", { exact: true }).click();
        await expect(why.getByText("Paying inside the pool needs no round.")).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        for (const card of [alone, round]) expect(await card.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
        await shot(page, `alone-or-round-${id}-${width}`, why);

        const card = page.locator("dialog"); // the replay has the cards of its steps as well
        await alone.getByRole("button", { name: "See Eli's transaction" }).click();
        await expect(card.getByTestId("explorer-venus-row")).toContainText("Venus: 140.00 U withdrawn");
        expect(page.url()).toContain(eliAlone.tx);
        await card.getByRole("button", { name: "Close", exact: true }).click();
        await round.getByRole("button", { name: "See Ben's transaction" }).click();
        await expect(card.getByRole("heading")).toHaveText(`Left round ${benInRound.round}`);
        await expect(card.getByTestId("sealed-amount").first()).toHaveAttribute("data-state", "sealed");
        await expect(card).not.toContainText(/\d\.\d{2}/); // no amount at all
        expect(page.url()).toContain(benInRound.tx);
        await card.getByRole("button", { name: "Close", exact: true }).click();
      }
    });

  test("no node answers: the two cards stand, as recorded figures", async ({ page }) => {
    await page.route(isRpc, (route) => route.abort());
    for (const [path, id] of [["/", "why-rounds"], ["/#/replay", "story-why"]] as const) {
      await page.goto("about:blank");
      await page.goto(path);
      const why = page.getByTestId(id);
      await expect(why.getByTestId("left-alone")).toContainText("140.00 U");
      await expect(why.getByTestId("left-in-round")).toContainText("220.00 U");
      await expect(why).toContainText("Recorded on BSC testnet");
      await expect(why).not.toContainText(/just now|read from the chain|live/i);
    }
  });

  test("on a full screen no address and no seal on /app is smaller than 18 px", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/#/app");
    await expect(page.locator(".app .seal").first()).toBeVisible();
    const small = await page.locator(".app code, .app .seal, .app .seal-face").evaluateAll((all) =>
      all.filter((e) => e.checkVisibility() && parseFloat(getComputedStyle(e).fontSize) < 18).map((e) => `${e.className || e.tagName}: ${getComputedStyle(e).fontSize}`));
    expect(small).toEqual([]);
  });

  test("the list of runs tells them apart in plain words", async ({ page }) => {
    await page.goto("/#/replay");
    const rows = page.getByTestId("replay-run").filter({ visible: true });
    const texts = await rows.allInnerTexts();
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.join()).not.toMatch(/cast \d/);
    await expect(rows.filter({ hasText: "round 43" })).toContainText("27 Dec, 03:30 UTC · round 43 · 4 members · joins and a leave netted");
    // The one run in which the silence of Zama's network was staged says so in its title, and where it is linked.
    await expect(rows.filter({ hasText: "We held back the decryption on purpose: everyone gets their money back after an hour" })).toHaveCount(1);
    await shot(page, "run-list");
    await page.goto("/#/limits");
    await expect(page.getByTestId("if-fails")).toContainText("Our staged run on this pool");
  });

  test("390 px: the button that closes the explorer card is on one line, whatever the title", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await page.route(isRpc, (route) => held.then(() => route.continue()).catch(() => {}));
    await page.goto("/");
    const card = page.getByTestId("explorer-card");
    const fits = async () => {
      const close = card.getByRole("button", { name: "Close", exact: true });
      expect(await close.evaluate((e) => { const text = document.createRange(); text.selectNodeContents(e); return text.getClientRects().length; })).toBe(1);
      expect(await card.evaluate((e) => e.scrollWidth - e.clientWidth), "no sideways scroll in the card").toBeLessThanOrEqual(0);
    };
    await page.getByRole("button", { name: "What the explorer shows" }).nth(1).click();
    await expect(card.getByRole("heading")).toHaveText("What the explorer shows"); // the long title, while the receipt is read
    await fits();
    await shot(page, "card-390");
    answer();
    await expect(card.locator(".rows .row").first()).toBeVisible();
    await fits();
  });

  test("1920 px: the replay and the limits stand in the middle, and not in the recording layout", async ({ page }) => {
    const margins = (selector: string) => page.locator(selector).evaluate((e) => { const { left, right } = e.getBoundingClientRect(); return [left, document.documentElement.clientWidth - right].map(Math.round); });
    for (const [path, selector] of [["/#/replay", ".replay"], ["/#/limits", ".limits-page"]] as const) {
      await page.goto("about:blank");
      await page.goto(path);
      await expect(page.locator(selector)).toBeVisible();
      const [left, right] = await margins(selector);
      expect(left).toBeGreaterThan(100);
      expect(Math.abs(left! - right!)).toBeLessThanOrEqual(1);
      await shot(page, `centred-${selector.slice(1)}`);
      await page.goto("about:blank");
      await page.goto(`/?capture=1${path.slice(1)}`);
      await expect(page.locator(selector)).toBeVisible();
      expect((await margins(selector))[0]).toBe(0);
    }
  });

  test("the site goes on when the first node does not answer", async ({ page }) => {
    const first = new URL(WEB_RPCS_97[0]!).origin;
    let refused = 0;
    await page.route((url) => url.origin === first, (route) => (refused++, route.abort()));
    await page.goto("/");
    await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year.*\d+\.\d{2} U/, { timeout: 60_000 });
    await page.goto("/#/app");
    await expect(page.getByTestId("round-id").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("chain-down")).toHaveCount(0);
    expect(refused).toBeGreaterThan(0);
  });
});
