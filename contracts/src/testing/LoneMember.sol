// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @notice SIMULATION ONLY, never deployed. A member that is a contract, used by `sim/` to show the one way a round total
/// can become public: a member that is the whole of a side computes the same ciphertext as the pool, in the same block,
/// and publishes it. The value is that member's own amount.
contract LoneMember is ZamaMultiChainConfig {
    /// @dev Joins with the whole private balance.
    function join(IERC7984 dollars, address pool) external {
        dollars.confidentialTransferAndCall(pool, dollars.confidentialBalanceOf(address(this)), "");
    }

    /// @dev `ownAmount` is the handle the pool received, which the wrapper allows to the sender. The pool's first total
    /// of a side is `add(amount, 0)`; the same operation in the same block gives the same handle.
    function publish(euint64 ownAmount, address reader) external {
        euint64 sameAsTotal = FHE.add(ownAmount, FHE.asEuint64(0));
        FHE.allow(sameAsTotal, reader);
        FHE.makePubliclyDecryptable(sameAsTotal);
    }
}
