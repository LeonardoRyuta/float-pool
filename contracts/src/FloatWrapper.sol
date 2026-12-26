// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {
    ERC7984ERC20Wrapper
} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IFloatWrapper} from "./interfaces/IFloatWrapper.sol";

/// @title FloatWrapper
/// @notice OpenZeppelin's confidential wrapper (ERC-7984) over a public ERC-20, plus one pool that can turn its own
/// confidential balance back into underlying inside a settlement. The deployer sets the pool once, in a separate
/// transaction right after deployment; after that nobody can change it.
/// @dev Deployed twice: private dollars (cU, over U) and pool shares (cvU, over Venus vU). Both have 6 decimals.
contract FloatWrapper is ZamaMultiChainConfig, ERC7984ERC20Wrapper, IFloatWrapper {
    struct Received {
        uint64 blockNumber;
        address from;
        bytes32 amountHandle;
    }

    /// @dev 1,000,000 whole tokens. Filling the 64-bit supply by honest wraps then takes over 18 million transactions.
    uint256 private constant MAX_WRAP = 1_000_000 * 1e6;

    address private immutable _deployer;
    /// @dev Units backed by underlying that was really wrapped and has not been paid out.
    uint256 private _wrapped;

    /// @inheritdoc IFloatWrapper
    address public override pool;
    /// @inheritdoc IFloatWrapper
    mapping(address account => uint256) public override publicIn;
    /// @inheritdoc IFloatWrapper
    mapping(address account => uint256) public override publicOut;

    mapping(address account => Received[]) private _received;
    mapping(bytes32 unwrapRequestId => address holder) private _unwrapHolder;

    constructor(
        IERC20 underlying_,
        string memory name_,
        string memory symbol_
    ) ERC7984(name_, symbol_, "") ERC7984ERC20Wrapper(underlying_) {
        _deployer = msg.sender;
    }

    /// @inheritdoc IFloatWrapper
    function setPool(address pool_) external override {
        require(msg.sender == _deployer, OnlyDeployer());
        require(pool == address(0), PoolAlreadySet());
        require(pool_ != address(0), InvalidPool());
        pool = pool_;
        emit PoolSet(pool_);
    }

    /// @inheritdoc IFloatWrapper
    function release(uint64 amount) external override {
        require(msg.sender == pool, OnlyPool());
        _wrapped -= amount;
        _burn(msg.sender, FHE.asEuint64(amount));
        SafeERC20.safeTransfer(IERC20(underlying()), msg.sender, uint256(amount) * rate());
    }

    /// @inheritdoc ERC7984ERC20Wrapper
    function wrap(
        address to,
        uint256 amount
    ) public override(ERC7984ERC20Wrapper, IERC7984ERC20Wrapper) returns (euint64) {
        _countIn(to, amount);
        return super.wrap(to, amount);
    }

    /// @inheritdoc ERC7984ERC20Wrapper
    /// @dev Same as {wrap} for ERC-1363 underlyings. Neither U nor vU is one; counted so {publicIn} holds for any token.
    function onTransferReceived(
        address operator,
        address from,
        uint256 amount,
        bytes calldata data
    ) public override returns (bytes4) {
        _countIn(data.length < 20 ? from : address(bytes20(data)), amount);
        return super.onTransferReceived(operator, from, amount, data);
    }

    /// @inheritdoc ERC7984ERC20Wrapper
    function finalizeUnwrap(
        bytes32 unwrapRequestId,
        uint64 unwrapAmountCleartext,
        bytes calldata decryptionProof
    ) public override(ERC7984ERC20Wrapper, IERC7984ERC20Wrapper) {
        address holder = _unwrapHolder[unwrapRequestId];
        delete _unwrapHolder[unwrapRequestId];
        publicOut[holder] += unwrapAmountCleartext * rate();
        super.finalizeUnwrap(unwrapRequestId, unwrapAmountCleartext, decryptionProof);
        _wrapped -= unwrapAmountCleartext;
    }

    /// @inheritdoc ERC7984
    function confidentialTransfer(
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) public override(ERC7984, IERC7984) returns (euint64) {
        _refuseDeadEnd(to);
        return super.confidentialTransfer(to, encryptedAmount, inputProof);
    }

    /// @inheritdoc ERC7984
    function confidentialTransfer(address to, euint64 amount) public override(ERC7984, IERC7984) returns (euint64) {
        _refuseDeadEnd(to);
        return super.confidentialTransfer(to, amount);
    }

    /// @inheritdoc ERC7984
    function confidentialTransferFrom(
        address from,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) public override(ERC7984, IERC7984) returns (euint64) {
        _refuseDeadEnd(to);
        return super.confidentialTransferFrom(from, to, encryptedAmount, inputProof);
    }

    /// @inheritdoc ERC7984
    function confidentialTransferFrom(
        address from,
        address to,
        euint64 amount
    ) public override(ERC7984, IERC7984) returns (euint64) {
        _refuseDeadEnd(to);
        return super.confidentialTransferFrom(from, to, amount);
    }

    /// @inheritdoc IFloatWrapper
    function maxWrap() external pure override returns (uint256) {
        return MAX_WRAP;
    }

    /// @notice Units wrapped and not yet paid out. Never below {confidentialTotalSupply}; above it only while a cash-out
    /// waits to be finalized.
    /// @dev Replaces OpenZeppelin's reading of the underlying balance, which anyone can inflate by a plain transfer until
    /// the overflow check blocks every wrap. Underlying sent here by a plain transfer backs nothing and stays here.
    function inferredTotalSupply() public view override returns (uint256) {
        return _wrapped;
    }

    /// @inheritdoc IFloatWrapper
    function receivedCount(address account) external view override returns (uint256) {
        return _received[account].length;
    }

    /// @inheritdoc IFloatWrapper
    function receivedAt(
        address account,
        uint256 index
    ) external view override returns (uint64 blockNumber, address from, bytes32 amountHandle) {
        Received storage r = _received[account][index];
        return (r.blockNumber, r.from, r.amountHandle);
    }

    /// @inheritdoc IFloatWrapper
    function lastReceived(
        address account
    ) external view override returns (uint64 blockNumber, address from, bytes32 amountHandle) {
        uint256 count = _received[account].length;
        if (count == 0) return (0, address(0), 0);
        Received storage r = _received[account][count - 1];
        return (r.blockNumber, r.from, r.amountHandle);
    }

    /// @dev Runs before the mint, so that OpenZeppelin's overflow check sees the new supply. The pool is exempt from the
    /// cap: it wraps only what Venus just paid it, and a cap there would block a large round's settlement.
    function _countIn(address to, uint256 amount) private {
        uint256 units = amount / rate();
        if (msg.sender != pool) {
            _refuseDeadEnd(to);
            require(units <= MAX_WRAP, WrapTooLarge(units, MAX_WRAP));
        }
        publicIn[to] += units * rate();
        _wrapped += units;
    }

    /// @dev The pool credits only transfer-and-call, and nothing can leave this contract's own balance, so money sent to
    /// either in any other way would be lost.
    function _refuseDeadEnd(address to) private view {
        require(to != pool && to != address(this), ERC7984InvalidReceiver(to));
    }

    /// @dev Remembers whose balance was burnt, because the base contract stores only the recipient.
    function _unwrap(address from, address to, euint64 amount) internal override returns (bytes32 unwrapRequestId) {
        _refuseDeadEnd(to);
        unwrapRequestId = super._unwrap(from, to, amount);
        _unwrapHolder[unwrapRequestId] = from;
    }

    /// @dev Every mint, burn and transfer passes here; the returned handle is the amount actually moved.
    function _update(address from, address to, euint64 amount) internal override returns (euint64 transferred) {
        transferred = super._update(from, to, amount);
        address pool_ = pool;
        if (from != address(0) && to != address(0) && from != pool_ && to != pool_) {
            _received[to].push(Received(uint64(block.number), from, euint64.unwrap(transferred)));
        }
    }
}
