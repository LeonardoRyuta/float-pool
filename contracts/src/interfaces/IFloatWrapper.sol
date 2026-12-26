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
    /// @dev In wrapper units (6 decimals).
    error WrapTooLarge(uint256 units, uint256 maxUnits);

    /// @notice The one contract allowed to call {release}. Zero until {setPool}.
    function pool() external view returns (address);

    /// @notice Fixes the pool address. Deployer only, exactly once, in a transaction of its own after deployment.
    /// @dev The wrapper trusts whatever address is set: {release} burns confidentially and pays in clear. Before using a
    /// deployment, check that both wrappers' `pool()` is the FloatPool whose `dollars()` and `shares()` they are.
    function setPool(address pool_) external;

    /// @notice Pool only: burns `amount` of the pool's own confidential balance and sends it `amount * rate()` underlying.
    /// @dev The burn is confidential, so a shortfall in the pool's balance cannot revert. The pool calls this only inside `settle`, for a net
    /// that was computed from amounts it received and proven by Zama's key network.
    function release(uint64 amount) external;

    /// @notice The largest single wrap, in wrapper units (6 decimals). The pool itself is exempt.
    function maxWrap() external view returns (uint256);

    /// @notice Underlying wrapped to `account`, cumulative. Public information, kept for readers without an indexer.
    function publicIn(address account) external view returns (uint256);

    /// @notice Underlying unwrapped out of `account`'s confidential balance, cumulative, counted when finalized.
    function publicOut(address account) external view returns (uint256);

    /// @notice Breadcrumb: how many confidential payments `account` has received.
    /// @dev Anyone can add an entry by sending an encrypted zero, and an entry cannot say so without publishing amounts.
    /// Readers decrypt their own entries, newest first, and hide those that are zero.
    function receivedCount(address account) external view returns (uint256);

    /// @notice Breadcrumb: one payment into `account`, oldest first, from 0 to `receivedCount - 1`. Holds no amount, only
    /// its ciphertext handle, which the sender and the receiver can decrypt.
    /// @dev Wraps, and transfers to or from the pool, are not recorded: the pool keeps its own breadcrumbs, and every
    /// transfer-and-call to it ends with an encrypted zero refund that would otherwise overwrite the last real payment.
    function receivedAt(
        address account,
        uint256 index
    ) external view returns (uint64 blockNumber, address from, bytes32 amountHandle);

    /// @notice The newest entry of {receivedAt}, or zeros when there is none.
    function lastReceived(
        address account
    ) external view returns (uint64 blockNumber, address from, bytes32 amountHandle);
}
