import file97 from "../deployments/97.json" with { type: "json" };
import type { ChainId, Deployment, DeploymentsFile, Purpose } from "./types.js";

const registry = new Map<number, Deployment[]>([[97, (file97 as unknown as DeploymentsFile).deployments]]);

/**
 * Adds a deployments file at run time. `deployments/31337.json` is git-ignored and only exists after `pnpm local`, so
 * it cannot be imported statically: `@float/core/node` registers it on import, the web app registers it itself.
 */
export function registerDeployments(file: DeploymentsFile) {
  registry.set(file.chainId, file.deployments);
}

export function allDeployments(chainId: ChainId = 97): Deployment[] {
  return [...(registry.get(chainId) ?? [])];
}

/** The newest deployment with this purpose (highest generation). Throws when there is none. */
export function getDeployment(purpose: Purpose = "main", chainId: ChainId = 97): Deployment {
  const found = allDeployments(chainId)
    .filter((d) => d.purpose === purpose)
    .sort((a, b) => b.generation - a.generation)[0];
  if (!found) throw new Error(`no "${purpose}" deployment on chain ${chainId} (packages/core/deployments/${chainId}.json)`);
  return found;
}
