// The video golden path, beats A1 to A9 of the demo script, through the real page.
//   once            VITE_FLOAT_CHAIN=local pnpm e2e --grep "A[1-9]"
//   three times     VITE_FLOAT_CHAIN=local pnpm e2e --grep "A[1-9]" --repeat-each 3
// Each beat can also run alone: e2e/stage.ts brings the cast to where the beat starts. What only the testnet can show
// (BscScan, recorded runs, interest) is asserted there and named in a "not checked here" note on the mock chain.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { abis, formatDollars, readMember, readPool, readPublicFacts, readRound, readRoundTxs, txUrl } from "@float/core";
import { encodeAbiParameters, parseAbi, parseEventLogs } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { HEADLINE, LEAVING_NEEDS, SUBHEAD, TRUST_LINE } from "../../web/src/app/copy";
import { LOCAL } from "../fixtures";
import { as, noFalseClaims, openHistory, tab } from "../local";
import {
  chain, expect, keyOf, nettedRound, onEitherChain, openBalance, payBen, pendingSeen, pool, recordEncryption, recordSettlement, ROOT, roundPanel, script, SLOW, test,
} from "../stage";
import { picture } from "../pictures";
import { record } from "../timings";

const CHOSEN = "amounts we chose (not readable on chain)";
const BANNED = /unlinkable|anonymous|untraceable|production-ready/i;
const card = (page: Page) => page.getByTestId("explorer-card");
const closeCard = (page: Page) => card(page).getByRole("button", { name: "Close", exact: true }).click();
/** As the page shortens an address. */
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const cents = (text: string) => parseFloat(/(\d+\.\d\d)/.exec(text)![1]!);

/** The rows about one of the cast, by the whole of our label: as text, "Cy" is also inside an address like "…1c2cyou". */
const named = (rows: Locator, name: string) => rows.filter({ has: rows.page().locator(".who > strong", { hasText: new RegExp(`^${name}$`) }) });
/** Said out loud in the report, so that a green local run is not read as more than it is. */
function notChecked(what: string) {
  test.info().annotations.push({ type: "not checked on the mock chain", description: what });
  console.log(`      not checked on the mock chain: ${what}`);
}
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
async function readCard(page: Page, open: Locator) {
  await open.click();
  await expect(card(page).locator(".rows .row").first()).toBeVisible(SLOW);
}

