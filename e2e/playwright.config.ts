import { defineConfig, devices } from "@playwright/test";

// Against FLOAT_SITE_URL when set; otherwise this builds the site (with the caller's VITE_* settings) and previews it.
const site = process.env.FLOAT_SITE_URL;

const port = process.env.FLOAT_PREVIEW_PORT || "4173";

export default defineConfig({
  testDir: "./specs",
  // Takes pictures instead of testing: `pnpm walkthrough`.
  testIgnore: process.env.FLOAT_WALKTHROUGH_DIR ? [] : ["walkthrough.spec.ts"],
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: "../test-results",
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 60_000, // a button that never comes fails here, not after the whole test's time
    viewport: { width: 1920, height: 1080 },
    baseURL: site || `http://localhost:${port}/`,
    // The isolation shim reloads the page once and would hide requests from page.route.
    serviceWorkers: "block",
  },
  webServer: site
    ? undefined
    : { command: `pnpm --dir .. build && pnpm --dir ../web exec vite preview --port ${port} --strictPort`, url: `http://localhost:${port}`, timeout: 400_000, reuseExistingServer: false },
});
