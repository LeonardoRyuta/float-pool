import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const require = createRequire(import.meta.url);

const NOTICES = "THIRD_PARTY_NOTICES.md";

/** Every npm package with a module in the page or in one of its workers, by folder. Filled while they are bundled. */
const bundled = new Set<string>();
const seePackages = (): Plugin => ({
  name: "float-see-packages",
  apply: "build",
  generateBundle() {
    for (const id of this.getModuleIds()) {
      const found = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/^\0/, "").replaceAll("\\", "/"));
      if (found && existsSync(`${found[1]}/package.json`)) bundled.add(found[1]!);
    }
  },
});

/** Packages that name their licence but ship no text of it. Nym's repository has the text: LICENSES/Apache-2.0.txt. */
const WITHOUT_TEXT: Record<string, string> = { "@nymproject/mix-fetch": "Apache-2.0", "@nymproject/mix-tunnel": "Apache-2.0" };

/** The notices of the repository, then the full licence text of every package in this build. No text, no build. */
function notices(): string {
  const parts = [...bundled].map((dir) => {
    const { name, version, license } = JSON.parse(readFileSync(`${dir}/package.json`, "utf8")) as { name: string; version: string; license?: string };
    const texts = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f) && !/\.(js|ts|json)$/.test(f)).map((f) => readFileSync(`${dir}/${f}`, "utf8").trim());
    if (!texts.length && license && WITHOUT_TEXT[name] === license) texts.push(readFileSync(new URL(`licenses/${license}.txt`, import.meta.url), "utf8").trim());
    return { title: `${name} ${version}`, license, texts };
  });
  const without = parts.filter((p) => !p.texts.length);
  if (without.length) throw new Error(`no licence text in: ${without.map((p) => `${p.title} (${p.license})`).join(", ")}`);
  const own = readFileSync(new URL(`../${NOTICES}`, import.meta.url), "utf8").trimEnd();
  const list = [...new Map(parts.map((p) => [p.title, p])).values()].sort((a, b) => a.title.localeCompare(b.title));
  const texts = list.map((p) => `### ${p.title} (${p.license})\n\n\`\`\`\n${p.texts.join("\n\n")}\n\`\`\`\n`);
  return `${own}\n\n## Every package in this build of the web app\n\nWritten by the build from the ${list.length} packages it bundled, each with the licence text it ships.\n\n${texts.join("\n")}`;
}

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
      for (const [fileName, file] of Object.entries(files)) this.emitFile({ type: "asset", fileName, source: fileName === NOTICES ? notices() : readFileSync(file.path) });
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
  plugins: [seePackages(), rootFiles(), testnetGuests()],
  worker: { format: "es", plugins: () => [seePackages()] },
  optimizeDeps: { exclude: ["@zama-fhe/sdk", "@fhevm/sdk"] },
});
