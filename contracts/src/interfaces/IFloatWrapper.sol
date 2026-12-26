// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";

/// @title What FloatWrapper adds to OpenZeppelin's confidential ERC-20 wrapper
interface IFloatWrapper is IERC7984ERC20Wrapper {
    event PoolSet(address indexed pool);

    error OnlyDeployer();
    error OnlyPool();
    error PoolAlreadySet();
    error InvalidPool();

    /// @notice The one contract allowed to call {release}. Zero until {setPool}.
    function pool() external view returns (address);

    /// @notice Fixes the pool address. Deployer only, exactly once.
    function setPool(address pool_) external;

    /// @notice Pool only: burns `amount` of the pool's own confidential balance and sends it `amount * rate()` underlying.
    /// @dev The burn is confidential, so a shortfall cannot revert. The pool calls this only inside `settle`, for a net
    /// that was computed from amounts it received and proven by Zama's key network.
    function release(uint64 amount) external;

    /// @notice Underlying wrapped to `account`, cumulative. Public information, kept for readers without an indexer.
    function publicIn(address account) external view returns (uint256);

    /// @notice Underlying unwrapped out of `account`'s confidential balance, cumulative, counted when finalized.
    function publicOut(address account) external view returns (uint256);

    /// @notice Breadcrumb: the latest confidential payment into `account`. Holds no amount, only its ciphertext handle,
    /// which the sender and the receiver can decrypt.
    /// @dev Wraps, and transfers to or from the pool, are not recorded: the pool keeps its own breadcrumbs, and every
    /// transfer-and-call to it ends with an encrypted zero refund that would otherwise overwrite the last real payment.
    function lastReceived(
        address account
    ) external view returns (uint64 blockNumber, address from, bytes32 amountHandle);
}
