// Beat A4 of the demo script, through the real page. How to run it: ./beat.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatDollars, readMember, readRoundTxs, txUrl } from "@float/core";
import { encodeAbiParameters, parseAbi, parseEventLogs } from "viem";
import { LOCAL } from "../../fixtures";
import { openRoundDetails } from "../../pages/round";
import { card, closeCard } from "../../pages/tx";
import { picture } from "../../pictures";
import { chain, expect, pool, ROOT, roundPanel, SLOW, test } from "../../stage";
import { goldenBeat, named, notChecked, readCard } from "./beat";

test.describe("golden path", () => {
  goldenBeat();

  test("A4 the settlement and Ben's leave on the explorer, and the technical details", async ({ golden }) => {
    const g = await golden.at("netted");
    const id = g.rounds.netted;
    const ana = await g.open("ana");
    await openRoundDetails(ana, id);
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

    await expect(round.locator("details.technical")).toHaveAttribute("open", ""); // the page of the details has it open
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
});
