// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IFloatPool} from "./interfaces/IFloatPool.sol";
import {IFloatWrapper} from "./interfaces/IFloatWrapper.sol";
import {IVToken} from "./interfaces/IVToken.sol";

/// @title FloatPool
/// @notice Members join with private dollars and leave with private shares of a Venus position. Each round nets joins
/// against exits under encryption; only the net is decrypted, and only the net touches Venus.
/// @dev No owner, no upgrade path, no fee. Every function except the token callback and the take-back can be called by
/// anyone and pays only the member concerned. The rate buffer stays in the wrappers' favour, so what they hold always
/// covers what they owe (rounding is always down).
contract FloatPool is ZamaMultiChainConfig, IFloatPool {
    using SafeERC20 for IERC20;

    uint8 private constant OPEN = 0;
    uint8 private constant CLOSED = 1;
    uint8 private constant SETTLED = 2;
    uint8 private constant KIND_JOINED = 1;
    uint8 private constant KIND_LEFT = 2;
    uint256 private constant RATE_SCALE = 1e9;
    uint256 private constant VENUS_SCALE = 1e18;
    uint256 private constant PPM = 1e6;

    struct Member {
        uint8 kinds;
        uint64 lastActionBlock;
        uint64 claimedBlock;
        uint32 position; // index in the round's member list plus one; zero when not a member
    }

    IFloatWrapper private immutable _dollars;
    IFloatWrapper private immutable _shares;
    IERC20 private immutable _underlying;
    IVToken private immutable _vToken;
    /// @inheritdoc IFloatPool
    uint32 public immutable override minMembers;
    /// @inheritdoc IFloatPool
    uint64 public immutable override rescueDelay;
    /// @inheritdoc IFloatPool
    uint32 public immutable override bufferPpm;

    /// @inheritdoc IFloatPool
    uint256 public override currentRound = 1;

    mapping(uint256 round => Round) private _rounds;
    mapping(uint256 round => address[]) private _members;
    mapping(uint256 round => mapping(address => Member)) private _memberOf;
    // Encrypted. A member may decrypt their own pending amounts; the pool lets nobody decrypt a total. A member alone on a
    // side can still publish it, which is their own amount: see IFloatPool.totalsOf.
    mapping(uint256 round => mapping(address => euint64)) private _pendingJoin;
    mapping(uint256 round => mapping(address => euint64)) private _pendingExit;
    mapping(uint256 round => euint64) private _joinTotal;
    mapping(uint256 round => euint64) private _exitTotal;

    /// @param dollars_ FloatWrapper over the vToken's underlying.
    /// @param shares_ FloatWrapper over the vToken.
    constructor(
        IFloatWrapper dollars_,
        IFloatWrapper shares_,
        uint32 minMembers_,
        uint64 rescueDelay_,
        uint32 bufferPpm_
    ) {
        _dollars = dollars_;
        _shares = shares_;
        _underlying = IERC20(dollars_.underlying());
        _vToken = IVToken(shares_.underlying());
        minMembers = minMembers_;
        rescueDelay = rescueDelay_;
        bufferPpm = bufferPpm_;
        require(
            _vToken.underlying() == address(_underlying) && minMembers_ > 0 && rescueDelay_ > 0 && bufferPpm_ < PPM,
            InvalidConfig()
        );
    }

    // ---------------------------------------------------------------- open round

    /// @inheritdoc IFloatPool
    function onConfidentialTransferReceived(
        address,
        address from,
        euint64 amount,
        bytes calldata
    ) external override returns (ebool accepted) {
        uint256 id = currentRound;
        Member storage m = _memberOf[id][from];
        // Zama derives a handle from the operation and its operands in order. The totals add the other way round, or the
        // first member's total would be the same handle as that member's pending amount, which the member may decrypt.
        if (msg.sender == address(_dollars)) {
            _pendingJoin[id][from] = _addFor(_pendingJoin[id][from], amount, from);
            _joinTotal[id] = _add(amount, _joinTotal[id]);
            m.kinds |= KIND_JOINED;
            emit Joined(id, from);
        } else if (msg.sender == address(_shares)) {
            _pendingExit[id][from] = _addFor(_pendingExit[id][from], amount, from);
            _exitTotal[id] = _add(amount, _exitTotal[id]);
            m.kinds |= KIND_LEFT;
            emit Left(id, from);
        } else {
            revert OnlyToken();
        }
        if (m.position == 0) {
            _members[id].push(from);
            m.position = SafeCast.toUint32(_members[id].length);
            _rounds[id].members = m.position;
        }
        m.lastActionBlock = uint64(block.number);

        accepted = FHE.asEbool(true);
        FHE.allowTransient(accepted, msg.sender);
    }

    /// @inheritdoc IFloatPool
    function withdrawPending() external override {
        uint256 id = currentRound;
        Member storage m = _memberOf[id][msg.sender];
        require(m.position != 0, NothingPending(id));

        _removeMember(id, m.position);
        m.position = 0;
        m.kinds = 0;
        m.lastActionBlock = uint64(block.number);

        (euint64 joined, euint64 left) = _takePending(id, msg.sender);
        if (FHE.isInitialized(joined)) _joinTotal[id] = _sub(_joinTotal[id], joined);
        if (FHE.isInitialized(left)) _exitTotal[id] = _sub(_exitTotal[id], left);
        _pay(_dollars, msg.sender, joined);
        _pay(_shares, msg.sender, left);
        emit PendingWithdrawn(id, msg.sender);
    }

    /// @inheritdoc IFloatPool
    function close() external override {
        uint256 id = currentRound;
        Round storage r = _rounds[id];
        require(r.members >= minMembers, RoundHeld(r.members, minMembers));

        r.state = CLOSED;
        r.closedAt = uint64(block.timestamp);
        r.deadline = uint64(block.timestamp) + rescueDelay;
        r.closedBlock = uint64(block.number);
        currentRound = id + 1;
        _pinRates(r);
        _net(r, _joinTotal[id], _exitTotal[id]);

        emit RoundClosed(
            id,
            r.members,
            r.sharesPerDollar,
            r.dollarsPerShare,
            r.netSupplyHandle,
            r.netRedeemHandle,
            r.deadline
        );
    }

    // ---------------------------------------------------------------- closed round

    /// @inheritdoc IFloatPool
    function settle(uint256 id, uint64 netSupply, uint64 netRedeem, bytes calldata decryptionProof) external override {
        Round storage r = _rounds[id];
        require(r.state == CLOSED, WrongState(id, r.state));
        require(block.timestamp < r.deadline, TooLate(id));

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = r.netSupplyHandle;
        handles[1] = r.netRedeemHandle;
        FHE.checkSignatures(handles, abi.encode(netSupply, netRedeem), decryptionProof);

        uint256 rateNow = _vToken.exchangeRateCurrent();
        require(rateNow * PPM <= r.rateAtClose * (PPM + bufferPpm), RateMoved(r.rateAtClose, rateNow));

        r.state = SETTLED;
        r.netSupply = netSupply;
        r.netRedeem = netRedeem;
        r.settledBlock = uint64(block.number);

        uint256 minted = netSupply > 0 ? _supply(netSupply, r.sharesPerDollar) : 0;
        uint256 redeemed = netRedeem > 0 ? _redeem(netRedeem, r.dollarsPerShare) : 0;
        emit RoundSettled(id, netSupply, netRedeem, minted, redeemed);
    }

    /// @inheritdoc IFloatPool
    function claim(uint256 id, address member) external override {
        Round storage r = _rounds[id];
        require(r.state == SETTLED, WrongState(id, r.state));
        (euint64 joined, euint64 left) = _takePending(id, member);
        if (!FHE.isInitialized(joined) && !FHE.isInitialized(left)) return;
        _memberOf[id][member].claimedBlock = uint64(block.number);
        if (FHE.isInitialized(joined)) _pay(_shares, member, _convert(joined, r.sharesPerDollar));
        if (FHE.isInitialized(left)) _pay(_dollars, member, _convert(left, r.dollarsPerShare));
        emit Claimed(id, member);
    }

    /// @inheritdoc IFloatPool
    function rescue(uint256 id, address member) external override {
        Round storage r = _rounds[id];
        require(r.state == CLOSED, WrongState(id, r.state));
        require(block.timestamp >= r.deadline, TooEarly(id));
        (euint64 joined, euint64 left) = _takePending(id, member);
        if (!FHE.isInitialized(joined) && !FHE.isInitialized(left)) return;
        _memberOf[id][member].claimedBlock = uint64(block.number);
        _pay(_dollars, member, joined);
        _pay(_shares, member, left);
        emit Rescued(id, member);
    }

    // ---------------------------------------------------------------- views

    /// @inheritdoc IFloatPool
    function dollars() external view override returns (address) {
        return address(_dollars);
    }

    /// @inheritdoc IFloatPool
    function shares() external view override returns (address) {
        return address(_shares);
    }

    /// @inheritdoc IFloatPool
    function underlying() external view override returns (address) {
        return address(_underlying);
    }

    /// @inheritdoc IFloatPool
    function vToken() external view override returns (address) {
        return address(_vToken);
    }

    /// @inheritdoc IFloatPool
    function rounds(uint256 id) external view override returns (Round memory) {
        return _rounds[id];
    }

    /// @inheritdoc IFloatPool
    function membersOf(uint256 id) external view override returns (address[] memory) {
        return _members[id];
    }

    /// @inheritdoc IFloatPool
    function pendingOf(uint256 id, address member) external view override returns (bytes32, bytes32) {
        return (euint64.unwrap(_pendingJoin[id][member]), euint64.unwrap(_pendingExit[id][member]));
    }

    /// @inheritdoc IFloatPool
    function totalsOf(uint256 id) external view override returns (bytes32, bytes32) {
        return (euint64.unwrap(_joinTotal[id]), euint64.unwrap(_exitTotal[id]));
    }

    /// @inheritdoc IFloatPool
    function memberInfo(uint256 id, address member) external view override returns (uint8, uint64, uint64) {
        Member storage m = _memberOf[id][member];
        return (m.kinds, m.lastActionBlock, m.claimedBlock);
    }

    // ---------------------------------------------------------------- close

    /// @dev Everyone in the round is paid at these two rates, each rounded down and less the buffer.
    function _pinRates(Round storage r) private {
        uint256 rate = _vToken.exchangeRateCurrent();
        uint256 dollarRate = _dollars.rate();
        uint256 shareRate = _shares.rate();
        r.rateAtClose = rate;
        r.sharesPerDollar = SafeCast.toUint64(
            (dollarRate * RATE_SCALE * VENUS_SCALE * (PPM - bufferPpm)) / (rate * shareRate * PPM)
        );
        r.dollarsPerShare = SafeCast.toUint64(
            (shareRate * rate * RATE_SCALE * (PPM - bufferPpm)) / (dollarRate * VENUS_SCALE * PPM)
        );
    }

    /// @dev Joins pay leavers first. The larger side sends only its excess to Venus; the other candidate is zero.
    /// Both candidates become publicly decryptable; the pool never does that to a total (see IFloatPool.totalsOf).
    function _net(Round storage r, euint64 joins, euint64 exits) private {
        euint64 zero = FHE.asEuint64(0);
        euint64 owedToLeavers = _convert(exits, r.dollarsPerShare);
        ebool isSupply = FHE.ge(joins, owedToLeavers);
        euint64 netSupply = FHE.select(isSupply, FHE.sub(joins, owedToLeavers), zero);
        euint64 netRedeem = FHE.select(isSupply, zero, FHE.sub(exits, _convert(joins, r.sharesPerDollar)));
        FHE.makePubliclyDecryptable(netSupply);
        FHE.makePubliclyDecryptable(netRedeem);
        r.netSupplyHandle = euint64.unwrap(netSupply);
        r.netRedeemHandle = euint64.unwrap(netRedeem);
    }

    // ---------------------------------------------------------------- Venus

    /// @dev Private dollars -> U -> vU -> pool shares, for exactly the proven net.
    function _supply(uint64 amount, uint64 sharesPerDollar) private returns (uint256 minted) {
        _dollars.release(amount);
        uint256 raw = uint256(amount) * _dollars.rate();
        IERC20 v = IERC20(address(_vToken));
        uint256 before = v.balanceOf(address(this));
        _underlying.forceApprove(address(_vToken), raw);
        uint256 code = _vToken.mint(raw);
        require(code == 0, VenusError(code));
        minted = v.balanceOf(address(this)) - before;
        _requireCovered(minted / _shares.rate(), (uint256(amount) * sharesPerDollar) / RATE_SCALE);
        v.forceApprove(address(_shares), minted);
        _shares.wrap(address(this), minted);
    }

    /// @dev Pool shares -> vU -> U -> private dollars, for exactly the proven net.
    function _redeem(uint64 amount, uint64 dollarsPerShare) private returns (uint256 redeemed) {
        _shares.release(amount);
        uint256 before = _underlying.balanceOf(address(this));
        uint256 code = _vToken.redeem(uint256(amount) * _shares.rate());
        require(code == 0, VenusError(code));
        redeemed = _underlying.balanceOf(address(this)) - before;
        _requireCovered(redeemed / _dollars.rate(), (uint256(amount) * dollarsPerShare) / RATE_SCALE);
        _underlying.forceApprove(address(_dollars), redeemed);
        _dollars.wrap(address(this), redeemed);
    }

    function _requireCovered(uint256 received, uint256 needed) private pure {
        require(received >= needed, VenusShortfall(received, needed));
    }

    // ---------------------------------------------------------------- encrypted helpers

    /// @dev `x * rate / 1e9`, rounded down, in 128 bits so the product cannot overflow. `rate` is public.
    function _convert(euint64 x, uint64 rate) private returns (euint64) {
        return FHE.asEuint64(FHE.div(FHE.mul(FHE.asEuint128(x), uint128(rate)), uint128(RATE_SCALE)));
    }

    function _add(euint64 a, euint64 b) private returns (euint64 sum) {
        sum = FHE.add(a, b);
        FHE.allowThis(sum);
    }

    function _addFor(euint64 a, euint64 b, address reader) private returns (euint64 sum) {
        sum = _add(a, b);
        FHE.allow(sum, reader);
    }

    function _sub(euint64 a, euint64 b) private returns (euint64 difference) {
        difference = FHE.sub(a, b);
        FHE.allowThis(difference);
    }

    /// @dev Reads and clears, so a pending amount can be paid only once.
    function _takePending(uint256 id, address member) private returns (euint64 joined, euint64 left) {
        joined = _pendingJoin[id][member];
        left = _pendingExit[id][member];
        _pendingJoin[id][member] = euint64.wrap(0);
        _pendingExit[id][member] = euint64.wrap(0);
    }

    function _pay(IFloatWrapper token, address to, euint64 amount) private {
        if (!FHE.isInitialized(amount)) return;
        FHE.allowTransient(amount, address(token));
        token.confidentialTransfer(to, amount);
    }

    /// @dev Swap with the last member and pop.
    function _removeMember(uint256 id, uint32 position) private {
        address[] storage list = _members[id];
        address last = list[list.length - 1];
        list[position - 1] = last;
        _memberOf[id][last].position = position;
        list.pop();
        _rounds[id].members = SafeCast.toUint32(list.length);
    }
}
