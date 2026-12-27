// The clock of a local mock chain. Its mock verifier refuses a decryption permit stamped later than the last block
// (CleartextErrorStartTimestampInFuture), and the SDK stamps permits with the wall clock. A chain that took minutes to
// start on a busy machine stays behind by as much for good: 80 s measured with four busy processes on four cores. Mining a
// block does not help then, because that block is as late.
const AHEAD_S = 30;

type Chain = { request(call: never): Promise<unknown>; getBlock(): Promise<{ timestamp: bigint }> };

/** Sets the chain's clock half a minute ahead of the wall clock, for good. Never backwards, which a chain cannot do. */
export async function setAhead(pc: Chain) {
  const latest = Number((await pc.getBlock()).timestamp);
  await pc.request({ method: "evm_mine", params: [Math.max(latest + 1, Math.floor(Date.now() / 1000) + AHEAD_S)] } as never);
}

/** How many seconds the last block is ahead of the wall clock. */
export const ahead = async (pc: Chain) => Number((await pc.getBlock()).timestamp) - Date.now() / 1000;
