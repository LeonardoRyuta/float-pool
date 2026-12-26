// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice SIMULATION ONLY, never deployed. `sim/` puts this code at the address of Zama's KMS verifier so that a
/// settlement can be simulated without a real decryption proof. It accepts anything. The negative control in `sim/`
/// runs without it, against the real verifier.
contract YesKMS {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(0, 32)
        }
    }
}
