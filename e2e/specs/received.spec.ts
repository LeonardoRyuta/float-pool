// What somebody sees who was paid.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test, useTestKey } from "../fixtures";
import { as, DOLLAR, giveBalance, HOUSE, onLocalChain, PAYER, visitor } from "../local";

test.describe("received", () => {
  onLocalChain();

  test("money from a house wallet is said to be a demo payment of ours", async ({ page }) => {
    await giveBalance(PAYER, 100n); // the house joins that round and is paid out with it
    const key = generatePrivateKey();
    await (await as(HOUSE[0])).pay(privateKeyToAccount(key).address, 4n * DOLLAR);
    await visitor(page, useTestKey, key);
    await page.getByTestId("show-balance").click();
    await expect(page.locator(".received")).toContainText("Received from House 1: 4.00 U: a demo payment from our wallet, so you can see what being paid looks like");
  });
});
