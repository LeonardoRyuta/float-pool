// /limits says what holds, and no more.
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { expect, test } from "../fixtures";
import { onLocalChain, shot } from "../local";

test.describe("limits", () => {
  onLocalChain();

  test("the limits do not promise that more members hide an amount from someone who knows the others", async ({ page }) => {
    await page.goto("/#/limits");
    const limits = page.getByTestId("limits-panel");
    await expect(limits).toContainText("The same holds in a round of any size for whoever knows every amount but one");
    await expect(limits).not.toContainText("With four or more members");
    await shot(page, "limits");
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
});
