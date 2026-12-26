// Clear values for simulated ciphertexts.
//
// In a simulation Zama's off-chain coprocessor never runs, so nothing can be decrypted. But every encrypted operation
// is announced by Zama's on-chain executor as an event (operands in, result handle out): the same event stream the
// real coprocessor computes from. This file replays those events on the clear inputs this suite encrypted itself, so
// checks read the value behind the handle the contracts really produced. It follows the contracts; it does not predict
// them. An event it does not know is an error, never a guess.
import { decodeEventLog, parseAbi, type Hex } from "viem";

const binary = ["FheAdd", "FheSub", "FheMul", "FheDiv", "FheGe", "FheLe", "FheEq"] as const;
const abi = parseAbi([
  "event FheAdd(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheSub(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheMul(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheDiv(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheGe(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheLe(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheEq(address indexed caller, bytes32 lhs, bytes32 rhs, bytes1 scalarByte, bytes32 result)",
  "event FheIfThenElse(address indexed caller, bytes32 control, bytes32 ifTrue, bytes32 ifFalse, bytes32 result)",
  "event Cast(address indexed caller, bytes32 ct, uint8 toType, bytes32 result)",
  "event TrivialEncrypt(address indexed caller, uint256 pt, uint8 toType, bytes32 result)",
  "event VerifyInput(address indexed caller, bytes32 inputHandle, address userAddress, bytes inputProof, uint8 inputType, bytes32 result)",
]);
const BITS: Record<number, bigint> = { 0: 1n, 5: 64n, 6: 128n };
const wrapTo = (handle: Hex, v: bigint) => {
  const type = Number.parseInt(handle.slice(62, 64), 16); // second to last byte of a handle is its type
  const bits = BITS[type];
  if (!bits) throw new Error(`handle ${handle} has type ${type}, which these contracts do not use`);
  return BigInt.asUintN(Number(bits), v);
};

export type RawLog = { address: Hex; topics: Hex[]; data: Hex };

/** Replays executor events into `values` (handle to clear value). `inputs` holds what the suite encrypted. */
export function replay(logs: RawLog[], executor: Hex, inputs: Map<Hex, bigint>, values: Map<Hex, bigint>) {
  const get = (h: Hex) => {
    const v = values.get(h);
    if (v === undefined) throw new Error(`no clear value for handle ${h}`);
    return v;
  };
  for (const log of logs) {
    if (log.address.toLowerCase() !== executor.toLowerCase()) continue;
    const { eventName, args } = decodeEventLog({ abi, topics: log.topics as [Hex, ...Hex[]], data: log.data });
    let v: bigint;
    if (eventName === "VerifyInput") {
      const known = inputs.get(args.inputHandle);
      if (known === undefined) throw new Error("unknown encrypted input");
      v = known;
    } else if (eventName === "TrivialEncrypt") v = args.pt;
    else if (eventName === "Cast") v = get(args.ct);
    else if (eventName === "FheIfThenElse") v = get(args.control) ? get(args.ifTrue) : get(args.ifFalse);
    else {
      const a = get(args.lhs);
      const b = args.scalarByte === "0x01" ? BigInt(args.rhs) : get(args.rhs);
      const op: Record<(typeof binary)[number], () => bigint> = {
        FheAdd: () => a + b,
        FheSub: () => a - b,
        FheMul: () => a * b,
        FheDiv: () => a / b,
        FheGe: () => BigInt(a >= b),
        FheLe: () => BigInt(a <= b),
        FheEq: () => BigInt(a === b),
      };
      v = op[eventName]();
    }
    values.set(args.result, wrapTo(args.result, v));
  }
}
