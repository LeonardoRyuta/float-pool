import { defineConfig, devices } from "@playwright/test";

// Against FLOAT_SITE_URL when set; otherwise this builds the site (with the caller's VITE_* settings) and previews it.
const site = process.env.FLOAT_SITE_URL;

export default defineConfig({
  testDir: "./specs",
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../test-results",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1920, height: 1080 },
    baseURL: site || "http://localhost:4173/",
    // The isolation shim reloads the page once and would hide requests from page.route.
    serviceWorkers: "block",
  },
  webServer: site
    ? undefined
    : { command: "pnpm --dir .. build && pnpm --dir .. preview", url: "http://localhost:4173", timeout: 400_000, reuseExistingServer: false },
});
