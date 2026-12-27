import { readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const require = createRequire(import.meta.url);

// Ship two files at the site root: the isolation shim (must be a same-origin script) and the third-party notices.
function rootFiles(): Plugin {
  const files: Record<string, { path: string; type: string }> = {
    "coi-serviceworker.min.js": { path: require.resolve("coi-serviceworker/coi-serviceworker.min.js"), type: "text/javascript" },
    "THIRD_PARTY_NOTICES.md": { path: fileURLToPath(new URL("../THIRD_PARTY_NOTICES.md", import.meta.url)), type: "text/plain; charset=utf-8" },
  };
  return {
    name: "float-root-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files[(req.url ?? "").split("?")[0].slice(1)];
        if (!file) return next();
        res.setHeader("content-type", file.type);
        res.end(readFileSync(file.path));
      });
    },
    generateBundle() {
      for (const [fileName, file] of Object.entries(files)) this.emitFile({ type: "asset", fileName, source: readFileSync(file.path) });
    },
  };
}

// The published guest wallets live on BSC testnet. The mock chain has its own (pnpm guests), so its build leaves them out.
const testnetGuests = (): Plugin => ({
  name: "float-testnet-guests",
  apply: "build",
  closeBundle() {
    if (process.env.VITE_FLOAT_CHAIN === "local") rmSync(fileURLToPath(new URL("dist/guest-wallets.json", import.meta.url)), { force: true });
  },
});

export default defineConfig({
  base: "./",
  plugins: [rootFiles(), testnetGuests()],
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@zama-fhe/sdk", "@fhevm/sdk"] },
});
