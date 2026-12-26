export type Address = `0x${string}`;
export type Hash = `0x${string}`;
export type Hex = `0x${string}`;
export type ChainId = 97 | 31337;
export type Purpose = "spike" | "main" | "rescue-demo" | "archive";

export type Deployment = {
  generation: number;
  purpose: Purpose;
  label: string;
  pool: Address;
  dollars: Address;
  shares: Address;
  underlying: Address;
  vToken: Address;
  deployBlock: number;
  deployedAt: string;
  deployTxs?: Hash[];
  minMembers: number;
  rescueDelay: number;
  bufferPpm: number;
  verified: boolean;
};

export type DeploymentsFile = { chainId: ChainId; deployments: Deployment[] };
