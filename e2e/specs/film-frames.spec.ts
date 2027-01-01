// The nine pages of the film, as the film shows them, at 1920 x 1080 with the camera's corner in it. One take on the mock chain:
// Ana pays Ben, the four are in a round, Ben closes it and cashes out a part. For each page: one screen, a free corner, text
// that a recording keeps, one main button, and nothing said of the chain that this test does not read there itself.
import type { Page } from "@playwright/test";
import { abis, disclosedKey, explainTx, readRound, readRoundTxs, type Address } from "@float/core";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test, useTestKey } from "../fixtures";
import { as, d, DOLLAR, emptyRound, gas, giveBalance, joinAs, onLocalChain, openRound, pc, shot } from "../local";
import { amount, confirm, openBalance, openCashOut, screens, usePart } from "../pages/cash-out";
import { foot, inCorner, lastBlock, sidewaysScroll, viewer } from "../pages/frame";
import { broken } from "../pages/look";
import { openRoundPage, roundPage } from "../pages/round";

const person = (label: string) => {
  const key = generatePrivateKey();
  const account = privateKeyToAccount(key);
  return { key, account, address: account.address, label };
};

/** What the test has read from the chain so far: transactions with their blocks, and the names of sealed amounts. */
const chain = { blocks: new Set<number>(), names: new Set<string>() };
const sawTx = async (hash: `0x${string}`) => {
  chain.names.add(hash.toLowerCase());
  chain.blocks.add(Number((await pc.getTransactionReceipt({ hash })).blockNumber));
};
const handleOf = async (token: Address, who: Address) =>
  void chain.names.add(((await pc.readContract({ address: token, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [who] })) as string).toLowerCase());

/** Everything on the page, without its frame, that is a hash, a handle or a block; and what is wrong with where it stands. */
const onChain = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main")!;
    const long = [...main.querySelectorAll("[title]")].filter((e) => /^0x[\da-f]{64}$/i.test(e.getAttribute("title")!));
    // "at 12:30:05, block 1,234" is where the page asked the access list: not the block of anything, and no later than now.
    const text = main.innerText.replace(/\bat [\d:]+, block ([\d,]+)/g, "");
    const blocks = [...text.matchAll(/\bblock ([\d,]+)/g)].map((m) => Number(m[1]!.replaceAll(",", "")));
    // The short form in view must be the beginning (and the end) of the whole one behind it.
    const other = long.filter((e) => {
      const [start, end] = e.textContent!.trim().replace(/^ciphertext handle /, "").split("…");
      const whole = e.getAttribute("title")!;
      return !whole.startsWith(start!) || !whole.endsWith(end ?? "");
    });
    return { names: long.map((e) => e.getAttribute("title")!.toLowerCase()), blocks, other: other.map((e) => e.textContent), money: long.filter((e) => e.closest("[data-money]")).length };
  });

/** `figure`: the main figure or word of the page. `button`: the only filled button, if the page has one. */
async function frame(page: Page, n: number, name: string, want: { viewer: string; figure: string; button?: string }) {
  const at = `shot ${n}, ${name}`;
  await expect.poll(() => screens(page), { message: `${at}: one screen` }).toBeLessThanOrEqual(1);
  expect(await sidewaysScroll(page), at).toBeLessThanOrEqual(0);
  expect(await inCorner(page), `${at}: the corner`).toEqual([]);
  expect(await broken(page), `${at}: broken names`).toEqual([]);
  await expect(viewer(page), at).toHaveText(want.viewer);
  await expect(foot(page), at).toBeInViewport({ ratio: 1 });
  expect(await page.locator("main [data-money]").count(), `${at}: amounts`).toBeLessThanOrEqual(3);
  const filled = page.locator("main .button:not(.secondary)");
  expect(await filled.allInnerTexts(), `${at}: the main button`).toEqual(want.button ? [want.button] : []);
  const small = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!;
      if (!node.textContent!.trim() || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.matches("script, style, .wordmark-text")) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < (el.closest("main") ? 24 : 20)) found.push(`${size} px: ${node.textContent!.trim().slice(0, 50)}`);
    }
    return found;
  });
  expect(small, `${at}: too small to be read in the film`).toEqual([]);
  const size = await page.locator(want.figure).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(size, `${at}: the main figure`).toBeGreaterThanOrEqual(72);
  const said = await onChain(page);
  expect(said.names.filter((x) => !chain.names.has(x)), `${at}: a hash or handle that the chain does not have`).toEqual([]);
  expect(said.blocks.filter((x) => !chain.blocks.has(x)), `${at}: a block that nothing here is in`).toEqual([]);
  expect([said.other, said.money], `${at}: how they are written`).toEqual([[], 0]);
  expect(await lastBlock(page), `${at}: the last block`).toBeLessThanOrEqual(Number(await pc.getBlockNumber()));
  await shot(page, `frame-${n}-${name}`);
}

