import { defineConfig, devices } from "@playwright/test";

// Against FLOAT_SITE_URL when set; otherwise this builds the site (with the caller's VITE_* settings) and previews it.
const site = process.env.FLOAT_SITE_URL;

const port = process.env.FLOAT_PREVIEW_PORT || "4173";

// Set by run.mjs, which runs the suite as two halves at once, each with a chain and a site of its own. The second half is
// every file that is not named here, so a new one is never left out. About as long as each other: see the run's times.
const half = process.env.FLOAT_E2E_HALF;
const HALF_ONE = ["round", "pay", "hardening", "send-once", "chain-parts", "cash-out", "states", "places"].map((name) => `**/specs/${name}.spec.ts`);
// Each half serves a folder of its own on a port of its own, so Vite's check for a second server by mistake is off for them.
const built = process.env.FLOAT_E2E_SITE_DIR;

export default defineConfig({
  testDir: "./specs",
  // Takes pictures instead of testing: `pnpm walkthrough`.
  testIgnore: [...(process.env.FLOAT_WALKTHROUGH_DIR ? [] : ["walkthrough.spec.ts"]), ...(half === "2" ? HALF_ONE : [])],
  ...(half === "1" && { testMatch: HALF_ONE }),
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  reporter: [["list"]],
  outputDir: half ? `../test-results/half-${half}` : "../test-results",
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
    : { command: `${built ? "" : "pnpm --dir .. build && "}pnpm --dir ../web exec vite preview ${built ? `--outDir ${built} ` : ""}--port ${port} --strictPort${half ? " --bypass-lock" : ""}`, url: `http://localhost:${port}`, timeout: 400_000, reuseExistingServer: false },
});
