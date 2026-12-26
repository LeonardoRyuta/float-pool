// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

// TEST ONLY, never deployed to a public chain. Stand-ins for Venus's testnet U and vU on the local mock chain.

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice 18-decimal test dollar with an open faucet, like Venus's testnet U.
contract MockDollar is ERC20("Mock U", "U") {
    function faucet(uint256 amount) external {
        _mint(msg.sender, amount);
    }
}

/// @notice The part of a Venus vToken that Float uses, with an exchange rate that the caller sets.
/// Interest does not accrue by itself: the rate moves only when `setExchangeRate` is called.
contract MockVToken is ERC20("Mock Venus U", "vU") {
    MockDollar private immutable _underlying;

    /// @dev Raw underlying per raw vToken, scaled by 1e18. About 0.01 U per vU, like the real market.
    uint256 public exchangeRateStored = 10_023_000_000e18;
    /// @dev About 2.5% a year at BSC testnet's block time. Read by clients, not by the contracts.
    uint256 public supplyRatePerBlock = 360_000_000;
    uint256 public totalBorrows;

    /// @dev Failure injection: a non-zero code makes mint and redeem return it, as Venus does.
    uint256 public failCode;
    /// @dev Failure injection: parts per million kept back from what mint and redeem pay out (a fee).
    uint256 public feePpm;

    constructor(MockDollar underlying_) {
        _underlying = underlying_;
    }

    function underlying() external view returns (address) {
        return address(_underlying);
    }

    function decimals() public pure override returns (uint8) {
        return 8;
    }

    function getCash() external view returns (uint256) {
        return _underlying.balanceOf(address(this));
    }

    function exchangeRateCurrent() external view returns (uint256) {
        return exchangeRateStored;
    }

    function setExchangeRate(uint256 rate) external {
        exchangeRateStored = rate;
    }

    function setFailCode(uint256 code) external {
        failCode = code;
    }

    function setFeePpm(uint256 ppm) external {
        feePpm = ppm;
    }

    function mint(uint256 mintAmount) external returns (uint256) {
        if (failCode != 0) return failCode;
        _underlying.transferFrom(msg.sender, address(this), mintAmount);
        _mint(msg.sender, _lessFee((mintAmount * 1e18) / exchangeRateStored));
        return 0;
    }

    function redeem(uint256 redeemTokens) external returns (uint256) {
        if (failCode != 0) return failCode;
        uint256 amount = _lessFee((redeemTokens * exchangeRateStored) / 1e18);
        _burn(msg.sender, redeemTokens);
        // A raised rate owes more than was supplied; the difference stands for borrowers' interest.
        uint256 cash = _underlying.balanceOf(address(this));
        if (cash < amount) _underlying.faucet(amount - cash);
        _underlying.transfer(msg.sender, amount);
        return 0;
    }

    function _lessFee(uint256 value) private view returns (uint256) {
        return (value * (1e6 - feePpm)) / 1e6;
    }
}
