// A second reader for a pool balance (#/reader). On the mock chain nothing is stubbed: the permission is a real transaction on
// the mock's access list, and the mock's verifier contract asks that list before it opens anything. It is not Zama's network, so
// this shows our page and calls, not how Zama's network behaves (docs/PRIVACY.md says what was seen there).
import { abis, exchangeRate, formatDollars, letRead, readPermission, sharesToDollars, type Address } from "@float/core";
import type { Locator, Page } from "@playwright/test";
import { createWalletClient, http, parseAbi, type Account } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { hardhat as zamaHardhat } from "@zama-fhe/sdk/chains";
import guestWallets from "../../web/public/guest-wallets.json" with { type: "json" };
import { expect, installInjectedWallet, isRpc, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { advance, as, d, DOLLAR, gas, giveBalance, onLocalChain, PAYER, pc, shot } from "../local";

const fresh = () => {
  const privateKey = generatePrivateKey();
  return { privateKey, account: privateKeyToAccount(privateKey) };
};
const wallet = (account: Account) => createWalletClient({ account, chain: hardhat, transport: http(RPC), pollingInterval: 100 });
const worth = async (who: Account) => formatDollars(sharesToDollars((await (await as(who)).balances()).shareUnits, await exchangeRate(pc, d.vToken)));
/** What a permission covers, as packages/core/test/chain.test.ts found it ("what a permission covers"). */
const COVERS = "It opens every sealed amount of your pool balance, from before the permission and until it ends: each balance, each payment sent or received, what you leave with, also while that waits in a round, and what a round pays you in shares. So also what the other side of a payment sent or got. This page shows your reader the balance only; with other software they can open the rest.";
const NOT_OPENED = "It does not open your private dollars, or a join while it waits. But your reader can work out what you joined with once it is paid out in shares, and what leaving paid you.";
/** Every transaction this page hands to the node. */
function countSends(page: Page) {
  const sent = { n: 0 };
  page.context().on("request", (r) => { if (isRpc(new URL(r.url())) && /eth_send/.test(r.postData() ?? "")) sent.n++; });
  return sent;
}
const openAs = async (page: Page, key: `0x${string}`, path = "/#/reader") => {
  await useTestKey(page, key);
  await page.goto(path);
};
const read = async (page: Page, owner: Address) => {
  await page.getByTestId("read-address").fill(owner);
  await page.getByTestId("read-button").click();
};

test.describe("a second reader, on the mock chain", () => {
  onLocalChain();

  test("a guest lets another guest read, who opens the balance, until it is stopped", async ({ page, context }) => {
    const guests = [1, 2].map((n) => {
      const { privateKey, account } = fresh();
      return { address: account.address, privateKey, label: `Guest ${n}` };
    });
    const [one, two] = guests.map((g) => privateKeyToAccount(g.privateKey)) as [Account, Account];
    await giveBalance(one, 100n);
    await context.route("**/guest-wallets.json", (route) => route.fulfill({ json: guests }));
    await page.setViewportSize({ width: 1366, height: 768 });

    // The way in is the table on the outsider's page, inside its fold.
    await page.goto(`/?guest=${one.address}#/wallet`);
    await expect(page.getByTestId("signer-address")).toHaveText(one.address);
    await page.evaluate(() => void (location.hash = "#/how"));
    await page.getByRole("link", { name: "What an outsider sees" }).click();
    await page.getByTestId("who-reads").locator("summary").click();
    await page.getByTestId("reader-page-link").click();

    // Everything it gives away stands above the button, in no fold, before anything is sent.
    const before = page.getByTestId("before-you-let");
    for (const said of [COVERS, NOT_OPENED, "The permission is public", "Stopping it does not undo what was read", "This is a guest wallet, and its key is published.", "This shows how it works and protects nothing."])
      await expect(before).toContainText(said);
    expect(await before.evaluate((e) => !e.closest("details"))).toBe(true);
    const button = page.getByTestId("let-read-button");
    expect((await before.boundingBox())!.y).toBeLessThan((await button.boundingBox())!.y);
    await expect(page.getByTestId("reader-address")).toHaveValue(two.address);
    await expect(page.getByTestId("permission")).toContainText("No permission from you to");
    await shot(page, "reader-before");

    await button.click();
    await expect(page.getByTestId("permission-ends")).toBeVisible();
    const p = await readPermission(pc, d, one.address, two.address);
    expect(p.active).toBe(true);
    expect(Math.abs(p.ends - Number((await pc.getBlock()).timestamp) - 7 * 86_400)).toBeLessThan(120);
    await expect(page.getByTestId("permission-ends")).toContainText(String(new Date(p.ends * 1000).getFullYear()));
    await shot(page, "reader-given");

    const [other] = await Promise.all([context.waitForEvent("page"), page.getByTestId("reader-link").click()]);
    await expect(other.getByTestId("read-address")).toHaveValue(one.address);
    await expect(other.getByText("You are")).toContainText("Guest 2");
    await expect(other.locator("form h2").first()).toHaveText("Read for somebody"); // what the link was for comes first
    await other.getByTestId("read-button").click();
    await expect(other.getByTestId("read-balance")).toHaveText(`${await worth(one)} U`);
    await shot(other, "reader-read");

    // A payment writes a new balance; the same permission opens that one too.
    await (await as(one)).pay(PAYER.address, 10n * DOLLAR);
    await other.getByTestId("read-button").click();
    await expect(other.getByTestId("read-balance")).toHaveText(`${await worth(one)} U`);

    await page.getByTestId("stop-reading").click();
    await expect(page.getByTestId("permission-done")).toHaveText("Stopped. What they read before, they still know.");
    await expect(page.getByTestId("permission")).toContainText("No permission from you to");
    await other.getByTestId("read-button").click();
    await expect(other.getByTestId("read-error")).toContainText("No permission from this wallet to yours is on");
    await expect(other.getByTestId("read-balance")).toHaveCount(0);
  });

  test("wrong addresses are refused before anything is sent, and nobody reads without a permission", async ({ page }) => {
    const { privateKey, account } = fresh();
    await gas(account.address);
    const sent = countSends(page);
    await openAs(page, privateKey);
    const [field, button, problem] = [page.getByTestId("reader-address"), page.getByTestId("let-read-button"), page.getByTestId("reader-address-wrong")];
    await expect(button).toBeDisabled();
    const typo = PAYER.address.replace(/[a-f]/, (c) => c.toUpperCase());
    for (const [text, said] of [["0x1234", "not a complete address"], [typo, "has a typo"], [account.address, "your own address"], [d.shares, "not a person's wallet"], [`0x${"0".repeat(40)}`, "not a person's wallet"], [`0x${"f".repeat(40)}`, "not a person's wallet"], [`0x${"0".repeat(39)}1`, "not a person's wallet"]] as const) {
      await field.fill(text);
      await expect(problem).toContainText(said);
      await expect(button).toBeDisabled();
    }
    await field.fill(PAYER.address);
    await expect(problem).toHaveCount(0);
    await expect(button).toBeEnabled();

    await page.getByTestId("read-address").fill(account.address);
    await expect(page.getByTestId("read-button")).toBeDisabled();
    await read(page, PAYER.address);
    await expect(page.getByTestId("read-error")).toContainText("Only its owner can give one.");
    expect(sent.n).toBe(0);
  });

  test("a wallet of one's own: one transaction to let read, one signature to read, and a refusal is said", async ({ browser, baseURL }) => {
    const [owner, reader] = [fresh(), fresh()];
    await gas(owner.account.address);
    const mine = await browser.newContext({ baseURL });
    const page = await mine.newPage();
    const askedOwner = await installInjectedWallet(page, owner.privateKey);
    await page.goto("/#/reader");
    await page.getByTestId("reader-address").fill(reader.account.address);
    await page.getByTestId("days-30").check();
    await expect(page.getByTestId("asks")).toHaveText("Your wallet will ask once: 1 transaction.");
    await expect(page.getByTestId("let-read-button")).toHaveText(`Let ${reader.account.address.slice(0, 6)}…${reader.account.address.slice(-4)} read for 30 days`);
    await page.getByTestId("let-read-button").click();
    await expect(page.getByTestId("permission-ends")).toBeVisible();
    expect(askedOwner).toMatchObject({ transactions: 1, signatures: 0 });
    const { ends } = await readPermission(pc, d, owner.account.address, reader.account.address);
    expect(Math.abs(ends - Number((await pc.getBlock()).timestamp) - 30 * 86_400)).toBeLessThan(120);
    expect(await page.getByTestId("reader-link").getAttribute("href")).toContain(`#/reader?of=${owner.account.address}`);

    const theirs = await browser.newContext({ baseURL });
    const second = await theirs.newPage();
    const askedReader = await installInjectedWallet(second, reader.privateKey);
    await second.goto(`/#/reader?of=${owner.account.address}`);
    // The reader has no test BNB at all, and needs none. An owner without a balance is said to have none, not "0.00".
    await second.getByTestId("read-button").click();
    await expect(second.getByTestId("read-result")).toContainText("has never had a balance in this pool.");
    await giveBalance(PAYER, 60n);
    await (await as(PAYER)).pay(owner.account.address, 25n * DOLLAR);
    askedReader.declines = true;
    await second.getByTestId("read-button").click();
    await expect(second.getByTestId("read-error")).toContainText("You declined it in your wallet.");
    askedReader.declines = false;
    await second.getByTestId("read-button").click();
    await expect(second.getByTestId("read-balance")).toHaveText("25.00 U");
    expect(askedReader).toMatchObject({ transactions: 0, signatures: 2 });
    await mine.close();
    await theirs.close();
  });

  test("a published guest key as the reader: said above the button, and it takes a second press", async ({ page, context }) => {
    const [guest, own, friend] = [fresh(), fresh(), fresh()];
    await gas(own.account.address);
    let answer = () => {};
    const held = new Promise<void>((done) => { answer = done; });
    await context.route("**/guest-wallets.json", async (route) => {
      await held;
      await route.fulfill({ json: [{ address: guest.account.address, privateKey: guest.privateKey, label: "Guest 1" }] });
    });
    const sent = countSends(page);
    await openAs(page, own.privateKey);
    const [field, button, warning] = [page.getByTestId("reader-address"), page.getByTestId("let-read-button"), page.getByTestId("reader-is-public")];
    // Until the published wallets are known, nothing can be given.
    await field.fill(guest.account.address);
    await expect(button).toBeDisabled();
    answer();
    await expect(warning).toHaveText("The key of your reader's wallet is published on this site. Letting it read lets everyone read.");
    expect(await warning.evaluate((e) => !e.closest("details"))).toBe(true);
    expect((await warning.boundingBox())!.y).toBeLessThan((await button.boundingBox())!.y);
    await button.click();
    await expect(button).toHaveText("Yes, let everyone read for 7 days");
    await page.waitForTimeout(1_000);
    expect(sent.n).toBe(0);
    // Another address or another length starts over, and a wallet nobody published needs one press.
    await page.getByTestId("days-30").check();
    await expect(button).not.toContainText("Yes");
    await field.fill(friend.account.address);
    await expect(warning).toHaveCount(0);
    await field.fill(guest.account.address.toLowerCase());
    await expect(warning).toBeVisible();
    // A double click or Enter twice is one decision: the second press counts only after a pause.
    await button.dblclick();
    await field.press("Enter");
    await field.press("Enter");
    await expect(button).toHaveText("Yes, let everyone read for 30 days");
    await page.waitForTimeout(1_500);
    expect(sent.n).toBe(0);
    await button.click();
    await expect(page.getByTestId("permission-ends")).toBeVisible();
    expect(sent.n).toBe(1);
  });

  test("the list of published wallets does not load: the warning stays, and without any answer nobody can be let in", async ({ page, context }) => {
    const own = fresh();
    await gas(own.account.address);
    const sent = countSends(page);
    const [field, button, warning, unknown] = ["reader-address", "let-read-button", "reader-is-public", "published-unknown"].map((id) => page.getByTestId(id)) as [Locator, Locator, Locator, Locator];
    const answers = { "503": { status: 503, body: "" }, "a web page": { status: 200, contentType: "text/html", body: "<html></html>" }, "no answer": null };
    await useTestKey(page, own.privateKey);
    for (const [what, answer] of Object.entries(answers)) {
      await context.unroute("**/guest-wallets.json");
      await context.route("**/guest-wallets.json", (route) => (answer ? route.fulfill(answer) : route.abort()));
      await page.goto("about:blank");
      await page.goto("/#/reader");
      await field.fill(guestWallets[0]!.address);
      if (answer) {
        await expect(warning, what).toBeVisible();
        await button.click();
        await expect(button, what).toHaveText("Yes, let everyone read for 7 days");
      } else {
        await expect(unknown, what).toHaveText("This page does not know whether that wallet's key is published on this site, so it lets nobody in. If this stays, reload the page.");
        await page.waitForTimeout(10_000); // after the last retry too
        await expect(button, what).toBeDisabled();
        await field.press("Enter");
      }
    }
    await page.waitForTimeout(1_000);
    expect(sent.n).toBe(0);
  });

  test("after a reload an own wallet still sees everyone it lets read, and can stop them", async ({ page }) => {
    const [own, a, b] = [fresh(), fresh(), fresh()];
    await gas(own.account.address);
    await openAs(page, own.privateKey);
    const lines = page.getByTestId("permission");
    for (const [i, who] of [a, b].entries()) {
      await page.getByTestId("reader-address").fill(who.account.address);
      await page.getByTestId("let-read-button").click();
      await expect(page.getByTestId("permission-ends")).toHaveCount(i + 1);
    }
    await page.reload();
    await expect(page.getByTestId("reader-address")).toHaveValue("");
    await expect(lines).toHaveCount(2);
    await expect(page.getByTestId("keep-address")).toHaveText("Only readers you let in from this browser are listed. For one you let in from somewhere else, type the address to see or stop it.");
    await shot(page, "reader-two");
    await page.locator(`[data-testid=permission][data-address="${a.account.address}"]`).getByTestId("stop-reading").click();
    await expect(page.getByTestId("permission-done")).toBeVisible();
    await expect(lines).toHaveCount(1);
    expect((await readPermission(pc, d, own.account.address, a.account.address)).active).toBe(false);
    expect((await readPermission(pc, d, own.account.address, b.account.address)).active).toBe(true);
    // No answer about one of them is not "nobody".
    await page.route(isRpc, (route) => route.abort());
    await page.reload();
    await expect(page.getByTestId("permission-unknown")).toHaveCount(2, { timeout: 60_000 });
  });

  test("a permission that ended, a wider one from elsewhere, and a failed read are each said as what they are", async ({ page }) => {
    const [owner, reader] = [fresh(), fresh()];
    for (const a of [owner, reader]) await gas(a.account.address);
    const wc = wallet(owner.account);
    await letRead({ pc, wc, d }, reader.account.address, 1 / 128); // 675 seconds
    await advance(700);
    await openAs(page, reader.privateKey, `/#/reader?of=${owner.account.address}`);
    await page.getByTestId("read-button").click();
    await expect(page.getByTestId("read-error")).toContainText("Their permission for you ended on");

    const everyContract = "0xffffffffffffffffffffffffffffffffffffffff";
    const abi = parseAbi(["function delegateForUserDecryption(address,address,uint64)"]);
    const { timestamp } = await pc.getBlock();
    await pc.waitForTransactionReceipt({ hash: await wc.writeContract({ address: zamaHardhat.aclContractAddress as Address, abi, functionName: "delegateForUserDecryption", args: [reader.account.address, everyContract, timestamp + 86_400n] }) });
    const mine = await page.context().newPage();
    await openAs(mine, owner.privateKey);
    await mine.getByTestId("reader-address").fill(reader.account.address);
    await expect(mine.getByTestId("permission")).toContainText("it ended on");
    await expect(mine.getByTestId("permission-everywhere")).toContainText("This page cannot stop it.");

    // No answer from the chain is never shown as "no permission".
    await mine.route(isRpc, (route) => route.abort());
    await mine.getByTestId("reader-address").fill(PAYER.address);
    await expect(mine.getByTestId("permission")).toHaveCount(0);
    await mine.getByTestId("let-read-button").click();
    await expect(mine.getByTestId("permission-error")).toContainText("lost its connection");
    await expect(mine.getByTestId("permission-done")).toHaveCount(0);
  });

  test("without a wallet it offers one, and it fits 1366 and 390 px", async ({ page }) => {
    await page.goto("/#/reader");
    await expect(page.getByTestId("wallet-connect")).toBeVisible();
    await expect(page.getByTestId("let-read-button")).toHaveCount(0);
    await page.getByTestId("wallet-throwaway").click();
    await page.getByTestId("reader-address").fill(PAYER.address);
    await expect(page.getByTestId("permission")).toBeVisible();
    for (const [width, height] of [[1366, 768], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}`).toBeLessThanOrEqual(0);
      await shot(page, `reader-${width}`);
    }
  });
});

test("a second reader: not offered in private mode, and the page says why", async ({ page }) => {
  test.skip(LOCAL, "the mock chain has no private mode");
  await page.route(/\/assets\/dist-[^/]+\.js$/, (route) => route.abort()); // no tunnel is needed for this sentence
  await page.goto("/?route=nym#/reader");
  await expect(page.getByTestId("reader-private")).toHaveText("Not while the private network is on: we have not tried a second reader through the mixnet.");
  await expect(page.getByTestId("let-read-button")).toHaveCount(0);
  await expect(page.getByTestId("wallet-connect")).toHaveCount(0);
});