test.describe("the film", () => {
  onLocalChain();
  test.setTimeout(600_000);

  test("nine pages, one screen each, with the camera's corner free", async ({ page, browser, baseURL }) => {
    const [ana, ben, cy, dee] = [person("Ana"), person("Ben"), person("Cy"), person("Dee")];
    await giveBalance(ana.account, 240n);
    for (const who of [ben, cy, dee]) await gas(who.address);
    await emptyRound();
    const { id } = await openRound();
    const cast = JSON.stringify({
      labels: Object.fromEntries([ana, ben, cy, dee].map((p) => [p.address, { label: p.label, team: "test wallet" }])),
      disclosed: { [disclosedKey(d.pool, id)]: { joins: { [ana.address]: "200000000", [cy.address]: "60000000", [dee.address]: "40000000" }, exits: { [ben.address]: "80000000" } } },
    });
    const as1 = async (who: typeof ana | null) => {
      const context = await browser.newContext({ baseURL, serviceWorkers: "block", viewport: { width: 1920, height: 1080 } });
      const tab = await context.newPage();
      await tab.addInitScript((c) => sessionStorage.setItem("float.cast", c), cast);
      if (who) await useTestKey(tab, who.key);
      return tab;
    };
    await page.close();

    // 1. Ana, with her balance open and the amount typed; then what she paid.
    const hers = await as1(ana);
    await hers.goto(`/#/pay?to=${ben.address}`);
    await openBalance(hers);
    await expect(hers.getByTestId("bal-pool")).toHaveText("240.00U");
    await hers.getByTestId("pay-amount").fill("80");
    await expect(hers.getByTestId("pay")).toBeEnabled();
    await frame(hers, 1, "pay", { viewer: "Ana", figure: 'main h1 [data-money="mine"]', button: "Pay" });
    await hers.getByTestId("pay").click();
    await expect(hers.getByTestId("left")).toBeVisible({ timeout: 90_000 });
    const payment = (await hers.getByTestId("tx-line").getByRole("link").first().getAttribute("title")) as `0x${string}`;
    await sawTx(payment);
    chain.names.add((await explainTx(pc, d, payment))!.payment!.handle!.toLowerCase());
    await frame(hers, 1, "paid", { viewer: "Ana", figure: 'main h1 [data-money="mine"]', button: "Who can open this?" });
    await hers.context().close();

    // 2. Ben reads it.
    const his = await as1(ben);
    await his.goto("/#/received");
    await openBalance(his);
    await expect(his.getByTestId("received-amount")).toContainText("80.00", { timeout: 60_000 });
    await handleOf(d.shares, ben.address);
    await frame(his, 2, "received", { viewer: "Ben", figure: 'main h1 [data-money="mine"]', button: "Take it out" });

    // 3 and 9. The same payment from outside, before and after the question.
    const outside = await as1(null);
    await outside.goto(`/#/tx/${payment}`);
    await expect(outside.getByTestId("who-can-open")).toBeVisible({ timeout: 60_000 });
    await frame(outside, 3, "outside", { viewer: "Outsider", figure: "main .seal-large", button: "Who can open this?" });
    await outside.getByTestId("who-can-open").click();
    await expect(outside.getByTestId("who-anyone").getByTestId("who-answer")).toHaveText("no");
    await expect(outside.locator("main")).not.toContainText(/80\.00|not read yet/);
    await frame(outside, 3, "outside-asked", { viewer: "Outsider", figure: "main h1 .seal-large", button: "Ask" });
    await outside.getByTestId("who-address").fill(person("").address);
    await outside.getByTestId("who-ask").click();
    await expect(outside.getByTestId("who-typed").getByTestId("who-answer")).toHaveText("no");
    await frame(outside, 9, "stranger", { viewer: "Outsider", figure: "main h1 .seal-large", button: "Ask" });
    await outside.context().close();

    // 4. The round of four, as Ben sees it.
    await joinAs(ana.account, 200n);
    await joinAs(cy.account, 60n);
    await joinAs(dee.account, 40n);
    await (await as(ben.account)).leave("all");
    for (const who of [ana, ben, cy, dee])
      for (const handle of (await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "pendingOf", args: [BigInt(id), who.address] })) as readonly string[]) chain.names.add(handle.toLowerCase());
    await his.evaluate(() => void (location.hash = "#/round"));
    await expect(his.getByTestId("member-row")).toHaveCount(4);
    await expect(his.getByTestId("handle")).toHaveCount(4);
    await expect(his.getByTestId("close-round")).toBeEnabled();
    await frame(his, 4, "round", { viewer: "Ben", figure: "main h1 .seal-large", button: "Close the round" });
    await his.getByTestId("show-mine").click();
    await expect(his.getByTestId("own-pending")).toHaveText(/^(80\.00|79\.99)$/, { timeout: 60_000 });
    await expect(his.getByTestId("close-round")).toBeEnabled();
    await frame(his, 4, "round-opened", { viewer: "Ben", figure: 'main h1 [data-money="mine"]', button: "Close the round" });
    await his.getByTestId("close-round").click();
    await expect(roundPage(his).getByTestId("round-headline")).toContainText("paid out", { timeout: 120_000 });

    // 5. What went in, what went out, and what Venus saw.
    await openRoundPage(his, id);
    const round = await readRound(pc, d, id);
    await sawTx((await readRoundTxs(pc, d, id)).settleTx!);
    expect(chain.blocks.has(round.settledBlock!)).toBe(true);
    await expect(his.locator(".ui-sum > li")).toHaveText([/^in\s*300\.00$/, /^out\s*80\.00$/, /220\.00$/], { timeout: 60_000 });
    await expect(his.getByTestId("tx-line")).toBeVisible();
    await frame(his, 5, "settled", { viewer: "Ben", figure: '[data-testid="round-net"] [data-money]' });

    // 6 and 7. The warning, the part that it offers, and what arrives.
    await openCashOut(his);
    await openBalance(his);
    await expect(his.locator("main h1 [data-money]")).toBeVisible({ timeout: 60_000 });
    const above = () => Promise.all([his.locator("main h1 [data-money]"), amount(his)].map((l) => l.boundingBox()));
    const before = await above();
    await amount(his).fill("80");
    await expect(his.getByTestId("reveal-warning")).toHaveText("Cash out all of it and anyone can see this amount. It matches what you were last paid.");
    expect(await above(), "nothing moves when the warning comes").toEqual(before);
    const part = (await usePart(his).innerText()).replace("Use ", "");
    await frame(his, 6, "warning", { viewer: "Ben", figure: 'main h1 [data-money="mine"]', button: `Use ${part}` });
    await usePart(his).click();
    await expect(confirm(his)).toBeEnabled();
    await frame(his, 6, "part", { viewer: "Ben", figure: 'main h1 [data-money="mine"]', button: "Cash out" });
    await confirm(his).click();
    await expect(his.getByTestId("left-sealed")).toBeVisible({ timeout: 120_000 });
    await handleOf(d.dollars, ben.address);
    await sawTx((await his.getByTestId("tx-line").getByRole("link").first().getAttribute("title")) as `0x${string}`);
    await frame(his, 7, "cashed-out", { viewer: "Ben", figure: '[data-testid="cashed-out"] [data-money]' });
    expect(((await pc.readContract({ address: d.dollars, abi: abis.wrapper, functionName: "publicOut", args: [ben.address] })) as bigint) / 10n ** 12n).toBe(BigInt(Number(part)) * DOLLAR);

    // 8. The mock chain has no private mode; private-network.spec measures the page that does.
    await his.evaluate(() => void (location.hash = "#/network"));
    await expect(his.locator("main")).toBeVisible();
    expect(await inCorner(his)).toEqual([]);
    expect(await screens(his)).toBeLessThanOrEqual(1);
    await his.context().close();
  });
});
