// One button: this wallet's own pool balance on the spike contracts, decrypted in the browser. The signer is a key from
// session storage or, without one, the injected wallet. Driven by `pnpm first-proofs --browser`; not part of the site.
import { abis, exchangeRate, formatDollars, sharesToDollars, type Deployment } from "@float/core";
import { createPublicClient, createWalletClient, custom, http, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet, hardhat } from "viem/chains";

type Setup = { chainId: number; rpcUrl: string; deployment: Deployment };
const setup = JSON.parse(sessionStorage.getItem("spike.setup")!) as Setup;
const key = sessionStorage.getItem("float.testKey") as Hex | null;
const out = document.querySelector("pre")!;

document.querySelector("button")!.addEventListener("click", async () => {
  try {
    const chain = setup.chainId === 97 ? bscTestnet : hardhat;
    const pc = createPublicClient({ chain, transport: http(setup.rpcUrl) }) as PublicClient;
    const provider = (window as any).ethereum;
    const wc = key
      ? createWalletClient({ account: privateKeyToAccount(key), chain, transport: http(setup.rpcUrl) })
      : createWalletClient({ account: (await provider.request({ method: "eth_requestAccounts" }))[0], chain, transport: custom(provider) });
    const zama = setup.chainId === 97
      ? await (await import("@float/core/web")).createWebZama(wc, { rpcUrls: [setup.rpcUrl] })
      : await (await import("@float/core/local")).createLocalZama(wc, { rpcUrl: setup.rpcUrl });
    const d = setup.deployment;
    const handle = await pc.readContract({ address: d.shares, abi: abis.wrapper, functionName: "confidentialBalanceOf", args: [wc.account!.address] });
    const started = performance.now();
    const units = await zama.userDecrypt(handle as Hex, d.shares);
    const ms = Math.round(performance.now() - started);
    const dollars = sharesToDollars(units, await exchangeRate(pc, d.vToken));
    out.textContent = JSON.stringify({ ok: true, address: wc.account!.address, signer: key ? "session key" : "injected wallet", balance: formatDollars(dollars), ms });
  } catch (error) {
    out.textContent = JSON.stringify({ ok: false, error: String((error as Error)?.message ?? error).slice(0, 600) });
  }
});
