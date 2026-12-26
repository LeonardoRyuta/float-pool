// Which chain a script may touch. Testnet (97) or the local mock chain (31337); BNB mainnet (56) is refused by name.
export const MAINNET = 56;

export class WrongChain extends Error {}

/** Throws unless `actual` is the chain the script asked for, and always for mainnet. */
export function judgeChain(actual: number, expected: number, where: string): void {
  if (actual === MAINNET || expected === MAINNET)
    throw new WrongChain(`REFUSED: ${where} is BNB mainnet (chain 56). These scripts never run there. Nothing sent.`);
  if (expected !== 97 && expected !== 31337) throw new WrongChain(`REFUSED: chain ${expected} is not one these scripts use. Nothing sent.`);
  if (actual !== expected) throw new WrongChain(`REFUSED: ${where} is chain ${actual}, expected ${expected}. Nothing sent.`);
}

/** Asks every configured RPC, not only the first: a fallback could point anywhere. One that is down is skipped. */
export async function assertChains(urls: string[], expected: number): Promise<void> {
  const answers = await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
          signal: AbortSignal.timeout(15_000),
        });
        return { url, id: Number(((await res.json()) as { result: string }).result) };
      } catch {
        return null;
      }
    }),
  );
  const up = answers.filter((a) => a !== null && Number.isFinite(a.id)) as { url: string; id: number }[];
  for (const a of up) judgeChain(a.id, expected, a.url);
  if (up.length === 0)
    throw new WrongChain(expected === 31337 ? `no local chain on ${urls.join(", ")}: run \`pnpm local\` first` : "no RPC answered; nothing sent");
}
