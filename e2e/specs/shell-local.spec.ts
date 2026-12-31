// Local mock chain only (`pnpm local` running, VITE_FLOAT_CHAIN=local): the shell against a real round made with the
// core actions, so member rows, the settlement card and "Show mine" come from real transactions and decryptions.
import { readFileSync } from "node:fs";
import { abis, actions, formatDollars, getDeployment, readRound, registerDeployments } from "@float/core";
import { createLocalZama } from "@float/core/local";
import { createPublicClient, createWalletClient, http, toHex, type PublicClient } from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, LOCAL, RPC, test, useTestKey } from "../fixtures";
import { lookOutside } from "../pages/outside";
import { openRoundDetails } from "../pages/round";

test.skip(!LOCAL, "needs `pnpm local` and VITE_FLOAT_CHAIN=local");

/** Hardhat's published development accounts: they exist only on the local chain. */
const account = (i: number) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: i });

test("shell local: a real round shows in the panels and the settlement card", async ({ page }) => {
  registerDeployments(JSON.parse(readFileSync(new URL("../../packages/core/deployments/31337.json", import.meta.url), "utf8")));
  const d = getDeployment("main", 31337);
  const pc = createPublicClient({ chain: hardhat, transport: http(RPC), pollingInterval: 100 }) as PublicClient;
  const member = async (i: number) => {
    const wc = createWalletClient({ account: account(i), chain: hardhat, transport: http(RPC), pollingInterval: 100 });
    const zama = await createLocalZama(wc, { rpcUrl: RPC });
    // The mock verifier rejects a permit newer than the latest block, so mine one before each user decryption.
    const userDecrypt: typeof zama.userDecrypt = async (handle, contract) => {
      await pc.request({ method: "evm_mine", params: [] } as never);
      return zama.userDecrypt(handle, contract);
    };
    return actions({ pc, wc, d, zama: { ...zama, userDecrypt } });
  };
  const [ana, cy, dee] = await Promise.all([member(1), member(2), member(3)]);
  await ana.addToPool(200_000_000n);
  await cy.addToPool(100_000_000n);
  await dee.addToPool(50_000_000n);
  await ana.close();
  const id = Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" })) - 1;
  await ana.settle(id, await ana.decryptNet(id));
  for (const i of [1, 2, 3]) await ana.claim(id, account(i).address);
  // A second round left open with one pending join, for the member's own opened row.
  await cy.join(25_000_000n);

  await useTestKey(page, toHex(account(2).getHdKey().privateKey!));
  await page.goto(`/?capture=1#/round/${id + 1}/details`);
  await lookOutside(page, () => expect(page.getByTestId("outsider-public")).toContainText("into Venus"));
  const open = page.locator(".round").first();
  await open.getByRole("button", { name: "Show mine" }).click();
  await expect(open.getByTestId("own-pending")).toContainText(`Your ${formatDollars(25_000_000n)} in`);
  await page.screenshot({ path: test.info().outputPath("round-local.png") });

  await openRoundDetails(page, id);
  const settled = page.locator(".round").first();
  await expect(settled.getByTestId("member-row")).toHaveCount(3);
  await settled.getByRole("button", { name: /Sent to Venus/ }).click();
  const card = page.getByTestId("explorer-card");
  await expect(card.getByTestId("explorer-venus-row")).toContainText(`Venus: ${formatDollars((await readRound(pc, d, id)).netSupply!)} U supplied`);
  await expect(card.getByTestId("explorer-internal")).toHaveText("3 internal moves");
  await page.screenshot({ path: test.info().outputPath("card-local.png") });
});