test.describe("golden path", () => {
  onEitherChain();
  test.use({ actionTimeout: 60_000 });
  test.afterEach(({}, info) => {
    const beat = /^A\d/.exec(info.title)?.[0];
    if (beat && info.status !== "skipped" && info.expectedStatus !== "failed") record(`beat ${beat}, whole test`, info.duration / 1000, info.status === "passed");
  });

  test("A1 the same amount, paid in public and in Float", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("headline")).toHaveText(HEADLINE);
    await expect(page.getByTestId("subhead")).toHaveText(SUBHEAD);
    await expect(page.getByTestId("trust-line")).toHaveText(TRUST_LINE);
    for (const id of ["headline", "trust-line"])
      expect(await page.getByTestId(id).evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight), `${id} is above the fold`).toBe(true);

    // The two cards have the same parts, and only the public one shows a figure.
    const [plain, float] = [page.getByTestId("plain-card"), page.getByTestId("float-card")];
    const shape = (l: Locator) => l.evaluate((e) => [...e.children].map((c) => `${c.tagName}.${c.className}`));
    expect(await shape(plain)).toEqual(await shape(float));
    await expect(plain.locator(".pay-figure")).toHaveText("80.00 U");
    await expect(plain).toContainText("Anyone can read this.");
    await expect(plain).not.toContainText(/earning/i);
    await expect(float.getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await expect(float).toContainText(LOCAL ? "sealed. Still on Venus." : "Ana paid Ben: sealed. The money stayed in Venus.");
    // First the replay, second "Try it". While no round is recorded the replay button comes last, says so and is disabled.
    const choices = page.locator(".cta").locator("a, button");
    await expect(choices).toHaveText(LOCAL ? ["Try it", "No real rounds on the mock chain"] : ["Watch a real round (no wallet)", "Try it"]);
    if (LOCAL) await expect(choices.last()).toBeDisabled();
    if (!LOCAL) {
      await expect(page.getByTestId("net-line")).toBeVisible(SLOW);
      await expect(page.getByTestId("live-numbers")).toContainText(/\d+\.\d{2}% a year.*\d+\.\d{2} U/, SLOW);
      await expect(plain.locator(".pay-figure")).toHaveText("80.00 U");
    }
    await picture(page, "A1", "home", "Opens the site", [page.getByTestId("headline"), plain, float, ...(LOCAL ? [] : [page.getByTestId("net-line"), page.getByTestId("live-numbers")])]);
    await expect(page.getByTestId("user-quote").first().getByRole("link")).toHaveAttribute("href", /news\.ycombinator\.com/);

    if (LOCAL) {
      // No recorded run exists for a mock chain, and the page has to say so instead of showing one.
      await expect(plain).toContainText("An example, not a recorded payment.");
      await expect(page.getByTestId("net-line")).toHaveCount(0);
      return notChecked("the public payment's explorer card, and the 300 / 80 / 220 line: both come from recorded testnet runs");
    }
    await expect(plain).toContainText("Plain Co. paid");
    await expect(page.getByTestId("net-line")).toContainText("four test wallets of ours in one round. Three put in 300.00 U, one took out 80.00");
    await expect(page.getByTestId("net-line-label")).toContainText("(amounts we chose, not readable on chain)");
    await readCard(page, plain.getByRole("button", { name: "What the explorer shows" }));
    await expect(card(page)).toContainText("Plain Co.");
    await expect(card(page)).toContainText("Plain Ben");
    await expect(card(page)).toContainText("80.00 U");
    await picture(page, "A1", "public-payment-card", "Presses What the explorer shows on the public payment", [card(page)]);
    await expect(page.getByTestId("explorer-open-bscscan")).toHaveAttribute("href", /testnet\.bscscan\.com\/tx\/0x[0-9a-f]{64}$/);
    await closeCard(page);
    // The sealed card opens the recorded payment it names, not any other recorded payment.
    await readCard(page, float.getByRole("button", { name: "What the explorer shows" }));
    await picture(page, "A1", "sealed-payment-card", "Presses What the explorer shows on the payment in Float", [card(page)]);
    await expect(card(page)).toContainText("Ana");
    await expect(card(page)).toContainText("Ben");
    await expect(card(page).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await closeCard(page);
    await readCard(page, page.getByTestId("net-line").getByRole("button"));
    await expect(page.getByTestId("explorer-venus-row")).toContainText("220.00 U supplied");
    await picture(page, "A1", "netted-card", "Presses the 220.00 in the proof line", [card(page)]);
    const settled = JSON.parse(readFileSync(join(ROOT, "evidence/runs/netted-07.json"), "utf8")).rounds[0].settleTx;
    await expect(page.getByTestId("net-line-tx")).toHaveAttribute("href", txUrl(settled));
    await expect(page.locator("main")).not.toContainText(/example|illustration|mock/i);
  });

  test("A2 Ana pays Ben 80 and his phone reads it", async ({ golden }) => {
    const g = await golden.at("staged");
    const ana = await g.open("ana");
    expect(await openBalance(ana)).toBeCloseTo(120, 1);
    const { clicked, sent } = await payBen(g, ana);
    const seen = await pendingSeen(ana);
    expect(seen).toContain("Encrypting on your device");
    expect(seen).toContain("Sending");
    await readCard(ana, ana.locator("p.done", { has: ana.getByTestId("sent-amount") }).getByRole("button"));
    await expect(card(ana)).toContainText("Ana");
    await expect(card(ana)).toContainText("Ben");
    await expect(card(ana).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await picture(ana, "A2", "payment-card", "Ana pays Ben 80 and opens the receipt", [card(ana)]);
    await expect(card(ana)).not.toContainText("80.00"); // the amount; a bare "80" also matches block 180 or 680

    const phone = await g.open("ben", true);
    await phone.getByTestId("show-balance").click();
    await expect(phone.getByTestId("received-amount")).toHaveText("Received from Ana: 80.00 U", SLOW);
    const readable = Date.now();
    expect(await openBalance(phone)).toBeCloseTo(80, 1);
    await expect(phone.getByTestId("earning")).toContainText(LOCAL ? "a mock Venus market that pays no interest" : "grows at Venus's rate");
    await noSidewaysScroll(phone);
    await picture(phone, "A2", "ben-phone", "Ben, on his phone, presses Show my balance", [phone.getByTestId("bal-total"), phone.getByTestId("received-amount"), phone.getByTestId("earning")]);
    // Ben did not send that transaction and never put anything in, and still has its card.
    await readCard(phone, phone.locator(".received").getByRole("button"));
    await expect(card(phone).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    expect((await readPublicFacts(chain, pool(), g.address("ben"))).madePrivate).toBe(0n);
    record("Ana clicks Pay to payment sent", (sent - clicked) / 1000);
    record("payment sent to readable on Ben's phone", (readable - sent) / 1000);
  });

  test("A3 300 in, 80 out, and Venus sees 220", async ({ golden }) => {
    const g = await golden.at("paid");
    const id = g.rounds.netted;
    const [ana, ben] = [await g.open("ana"), await g.open("ben", true)];
    await expect(roundPanel(ana, id).getByTestId("round-members")).toContainText("2 of 3 members");
    const pressed = Date.now();
    await nettedRound(g, ana, ben);
    record("Ben leaves to everyone in the netted round is paid out", (Date.now() - pressed) / 1000);

    const round = roundPanel(ana, id);
    await expect(round.getByTestId("member-row")).toHaveCount(4);
    await expect(round.getByTestId("member-row").getByTestId("sealed-amount")).toHaveCount(4);
    await expect(round.locator(".stepper li.done")).toHaveCount(4);
    for (const step of ["Closed", "Working out the difference", "Sent to Venus"]) await expect(round.locator(".stepper")).toContainText(step);
    const lines = round.getByTestId("round-lines").locator("li");
    await expect(lines.nth(0)).toHaveText("Join total: sealed. The pool never publishes it.");
    await expect(lines.nth(1)).toHaveText("Exit total: sealed. The pool never publishes it.");
    await expect(lines.nth(2)).toHaveText(LOCAL ? "Net 220.00 U into Venus: opened by the mock that stands in for Zama's key network." : "Net 220.00 U into Venus: decrypted by Zama's key network, checked on chain.");
    const caption = round.getByTestId("moved-vs-seen");
    await expect(caption).toContainText("300 in, 80 out, both sealed", SLOW);
    await expect(caption).toContainText("Only 220 was made public.");
    await expect(caption.getByTestId("disclosed-label")).toContainText(`${CHOSEN}; 2 of 4 read by this browser's own wallets`);
    await expect(ana.locator("body")).not.toContainText("moved between");

    // The keeper sent it; the card is there all the same.
    await readCard(ana, round.getByRole("button", { name: /^Sent to Venus/ }));
    await expect(ana.getByTestId("explorer-venus-row")).toHaveCount(1);
    await expect(ana.getByTestId("explorer-venus-row")).toContainText("Venus: 220.00 U supplied");
    await picture(ana, "A3", "settlement-card", "Ana opens the settlement's receipt", [card(ana)]);

    const { netSupply } = await readRound(chain, pool(), id);
    expect(Math.abs(Number(netSupply! - 220_000_000n))).toBeLessThanOrEqual(50_000);
    await recordSettlement(id);
    await recordEncryption(ana);
    await recordEncryption(ben);
    await picture(ana, "A3", "netted-round", "Ben leaves with 80, Ana joins with 200, the keeper closes and settles", [round.getByTestId("round-lines"), caption]);

    const stranger = await g.stranger();
    await expect(roundPanel(stranger, id).getByTestId("round-net")).toContainText("Net 220.00 U into Venus", SLOW);
    await stranger.waitForTimeout(LOCAL ? 3_000 : 15_000);
    await expect(stranger.getByTestId("moved-vs-seen")).toHaveCount(0);
    await stranger.context().close();
  });

  test("A4 the settlement and Ben's leave on the explorer, and the technical details", async ({ golden }) => {
    const g = await golden.at("netted");
    const id = g.rounds.netted;
    const ana = await g.open("ana");
    const round = roundPanel(ana, id);
    const settleTx = (await readRoundTxs(chain, pool(), id)).settleTx!;
    await readCard(ana, round.getByRole("button", { name: /^Sent to Venus/ }));
    if (LOCAL) {
      await expect(card(ana)).toContainText("There is no block explorer for it.");
      notChecked("the BscScan page of the settlement");
    } else await expect(ana.getByTestId("explorer-open-bscscan")).toHaveAttribute("href", txUrl(settleTx));
    await closeCard(ana);
    // The same receipt as BscScan would show: one transfer of test dollars into the Venus market.
    const transfers = parseEventLogs({ abi: parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]), logs: (await chain.getTransactionReceipt({ hash: settleTx })).logs })
      .filter((l) => l.address.toLowerCase() === pool().underlying.toLowerCase() && l.args.to.toLowerCase() === pool().vToken.toLowerCase());
    expect(transfers.map((l) => formatDollars(l.args.value / 10n ** 12n))).toEqual(["220.00"]);

    const row = named(round.getByTestId("member-row"), "Ben");
    await expect(row.getByRole("button", { name: "Receipt" })).toBeEnabled(SLOW);
    await readCard(ana, row.getByRole("button", { name: "Receipt" }));
    await picture(ana, "A4", "ben-leave-card", "Ana opens the receipt of Ben's leave", [card(ana)]);
    await expect(card(ana).getByTestId("sealed-amount")).toHaveAttribute("data-state", "sealed");
    await expect(card(ana)).not.toContainText("80.00"); // the amount; a bare "80" also matches block 180 or 680
    await closeCard(ana);
    const { actionTx } = await readMember(chain, pool(), id, g.address("ben"));
    const { input } = await chain.getTransaction({ hash: actionTx! });
    for (const amount of [80n, 80_000_000n, 80n * 10n ** 18n])
      expect(input, `Ben's amount as ${amount}`).not.toContain(encodeAbiParameters([{ type: "uint256" }], [amount]).slice(2));

    await round.locator("details.technical summary").click();
    const proof = round.getByTestId("seal-proof");
    await expect(proof).toContainText(/Join total 0x\S+: not publicly decryptable, readable only by the pool contract/, SLOW);
    await expect(proof).toContainText(/Exit total 0x\S+: not publicly decryptable, readable only by the pool contract/);
    await expect(proof).toContainText("Net: publicly decryptable, on purpose.");
    await expect(proof).toContainText(/checked on chain at \d\d:\d\d:\d\d/);
    await picture(ana, "A4", "technical-details", "Ana opens Technical details", [proof, round.getByTestId("delta-table")]);
    const rows = round.getByTestId("delta-table").locator("tr");
    await expect(rows).toHaveCount(5);
    for (const [i, name] of ["Zama's confidential vault", "OpenZeppelin's batcher", "GhostLend", "Lattice", "Float"].entries()) await expect(rows.nth(i)).toContainText(name);
    // The links point at the functions that do it.
    const source = readFileSync(join(ROOT, "contracts/src/FloatPool.sol"), "utf8").split("\n");
    const body = (name: string) => {
      const from = source.findIndex((l) => l.includes(`function ${name}(`));
      return source.slice(from, source.findIndex((l, i) => i > from && /^ {4}\}/.test(l))).join("\n");
    };
    for (const name of ["close", "settle"]) {
      const href = await round.getByRole("link", { name: `${name}()` }).getAttribute("href");
      expect(source[Number(/FloatPool\.sol#L(\d+)$/.exec(href!)![1]) - 1]).toContain(`function ${name}(`);
    }
    // The feature list says close() contains FHE.select. It does that through its helper _net().
    expect(body("close")).toContain("_net(");
    expect(body("_net")).toContain("FHE.select");
    expect(body("settle")).toContain("FHE.checkSignatures");
  });

  test("A5 Dee leaves alone: the round is held", async ({ golden }) => {
    const g = await golden.at("netted");
    const dee = await g.open("dee");
    const before = await openBalance(dee);
    const current = () => chain.readContract({ address: pool().pool, abi: abis.pool, functionName: "currentRound" });
    const open = await current();
    const nonce = () => chain.getTransactionCount({ address: g.address("dee") });
    const sent = await nonce();
    await tab(dee, "leave");
    await dee.getByTestId("leave-all").click();
    await expect(dee.getByTestId("leaving")).toBeVisible(SLOW);
    await dee.getByTestId("close-round").first().click();
    const held = dee.getByTestId("round-held");
    await expect(held).toContainText("Round held. 1 of 3 members.", SLOW);
    await expect(held).toContainText("Closing now would publish Dee's amount.");
    await expect(held).toContainText(`You never need other members to get your money. With others your amount stays sealed; alone it is public. ${LEAVING_NEEDS}`);
    await expect(held.getByTestId("take-back")).toHaveText("Take it back");
    await expect(held.getByTestId("leave-public")).toHaveText("Leave now, in public");
    await picture(dee, "A5", "round-held", "Dee leaves alone and presses Close round", [held]);
    expect(await current(), "no close transaction").toBe(open);
    expect(await nonce(), "only the leave was sent").toBe(sent + 1);
    await held.getByTestId("take-back").click();
    await expect(held).toHaveCount(0, SLOW);
    await expect.poll(async () => (await readRound(chain, pool(), Number(open))).members.length, SLOW).toBe(0);
    await expect(dee.getByTestId("bal-pool")).toHaveText(`${before.toFixed(2)} U`, SLOW);
    await dee.getByTestId("limits-link").click();
    await expect(dee.getByTestId("limits-panel")).toContainText("whoever controls two seats in a round of three can work out the third amount, and on this site two house wallets are ours");
    await noFalseClaims(dee);
    await dee.goBack();
    if (LOCAL) return notChecked("the inset with Eli's recorded public exit");
    await dee.goto("/#/replay/publicexit-01");
    await expect(dee.locator("main")).toContainText("140.00", SLOW);
  });

  test("A6 what an outsider sees matches the chain", async ({ golden }) => {
    const g = await golden.at("netted");
    const { staged, netted } = g.rounds;
    const ana = await g.open("ana");
    expect(await openBalance(ana)).toBeCloseTo(239.99, 1);
    expect(Math.abs((await openBalance(ana)) - 239.99)).toBeLessThanOrEqual(LOCAL ? 0.0101 : 0.05); // on chain 97 it also earns
    await expect(ana.locator(".balance")).toContainText("so a balance can be a cent or so short");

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
    await picture(ana, "A6", "outsider", "Ana reads her balance beside what an outsider sees", [ana.getByTestId("bal-pool"), open.locator(".nets"), ana.getByTestId("outsider-hidden"), worked]);
    const table = ana.getByTestId("decrypt-table").locator("tr");
    expect(await table.count()).toBeGreaterThanOrEqual(4);
    await expect(table.filter({ hasText: "A second reader" })).toContainText("A wallet you give a permission to and, for a payment, one that the other side gave a permission to.");
  });

  test("A7 the aged position", async ({ golden }) => {
    const g = await golden.at("netted");
    const fay = await g.open("fay");
    const now = await openBalance(fay);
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

  test("A8 Ben takes out 30, not 80, and Ana keeps her own list", async ({ golden }) => {
    const g = await golden.at("netted");
    const ben = g.address("ben");
    const phone = await g.open("ben", true);
    const publicBefore = (await readPublicFacts(chain, pool(), ben)).publicDollars;
    await phone.getByTestId("cash-out").click();
    await phone.getByTestId("cash-out-amount").fill("80");
    const warning = phone.getByTestId("reveal-warning");
    await expect(warning).toContainText("everything here was paid to you", SLOW);
    await expect(warning).toContainText("Take out part instead.");
    await picture(phone, "A8", "cash-out-warning", "Ben presses Cash out and types 80, everything he was paid", [phone.getByTestId("cash-out-warning"), warning]);
    await phone.getByTestId("cash-out-amount").fill("30");
    await expect(warning).toHaveCount(0);
    await expect(phone.getByTestId("cash-out-warning")).toHaveText("Anyone will see 30.00 U arrive at your address.");
    const from = Date.now();
    await phone.getByTestId("cash-out-confirm").click();
    await expect(phone.getByTestId("cashed-out")).toContainText("30.00 U arrived at your address, in public.", SLOW);
    record("cash-out, both steps", (Date.now() - from) / 1000);
    expect(await pendingSeen(phone)).toMatch(/Step 1 of 2.*Step 2 of 2/s);
    expect((await readPublicFacts(chain, pool(), ben)).publicDollars - publicBefore).toBe(30_000_000n);
    await expect(phone.getByTestId("bal-private-dollars")).toHaveText(/^(49\.9\d|50\.00)$/, SLOW);
    await picture(phone, "A8", "cashed-out", "Ben takes out 30 instead", [phone.getByTestId("cashed-out"), phone.getByTestId("bal-total"), phone.locator(".split")]);
    await noSidewaysScroll(phone);
    await openHistory(phone);
    await readCard(phone, phone.getByTestId("activity-row").filter({ hasText: "Cashed out" }).getByRole("button"));
    await expect(card(phone)).toContainText("Ben");
    await expect(card(phone)).toContainText("30.00 U");
    await expect(card(phone)).not.toContainText("80.00"); // the amount; a bare "80" also matches block 180 or 680
    await closeCard(phone);

    // Everyone else: 30 at least, and no 80 beside Ben's address.
    const stranger = await g.stranger();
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

  test("A9 if something fails, the limits, and the replay link", async ({ page }) => {
    await page.goto("/#/app");
    await page.getByTestId("limits-link").click();
    const fails = page.getByTestId("if-fails");
    await expect(fails.locator("li")).toHaveCount(4);
    for (const [i, line] of [/Venus refuses/, /Zama's network never answers/, /rate.*fixed when the round closes.*favours the pool as a whole/, /No owner, no upgrade.*no special rights/].entries())
      await expect(fails.locator("li").nth(i)).toContainText(line);
    // Each line has something behind it: a test or a contract of this repository, or a recorded run.
    const hrefs = await fails.getByRole("link").evaluateAll((all) => all.map((a) => a.getAttribute("href")!));
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    for (const href of hrefs) {
      const file = /\/blob\/main\/(.+)$/.exec(href)?.[1];
      expect(file ? existsSync(join(ROOT, file)) : /^#\/replay\/rescue|repo\.sourcify\.dev/.test(href), href).toBe(true);
    }
    const limits = page.getByTestId("limits-panel");
    for (const sentence of [
      /Testnet only/, /Every wallet with a name on this site is ours/, /pool total and each round's net are public/, /Addresses are public/,
      /Making dollars private or public shows that amount/, /With one team in the pool, the total is that team's cash/, /Zama says its BNB mainnet is planned for Q1 2027, so this cannot hold real money yet/,
      /not audited/, /three addresses, not three independent people/, /two house wallets are ours/, /Cashing out everything you were paid shows what you were paid/,
      /If Zama's network stops/, /Everyone needs a little BNB for fees/, /Venus's own risks apply/,
    ]) await expect(limits.locator("li").filter({ hasText: sentence })).not.toHaveCount(0);
    expect(await page.locator("body").innerText()).not.toMatch(BANNED);
    const proof = page.getByTestId("proof-links");
    await expect(proof.getByRole("link").first()).toHaveAttribute("href", /actions\/workflows\/ci\.yml$/);
    await expect(proof).toContainText("README");
    if (!LOCAL) await expect(proof).toContainText("Verified source on Sourcify");
    await picture(page, "A9", "limits", "Opens All limits", [fails, limits.locator(":scope > ul"), proof]);
    if (LOCAL) {
      // Nothing is recorded, so nothing leads there, and the page itself says why it is empty.
      await expect(limits.locator('a[href="#/replay"]')).toHaveCount(0);
      await page.goto("/#/replay");
      await expect(page.getByTestId("replay-empty")).toContainText("nothing to replay");
      notChecked("ticks in a recorded run, the rescue run and the verified source: none exists before the testnet deployment");
    } else {
      await limits.locator('a[href="#/replay"]').click();
      await expect(page.getByTestId("replay-run").first()).toBeVisible();
    }
  });

  test("A9 the proof links include the privacy page", async ({ page }) => {
    await page.goto("/#/limits");
    const link = page.getByTestId("proof-links").getByTestId("privacy-link");
    await expect(link).toContainText("Privacy: who can read what");
    const file = /\/blob\/main\/(.+)$/.exec((await link.getAttribute("href"))!)![1]!;
    expect(file).toBe("docs/PRIVACY.md");
    expect(readFileSync(join(ROOT, file), "utf8")).toContain("## What can be worked out");
  });
});
