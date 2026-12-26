// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;
import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// Encrypted running total. Only the last sender and the deployer can decrypt it.
contract Tally is ZamaMultiChainConfig {
    euint64 public total;
    address public immutable owner = msg.sender;

    function add(externalEuint64 input, bytes calldata proof) external {
        euint64 v = FHE.fromExternal(input, proof);
        total = FHE.add(total, v);
        FHE.allowThis(total);
        FHE.allow(total, msg.sender);
        FHE.allow(total, owner);
    }

    /// make the current total publicly decryptable
    function reveal() external {
        require(msg.sender == owner);
        FHE.makePubliclyDecryptable(total);
    }
}
