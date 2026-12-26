// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20Metadata} from "@openzeppelin/contracts/interfaces/IERC20Metadata.sol";

/// @notice Venus's testnet U: a normal ERC-20 whose `faucet` mints to the caller. Exists on testnet only.
interface ITestDollar is IERC20Metadata {
    function faucet(uint256 amount) external;
}
