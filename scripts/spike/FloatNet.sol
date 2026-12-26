// SPDX-License-Identifier: MIT
// Spike: two-way netted epoch over real Venus. Not production code.
pragma solidity ^0.8.27;
import {FHE, euint64, euint128, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {ERC7984ERC20Wrapper} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";
interface IV { function mint(uint256) external returns (uint256); function redeem(uint256) external returns (uint256); function exchangeRateCurrent() external returns (uint256); }
contract W is ZamaMultiChainConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 u) ERC7984("cX", "cX", "") ERC7984ERC20Wrapper(u) {}
    address public pool;
    function setPool(address p) external { require(pool == address(0)); pool = p; } // once, at deployment
    /// pool only: burn its own confidential balance for an amount already proven by decryption, pay out underlying
    function release(uint64 amt) external { require(msg.sender == pool, "pool"); _burn(pool, FHE.asEuint64(amt)); IERC20(underlying()).transfer(pool, uint256(amt) * rate()); }
}
contract FloatNet is ZamaMultiChainConfig {
    W public immutable cU; W public immutable cV; IERC20 public immutable U; IERC20 public immutable V;
    uint256 constant PPM = 1e9; uint256 constant MARGIN = 5000; uint256 constant WAIT = 1 hours; // 5 ppm kept by the pool to absorb rate drift
    uint256 public epoch; uint256 public minMembers;
    struct E { euint64 inU; euint64 outV; uint64 sPerU; uint64 uPerS; bytes32 reqU; bytes32 reqV; uint64 deadline; uint8 state; uint256 members; }
    mapping(uint256 => E) public ep;
    mapping(uint256 => mapping(address => euint64)) public joinOf; mapping(uint256 => mapping(address => euint64)) public exitOf;
    mapping(uint256 => mapping(address => bool)) seen;
    constructor(W u, W v, uint256 m) { cU = u; cV = v; U = IERC20(u.underlying()); V = IERC20(v.underlying()); minMembers = m; }
    // cU/cV call this on confidentialTransferAndCall
    function onConfidentialTransferReceived(address, address from, euint64 amt, bytes calldata) external returns (ebool) {
        require(msg.sender == address(cU) || msg.sender == address(cV), "token");
        E storage e = ep[epoch];
        if (!seen[epoch][from]) { seen[epoch][from] = true; e.members++; }
        if (msg.sender == address(cU)) { joinOf[epoch][from] = _add(joinOf[epoch][from], amt, from); e.inU = _add(e.inU, amt, address(0)); }
        else { exitOf[epoch][from] = _add(exitOf[epoch][from], amt, from); e.outV = _add(e.outV, amt, address(0)); }
        ebool ok = FHE.asEbool(true); FHE.allowTransient(ok, msg.sender); return ok;
    }
    function _add(euint64 a, euint64 b, address who) internal returns (euint64 r) { r = FHE.add(a, b); FHE.allowThis(r); if (who != address(0)) FHE.allow(r, who); }
    // rates are plaintext scalars scaled 1e9: shares per U (rounded down) and U per share (rounded down)
    function _conv(euint64 x, uint64 rate) internal returns (euint64) { return FHE.asEuint64(FHE.div(FHE.mul(FHE.asEuint128(x), uint128(rate)), uint128(PPM))); }
    function close() external {
        E storage e = ep[epoch]; require(e.members >= minMembers, "too few"); 
        uint256 x = IV(address(V)).exchangeRateCurrent(); // U wei per vU unit, 1e18
        uint256 uu = cU.rate(); uint256 vv = cV.rate();
        // c-units of vU per 1e6 c-units of U, and inverse, each less MARGIN ppm
        e.sPerU = uint64(uu * PPM * 1e18 / x / vv * (PPM - MARGIN) / PPM);
        e.uPerS = uint64(vv * x * PPM / 1e18 / uu * (PPM - MARGIN) / PPM);
        euint64 needU = _conv(e.outV, e.uPerS);               // U owed to leavers
        ebool supply = FHE.ge(e.inU, needU);
        euint64 zero = FHE.asEuint64(0);
        euint64 netU = FHE.select(supply, FHE.sub(e.inU, needU), zero);
        euint64 netV = FHE.select(supply, zero, FHE.sub(e.outV, _conv(e.inU, e.sPerU)));
        FHE.makePubliclyDecryptable(netU); FHE.makePubliclyDecryptable(netV); // at most one is non-zero
        e.reqU = euint64.unwrap(netU); e.reqV = euint64.unwrap(netV); e.deadline = uint64(block.timestamp + WAIT);
        e.state = 1; epoch++;
    }
    function settle(uint256 i, uint64 netU, uint64 netV, bytes calldata proof) external {
        E storage e = ep[i]; require(e.state == 1 && block.timestamp < e.deadline, "state");
        bytes32[] memory h = new bytes32[](2); h[0] = e.reqU; h[1] = e.reqV; FHE.checkSignatures(h, abi.encode(netU, netV), proof);
        if (netU > 0) cU.release(netU); if (netV > 0) cV.release(netV);
        if (netU > 0) { uint256 a = uint256(netU) * cU.rate(); U.approve(address(V), a); uint256 b = V.balanceOf(address(this)); require(IV(address(V)).mint(a) == 0, "mint"); b = V.balanceOf(address(this)) - b; V.approve(address(cV), b); cV.wrap(address(this), b); }
        if (netV > 0) { uint256 b = U.balanceOf(address(this)); require(IV(address(V)).redeem(uint256(netV) * cV.rate()) == 0, "redeem"); b = U.balanceOf(address(this)) - b; U.approve(address(cU), b); cU.wrap(address(this), b); }
        e.state = 2;
    }
    /// decryption never answered: anyone returns a member's exact encrypted deposit; no decryption needed
    function refund(uint256 i, address who) external {
        E storage e = ep[i]; require(e.state == 1 && block.timestamp >= e.deadline, "wait");
        euint64 j = joinOf[i][who]; euint64 o = exitOf[i][who];
        if (FHE.isInitialized(j)) { joinOf[i][who] = euint64.wrap(0); FHE.allowTransient(j, address(cU)); cU.confidentialTransfer(who, j); }
        if (FHE.isInitialized(o)) { exitOf[i][who] = euint64.wrap(0); FHE.allowTransient(o, address(cV)); cV.confidentialTransfer(who, o); }
    }
    function claim(uint256 i, address who) external { // callable by anyone, pays only the member
        E storage e = ep[i]; require(e.state == 2, "state");
        euint64 j = joinOf[i][who]; euint64 o = exitOf[i][who];
        if (FHE.isInitialized(j)) { joinOf[i][who] = euint64.wrap(0); euint64 s = _conv(j, e.sPerU); FHE.allowTransient(s, address(cV)); cV.confidentialTransfer(who, s); }
        if (FHE.isInitialized(o)) { exitOf[i][who] = euint64.wrap(0); euint64 u = _conv(o, e.uPerS); FHE.allowTransient(u, address(cU)); cU.confidentialTransfer(who, u); }
    }
}
