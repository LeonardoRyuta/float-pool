// /app, the way in: without a wallet the ways to choose one, with one it leads on to the page for its first task.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";
import { account } from "./frame";

/** To another page of the app without loading it again: the wallet, and what it has opened, stay. */
export const go = (page: Page, hash: string) => page.evaluate((h) => void (location.hash = h), hash);
/** This wallet is in use, and the way in has led on. */
export async function signedIn(page: Page, address: string) {
  await expect(account(page)).toHaveAttribute("title", address);
  await expect(page).not.toHaveURL(/#\/app($|\?)/);
}
/** The address of the wallet in use, from the cover. */
export const inUse = async (page: Page) => (await account(page).getAttribute("title")) as `0x${string}`;
