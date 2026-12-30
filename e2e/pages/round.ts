// /round and the rounds on /app.
import type { Page } from "@playwright/test";

export const roundPanel = (page: Page, id: number) =>
  page.locator(".round", { has: page.locator('[data-testid="round-id"]', { hasText: new RegExp(`^Round ${id}$`) }) });
