// Helpers for the specs that act on the local mock chain (`pnpm local`). Other people (house wallets, a payer, the keeper)
// are Hardhat's published development accounts driven through the core library; the member under test is a fresh key.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { abis, actions, getDeployment, readRound, registerDeployments, type Address, type CastInfo, type Deployment } from "@float/core";
import { createLocalZama } from "@float/core/local";
import { createPublicClient, createWalletClient, http, parseEther, toHex, type Account, type Hex, type PublicClient } from "viem";
import { generatePrivateKey, mnemonicToAccount, privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { expect, LOCAL, RPC, test, useTestKey } from "./fixtures";
import { roundPanel as panelOf } from "./pages/round";

export const pc = createPublicClient({ chain: hardhat, transport: http(RPC), pollingInterval: 100 }) as PublicClient;
export const dev = (i: number) => mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: i });
export const HOUSE = [dev(8), dev(9)] as const;
export const PAYER = dev(7);
export const DOLLAR = 1_000_000n;
const SHOTS = process.env.FLOAT_SHOTS_DIR;
export let d: Deployment;

/** Skips a file without the local chain; call it at the top of a describe block. */
export function onLocalChain() {
  test.skip(!LOCAL, "needs `pnpm local` and VITE_FLOAT_CHAIN=local");
  test.setTimeout(300_000);
  test.beforeAll(() => {
    registerDeployments(JSON.parse(readFileSync(new URL("../packages/core/deployments/31337.json", import.meta.url), "utf8")));
    d = getDeployment("main", 31337);
  });
}

export async function as(account: Account, on: Deployment = d) {
  const wc = createWalletClient({ account, chain: hardhat, transport: http(RPC), pollingInterval: 100 });
  const zama = await createLocalZama(wc, { rpcUrl: RPC });
  // The mock verifier rejects a permit newer than the latest block, so mine one before each user decryption.
  const userDecrypt: typeof zama.userDecrypt = async (handle, contract) => {
    await pc.request({ method: "evm_mine", params: [] } as never);
    return zama.userDecrypt(handle, contract);
  };
  return actions({ pc, wc, d: on, zama: { ...zama, userDecrypt } });
}
export const gas = (who: Address) => pc.request({ method: "hardhat_setBalance", params: [who, toHex(parseEther("1"))] } as never);
export const advance = async (seconds: number) => {
  await pc.request({ method: "evm_increaseTime", params: [seconds] } as never);
  await pc.request({ method: "evm_mine", params: [] } as never);
};
export const openRound = async () => readRound(pc, d, Number(await pc.readContract({ address: d.pool, abi: abis.pool, functionName: "currentRound" })));

export async function joinAs(account: Account, dollars: bigint, on: Deployment = d) {
  const a = await as(account, on);
  const held = (await pc.readContract({ address: d.underlying, abi: abis.erc20, functionName: "balanceOf", args: [account.address] })) as bigint;
  if (held < parseEther("1000")) await a.getTestDollars();
  await a.addToPool(dollars * DOLLAR);
}

/** Finishes whatever an earlier test left behind, so the open round has no members. */
export async function emptyRound() {
  const keeper = await as(PAYER);
  await keeper.finishRound().catch(() => []); // a leftover closed round
  let round = await openRound();
  if (!round.members.length) return;
  for (const account of [PAYER, ...HOUSE])
    if ((await openRound()).members.length < d.minMembers && !round.members.includes(account.address)) await joinAs(account, 25n);
  await keeper.finishRound();
  round = await openRound();
  if (round.members.length) throw new Error("the open round is not empty");
}

/** Two house joins of 60 and 40 in an otherwise empty round. */
export async function seatHouse() {
  await emptyRound();
  await joinAs(HOUSE[0], 60n);
  await joinAs(HOUSE[1], 40n);
}

/** Gives an account a pool balance without the page: a round with both house wallets, finished by the keeper. */
export async function giveBalance(account: Account, dollars: bigint) {
  await gas(account.address);
  await seatHouse();
  await joinAs(account, dollars);
  await (await as(PAYER)).finishRound();
}

export async function visitor(page: Page, signIn: (page: Page, key: Hex) => Promise<void> = useTestKey, key = generatePrivateKey(), more: Partial<CastInfo> = {}) {
  const account = privateKeyToAccount(key);
  await gas(account.address);
  await page.addInitScript(
    (cast) => sessionStorage.setItem("float.cast", cast),
    JSON.stringify({
      labels: {
        [HOUSE[0].address]: { label: "House 1", team: "house (ours)" },
        [HOUSE[1].address]: { label: "House 2", team: "house (ours)" },
        [PAYER.address]: { label: "Payer", team: "test wallet" },
        ...more.labels,
      },
      disclosed: more.disclosed ?? {},
    }),
  );
  await signIn(page, key);
  await page.goto("/#/app");
  await expect(page.getByTestId("signer-address")).toHaveText(account.address);
  return account;
}

export const shot = async (page: Page, name: string, target?: Locator) => {
  if (!SHOTS) return;
  if (target) await target.screenshot({ path: join(SHOTS, `${name}.png`) });
  else await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
};

/** One form is open at a time. */
export const tab = (page: Page, name: "add" | "pay" | "leave") => page.getByTestId(`tab-${name}`).click();
/** The list of what this browser sent is folded away. */
export async function openHistory(page: Page) {
  const fold = page.getByTestId("history");
  await expect(fold).toBeVisible();
  if (!(await fold.evaluate((e) => (e as HTMLDetailsElement).open))) await fold.locator(":scope > summary").click();
}

export async function addToPool(page: Page, amount: string) {
  await tab(page, "add");
  await expect(page.getByTestId("get-test-dollars").or(page.getByTestId("add-to-pool-amount")).first()).toBeVisible();
  if (await page.getByTestId("get-test-dollars").isVisible()) {
    await page.getByTestId("get-test-dollars").click();
    await expect(page.getByTestId("bal-public-dollars")).toHaveText("1000.00");
  }
  await page.getByTestId("add-to-pool-amount").fill(amount);
  await page.getByTestId("add-to-pool").click();
  await expect(ownRow(page)).toContainText(`Your ${amount} in`);
}

/** Your amount in the round that is open or waiting; an earlier settled round may be on screen below it. */
export const ownRow = (page: Page) => page.locator(".round").first().getByTestId("own-pending");
/** Presses the button that finishes the open round, on /app or on the round's own page ("Close the round"), and waits until the round is settled and everyone in it is paid. */
export async function finish(page: Page) {
  const { id } = await openRound();
  await page.getByTestId("finish-round").or(page.locator('.round-page [data-testid="close-round"]')).first().click();
  await expect(panelOf(page, id).getByTestId("round-state")).toHaveText("settled");
  await expect(page.getByTestId("finish-round")).toHaveCount(0);
  await expect(page.getByTestId("pending-state")).toHaveCount(0);
}

/** Sentences that were on screen once and are not true. contracts/LIMITS.md says why. */
export async function noFalseClaims(page: Page) {
  const text = (await page.locator("body").innerText()).toLowerCase();
  for (const claim of ["only you can", "never decrypted", "nobody. the pool", "outsiders cannot"]) expect(text).not.toContain(claim);
}
export { panelOf };
