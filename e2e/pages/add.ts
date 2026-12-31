// /add, where money is put in.
import type { Page } from "@playwright/test";
import { expect } from "../fixtures";
import { go } from "./entry";

export async function openAdd(page: Page) {
  await go(page, "#/add");
  await expect(page.getByTestId("add-to-pool").or(page.getByTestId("get-test-dollars")).first()).toBeVisible({ timeout: 45_000 });
}
