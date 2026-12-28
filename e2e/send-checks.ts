// What private-send.spec.ts must be sure of before it sends, and before its report may claim anything. No browser here,
// so that each rule has a test of its own.

/** A dry run wins: a shell that still holds FLOAT_NYM_SEND=1 must not turn a check into a real run. */
export function modeOf(env: Record<string, string | undefined>): "dry" | "send" | "off" {
  if (env.FLOAT_NYM_DRY && env.FLOAT_NYM_DRY !== "0") return "dry";
  return env.FLOAT_NYM_SEND === "1" ? "send" : "off";
}

const PUBLIC_SITE = "https://leonardoryuta.github.io/float-pool/";
const DEPLOYMENTS = "https://api.github.com/repos/LeonardoRyuta/float-pool/deployments?environment=github-pages&per_page=1";
const MINUTE = 60_000;

/**
 * The full sha the public site was built from, or an error. The site itself names no commit, so: GitHub's newest
 * `github-pages` deployment must be that commit and have succeeded, and the page served must date from that deployment.
 */
export async function deployedCommit(site: string, given: string | undefined, ask: typeof fetch = fetch): Promise<string> {
  const stop = (why: string): never => {
    throw new Error(`The commit of the site could not be confirmed: ${why}.`);
  };
  if (site.replace(/\/*$/, "/") !== PUBLIC_SITE) stop(`only ${PUBLIC_SITE} can be checked, not ${site}`);
  if (!given || !/^[\da-f]{7,40}$/.test(given)) stop("set FLOAT_SITE_COMMIT to the commit of the last pages run (7 to 40 hex digits)");
  const page = await ask(PUBLIC_SITE, { cache: "no-store" });
  if (!page.ok) stop(`the site answers ${page.status}`);
  const changed = Date.parse(page.headers.get("last-modified") ?? "");
  const json = async (url: string) => {
    const answer = await ask(url, { headers: { accept: "application/vnd.github+json" } });
    if (!answer.ok) stop(`GitHub answers ${answer.status}`);
    return answer.json() as Promise<any>;
  };
  const [newest] = await json(DEPLOYMENTS);
  if (!newest) stop("GitHub lists no deployment");
  if (!newest.sha.startsWith(given)) stop(`FLOAT_SITE_COMMIT is ${given}, but the newest deployment of the site is ${newest.sha}`);
  const done = (await json(newest.statuses_url)).find((s: any) => s.state === "success");
  if (!done) stop(`the deployment of ${newest.sha} has not succeeded (yet)`);
  if (!(changed >= Date.parse(newest.created_at) - 10 * MINUTE && changed <= Date.parse(done.created_at) + 5 * MINUTE))
    stop(`the page served (last changed ${page.headers.get("last-modified")}) is not from the deployment of ${newest.sha}; wait some minutes`);
  return newest.sha;
}

/** `host:port` of every WebSocket an entry gateway in Nym's directory listens on. */
export function gatewaysOf(nodes: any[]): Set<string> {
  const all = new Set<string>();
  for (const { description: d } of nodes) {
    if (!d.declared_role?.entry) continue;
    const ports = [d.mixnet_websockets?.ws_port, d.mixnet_websockets?.wss_port].filter(Boolean);
    for (const name of [d.host_information.hostname, ...d.host_information.ip_address].filter(Boolean))
      for (const port of ports) all.add(`${String(name).toLowerCase()}:${port}`);
  }
  return all;
}

export type Route = {
  requests: { url: string }[];
  /** The requests each wallet's page counted. */
  pages: { wallet: string; flows: { via: string; host: string }[] }[];
  site: string;
  directory: string;
  gateways: Set<string>;
};

/** Why a private run does not show its route: anything missing is as bad as anything that went another way. */
export function routeProblems({ requests, pages, site, directory, gateways }: Route): string[] {
  const problems: string[] = [];
  const urls = requests.map((r) => new URL(r.url));
  const web = urls.filter((u) => u.protocol.startsWith("http"));
  const sockets = urls.filter((u) => u.protocol.startsWith("ws"));
  if (!web.some((u) => u.host === site)) problems.push("the browser's network log holds no request for the site");
  if (!web.some((u) => u.host === directory)) problems.push("the browser's network log holds no request for Nym's directory");
  if (!sockets.length) problems.push("the browser's network log holds no gateway socket");
  const strangers = [
    ...web.map((u) => u.host).filter((h) => h !== site && h !== directory),
    ...sockets.map((u) => `${u.hostname}:${u.port || (u.protocol === "wss:" ? 443 : 80)}`).filter((h) => !gateways.has(h.toLowerCase())),
  ];
  if (strangers.length) problems.push(`the browser asked somebody else: ${[...new Set(strangers)].join(", ")}`);
  if (!pages.length) problems.push("no page was opened");
  for (const { wallet, flows } of pages) {
    if (!flows.length) problems.push(`the page of ${wallet} counted no request`);
    const other = flows.filter((f) => f.via !== "mixnet" && f.via !== "site");
    if (other.length) problems.push(`the page of ${wallet} counted requests that did not go through the mixnet: ${[...new Set(other.map((f) => `${f.via} ${f.host}`))].join(", ")}`);
  }
  return problems;
}
