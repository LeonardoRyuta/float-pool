// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {euint64, FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {
    ERC7984ERC20Wrapper
} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
import {IERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/interfaces/IERC7984ERC20Wrapper.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IFloatWrapper} from "./interfaces/IFloatWrapper.sol";

/// @title FloatWrapper
/// @notice OpenZeppelin's confidential wrapper (ERC-7984) over a public ERC-20, plus one immutable-once-set pool that
/// can turn its own confidential balance back into underlying inside a settlement.
/// @dev Deployed twice: private dollars (cU, over U) and pool shares (cvU, over Venus vU). Both have 6 decimals.
contract FloatWrapper is ZamaMultiChainConfig, ERC7984ERC20Wrapper, IFloatWrapper {
    struct Received {
        uint64 blockNumber;
        address from;
        bytes32 amountHandle;
    }

    address private immutable _deployer;

    /// @inheritdoc IFloatWrapper
    address public override pool;
    /// @inheritdoc IFloatWrapper
    mapping(address account => uint256) public override publicIn;
    /// @inheritdoc IFloatWrapper
    mapping(address account => uint256) public override publicOut;
    /// @inheritdoc IFloatWrapper
    mapping(address account => Received) public override lastReceived;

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
        _burn(msg.sender, FHE.asEuint64(amount));
        SafeERC20.safeTransfer(IERC20(underlying()), msg.sender, uint256(amount) * rate());
    }

    /// @inheritdoc ERC7984ERC20Wrapper
    function wrap(
        address to,
        uint256 amount
    ) public override(ERC7984ERC20Wrapper, IERC7984ERC20Wrapper) returns (euint64) {
        publicIn[to] += amount - (amount % rate());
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
        publicIn[data.length < 20 ? from : address(bytes20(data))] += amount - (amount % rate());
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
    }

    /// @dev Remembers whose balance was burnt, because the base contract stores only the recipient.
    function _unwrap(address from, address to, euint64 amount) internal override returns (bytes32 unwrapRequestId) {
        unwrapRequestId = super._unwrap(from, to, amount);
        _unwrapHolder[unwrapRequestId] = from;
    }

    /// @dev Every mint, burn and transfer passes here; the returned handle is the amount actually moved.
    function _update(address from, address to, euint64 amount) internal override returns (euint64 transferred) {
        transferred = super._update(from, to, amount);
        address pool_ = pool;
        if (from != address(0) && to != address(0) && from != pool_ && to != pool_) {
            lastReceived[to] = Received(uint64(block.number), from, euint64.unwrap(transferred));
        }
    }
}
