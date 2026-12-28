// node tools/nym-count.mjs: recounts, from the committed files, what the browser's own network log (Chromium's
// --log-net-log) held for the servers a member's requests go to: once with private network mode off, twice with it on.
// Each entry is one URL request the browser started, preflight checks included. The raw logs are not in the repository:
// this adds up the committed count for each host. Exits 1 if a private run holds an entry for one of those servers.
//
// node tools/nym-count.mjs <file>.json: recounts a run of e2e/specs/private-send.spec.ts, whose file does hold each request.
import { readFileSync } from "node:fs";

const read = (name) => JSON.parse(readFileSync(new URL(`../evidence/nym/${name}`, import.meta.url), "utf8"));
const n = (x) => x.toLocaleString("en-US");

if (process.argv[2]) {
  const { browserRequests, flows, route } = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const tally = (rows) => [...rows.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);
  console.log(`Route: ${route}`);
  console.log(`Requests the browser itself started: ${n(browserRequests.length)}`);
  for (const [host, count] of tally(browserRequests.map((r) => new URL(r.url).host))) console.log(`  ${n(count).padStart(5)}  ${host}`);
  console.log(`Requests the page counted: ${n(flows.length)}`);
  for (const [key, count] of tally(flows.map((f) => `${f.via}  ${f.host}${f.error ? "  (failed)" : ""}`))) console.log(`  ${n(count).padStart(5)}  ${key}`);
  process.exit();
}

const DIRECT = "direct-20261227-1617.json";
const PRIVATE = ["mixnet-20261227-1558.json", "mixnet-20261227-1611.json"];

const direct = read(DIRECT).hostsInChromiumsNetLog;
const servers = Object.keys(direct);
const total = servers.reduce((sum, host) => sum + direct[host], 0);
console.log(`Mode off, ${DIRECT}: ${n(total)} log entries for ${servers.length} outside servers`);
for (const host of servers) console.log(`  ${n(direct[host]).padStart(5)}  ${host}`);

for (const file of PRIVATE) {
  const { hostsInChromiumsNetLog: hosts } = read(file);
  // A key may carry a port ("host:9001"): compare names.
  const found = Object.entries(hosts).filter(([h]) => servers.includes(h.replace(/:\d+$/, "")));
  const entries = found.reduce((sum, [, count]) => sum + count, 0);
  console.log(`Mode on, ${file}: ${n(entries)} log entries for those ${servers.length} servers (the log holds: ${Object.keys(hosts).join(", ")})`);
  if (entries) process.exitCode = 1;
}
