// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice The part of a Venus core-pool vToken that Float uses. `mint` and `redeem` return 0 on success.
interface IVToken {
    function mint(uint256 mintAmount) external returns (uint256);
    function redeem(uint256 redeemTokens) external returns (uint256);
    /// @return Underlying per vToken unit, scaled by 1e18, after accruing interest to this block.
    function exchangeRateCurrent() external returns (uint256);

    // Reads used by clients.
    function exchangeRateStored() external view returns (uint256);
    function supplyRatePerBlock() external view returns (uint256);
    function getCash() external view returns (uint256);
    function totalBorrows() external view returns (uint256);
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function underlying() external view returns (address);
    function decimals() external view returns (uint8);
}
