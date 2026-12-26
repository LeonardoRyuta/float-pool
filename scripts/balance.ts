// pnpm balance: test BNB and test U for every wallet in evidence/wallets.json. Reads only; needs no key.
import { formatEther, formatUnits, parseAbi, parseEther } from "viem";
import { readWallets, testnetClient } from "./wallets.js";

const U = "0x180Bc1a9843A65D4116e44886FD3558515a56A49"; // Venus testnet underlying, 18 decimals
const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);

const pc = await testnetClient();
const wallets = readWallets();
const rows = await Promise.all(
  wallets.map(async (w) => ({
    ...w,
    bnb: await pc.getBalance({ address: w.address }),
    u: await pc.readContract({ address: U, abi: erc20, functionName: "balanceOf", args: [w.address] }),
  })),
);

console.log(`BSC testnet (chain 97)  ${new Date().toISOString()}`);
console.log(`${"wallet".padEnd(9)} ${"address".padEnd(42)} ${"tBNB".padStart(10)} ${"U".padStart(10)}`);
for (const r of rows)
  console.log(`${r.name.padEnd(9)} ${r.address} ${Number(formatEther(r.bnb)).toFixed(6).padStart(10)} ${Number(formatUnits(r.u, 18)).toFixed(2).padStart(10)}`);

const total = rows.reduce((s, r) => s + r.bnb, 0n);
const deployer = rows.find((r) => r.name === "deployer")?.bnb ?? 0n;
console.log(`${rows.length} wallets, ${formatEther(total)} tBNB in total, ${formatEther(deployer)} on the deployer`);
if (deployer < parseEther("0.02") && total < parseEther("0.02"))
  console.log("Below 0.02 tBNB: the first real proofs cannot start. 0.11 covers every Must item, 0.3 the whole event.");
