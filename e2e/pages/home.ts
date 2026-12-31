// The first page.
import type { Page } from "@playwright/test";
import { isRpc } from "../fixtures";

export const payment = (page: Page) => page.getByTestId("recorded-payment");
/** The page of the recorded payment, by its short hash. */
export const openPayment = (page: Page) => payment(page).getByTestId("tx-line").getByRole("link").first().click();
export const readAs = (page: Page, who: string) => payment(page).getByRole("button", { name: who, exact: true }).click();

/** Every `.home-name` and heading that breaks over two lines, and every pair of the page's blocks that lie on each other. */
export const layoutFaults = (page: Page, blocks: string) =>
  page.evaluate((selector) => {
    const faults: string[] = [];
    for (const name of document.querySelectorAll(".home-name, .how-contracts li > span, .viewer-name"))
      if (name.checkVisibility() && name.getClientRects().length > 1) faults.push(`breaks: ${name.textContent}`);
    const seen = [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility()).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width && r.height);
    for (const [i, a] of seen.entries())
      for (const b of seen.slice(i + 1))
        if (!a.e.contains(b.e) && !b.e.contains(a.e) && Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 1)
          faults.push(`overlap: "${a.e.textContent!.slice(0, 30)}" and "${b.e.textContent!.slice(0, 30)}"`);
    return faults;
  }, blocks);

/** A run of two payments of one amount, as the recorded ones, invented here: `runs` for sessionStorage["float.fixtureRuns"]. */
export const PAID = `0x${"5a".repeat(32)}`;
export function paymentFixture(deployment: object) {
  const at = "2026-12-26T14:00:00.000Z";
  const step = (kind: string, actor: string, to: string, tx: string, more: object) => ({ kind, actor, tx, at, expectStatus: "success", public: { to }, ...more });
  return [{
    name: "payment-fixture", deployment, startedAt: at, wallets: [], rounds: [],
    steps: [
      step("plainPay", "Plain Co.", "Plain Ben", `0x${"5b".repeat(32)}`, { public: { to: "Plain Ben", paidDollarUnits: "80000000" } }),
      step("pay", "Ana", "Ben", PAID, { disclosedByUs: { payDollarUnits: "80000000" } }),
    ],
  }];
}
/** Answers the receipt of the invented payment, in the block given; every other call goes to the node. */
export async function stubPayment(page: Page, block: number) {
  await page.route(isRpc, async (route) => {
    const body = route.request().postDataJSON();
    if (body?.method !== "eth_getTransactionReceipt" || body.params[0] !== PAID) return route.continue();
    const hex = `0x${block.toString(16)}`;
    return route.fulfill({ json: { jsonrpc: "2.0", id: body.id, result: {
      transactionHash: PAID, transactionIndex: "0x0", blockHash: `0x${"11".repeat(32)}`, blockNumber: hex, status: "0x1", type: "0x0", from: `0x${"1".repeat(40)}`,
      to: `0x${"2".repeat(40)}`, contractAddress: null, logsBloom: `0x${"0".repeat(512)}`, gasUsed: "0x1", cumulativeGasUsed: "0x1", effectiveGasPrice: "0x1", logs: [],
    } } });
  });
}
