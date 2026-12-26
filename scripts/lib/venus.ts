import { env, fail, LOCAL } from "./common.js";

/** Venus's vU market on BSC testnet and its open-faucet dollar (C2). */
export const VENUS = {
  underlying: "0x180Bc1a9843A65D4116e44886FD3558515a56A49",
  vToken: "0x93969F17d4c1C7B22000eA26D5C2766E0f616D90",
} as const;

/** The market a script works against: the real one on chain 97, the mock of `pnpm local` otherwise. */
export function market() {
  if (!LOCAL) return VENUS;
  try {
    const { underlying, vToken } = env.deployment();
    return { underlying, vToken };
  } catch {
    return fail("no local deployment: run `pnpm local` first");
  }
}
