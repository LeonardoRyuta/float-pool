// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984Receiver} from "@openzeppelin/confidential-contracts/interfaces/IERC7984Receiver.sol";

/// @title The Float round engine
/// @notice Units: a "dollar unit" is one unit of the private-dollar wrapper (6 decimals); a "share unit" is one unit of
/// the wrapped vToken (6 decimals, 100 raw vU).
interface IFloatPool is IERC7984Receiver {
    struct Round {
        uint8 state; // 0 open, 1 closed (awaiting decryption), 2 settled
        uint32 members; // addresses with a pending join or exit while the round was open; the amount may be zero
        uint64 closedAt;
        uint64 deadline; // settle strictly before; rescue from this time on
        uint256 rateAtClose; // vToken.exchangeRateCurrent() read in close()
        uint64 sharesPerDollar; // share units per dollar unit, scaled 1e9, buffer applied
        uint64 dollarsPerShare; // dollar units per share unit, scaled 1e9, buffer applied
        bytes32 netSupplyHandle; // euint64 in dollar units, publicly decryptable after close
        bytes32 netRedeemHandle; // euint64 in share units; at most one of the two is non-zero
        uint64 netSupply; // clear value, set by settle
        uint64 netRedeem; // clear value, set by settle
        uint64 closedBlock; // breadcrumb: block of close()
        uint64 settledBlock; // breadcrumb: block of settle()
    }

    /// @dev Never carries an amount.
    event Joined(uint256 indexed round, address indexed member);
    event Left(uint256 indexed round, address indexed member);
    event PendingWithdrawn(uint256 indexed round, address indexed member);
    event RoundClosed(
        uint256 indexed round,
        uint32 members,
        uint64 sharesPerDollar,
        uint64 dollarsPerShare,
        bytes32 netSupplyHandle,
        bytes32 netRedeemHandle,
        uint64 deadline
    );
    event RoundSettled(
        uint256 indexed round,
        uint64 netSupply,
        uint64 netRedeem,
        uint256 vTokensMinted,
        uint256 underlyingRedeemed
    );
    event Claimed(uint256 indexed round, address indexed member);
    event Rescued(uint256 indexed round, address indexed member);

    error RoundHeld(uint256 members, uint256 minMembers);
    /// @dev Venus's rate rose above the buffer after close. The round goes to rescue after the deadline.
    error RateMoved(uint256 rateAtClose, uint256 rateNow);
    error WrongState(uint256 round, uint8 state);
    error TooLate(uint256 round);
    error TooEarly(uint256 round);
    error OnlyToken();
    /// @dev The caller has nothing in the open round: never joined, already taken back, or the round has just closed.
    error NothingPending(uint256 round);
    error VenusError(uint256 code);
    /// @dev Venus returned less than the pinned rates promise to members (a fee, or a rate that fell). Same way out as
    /// RateMoved. In share units after a supply, dollar units after a redeem.
    error VenusShortfall(uint256 received, uint256 needed);
    error InvalidConfig();

    /// @notice FloatWrapper over the test dollar U.
    function dollars() external view returns (address);
    /// @notice FloatWrapper over Venus vU.
    function shares() external view returns (address);
    function underlying() external view returns (address);
    function vToken() external view returns (address);
    /// @notice A round with fewer members cannot close.
    /// @dev Counts addresses, not people or deposits. A seat can be taken with an encrypted zero, which the pool cannot
    /// see, so this is not a guarantee that three real amounts are mixed.
    function minMembers() external view returns (uint32);
    /// @notice Seconds after close at which settling ends and rescue begins.
    function rescueDelay() external view returns (uint64);
    /// @notice Parts per million withheld from both pinned rates, and the largest rate rise settle accepts.
    function bufferPpm() external view returns (uint32);
    /// @notice The open round. The first round is 1.
    function currentRound() external view returns (uint256);
    function rounds(uint256 id) external view returns (Round memory);
    function membersOf(uint256 id) external view returns (address[] memory);
    /// @notice Ciphertext handles of a member's unpaid join (dollar units) and exit (share units). Zero when none.
    /// Only the member can decrypt them.
    function pendingOf(uint256 id, address member) external view returns (bytes32 joinHandle, bytes32 exitHandle);
    /// @notice Ciphertext handles of a round's join total (dollar units) and exit total (share units). Zero when none.
    /// This contract never allows a total to anyone else and never marks one publicly decryptable: check it in Zama's
    /// access control list with `isAllowedForDecryption(handle)` and `persistAllowed(handle, account)`.
    /// @dev One exception, outside this contract's control: a member that is alone on a side can publish that total, or
    /// let others read it, by computing the same ciphertext in the same block (a member that is a contract can do it in
    /// the joining transaction). The value is that member's own amount. The next join or leave on that side makes a new
    /// handle, which the member cannot reach.
    function totalsOf(uint256 id) external view returns (bytes32 joinTotalHandle, bytes32 exitTotalHandle);
    /// @notice Breadcrumbs of one member in one round.
    /// @return kinds Bit 0 joined, bit 1 left. Kept after claim and rescue, cleared by a take-back.
    /// @return lastActionBlock Block of the member's latest join, leave or take-back in this round.
    /// @return claimedBlock Block in which the member was paid, by claim or by rescue.
    function memberInfo(
        uint256 id,
        address member
    ) external view returns (uint8 kinds, uint64 lastActionBlock, uint64 claimedBlock);

    /// @notice Called by the two wrappers on `confidentialTransferAndCall`: private dollars join, pool shares leave.
    /// The pool counts the amount that really moved, which is an encrypted zero when the sender had less.
    /// @dev The amount enters the round that is open when the transaction lands, which may be later than the one the
    /// sender saw. Read the round from the Joined or Left event.
    function onConfidentialTransferReceived(
        address operator,
        address from,
        euint64 amount,
        bytes calldata data
    ) external returns (ebool);

    /// @notice Open round only: returns the caller's exact pending amounts and removes the caller from the round.
    /// Reverts NothingPending if the caller has nothing in the open round, so a take-back that lands after `close` fails
    /// visibly; that amount is then paid by `claim`, or by `rescue` after the deadline.
    function withdrawPending() external;

    /// @notice Anyone: nets joins against exits under encryption, makes the net (and no total) decryptable, opens the next
    /// round.
    /// @dev The net is public from here on, for good, whether or not the round is ever settled: settling needs the clear
    /// net, and a ciphertext once marked publicly decryptable stays so. After a refused round, members who join again
    /// with the same amounts let anyone work out what a newcomer added, by subtracting the two nets. Change the amount.
    /// Anyone can close as soon as enough members are in, also while Zama's network cannot decrypt; the members then wait
    /// for the deadline and are paid back by `rescue`.
    function close() external;

    /// @notice Anyone, before the deadline: moves exactly the decrypted net to or from Venus.
    /// @dev When Venus itself refuses (its supply cap, or no cash) this reverts with VenusError or with Venus's own
    /// `Error(string)`, and the round goes to rescue.
    /// @param decryptionProof Signatures of Zama's key network over the two net handles and these clear values.
    function settle(uint256 id, uint64 netSupply, uint64 netRedeem, bytes calldata decryptionProof) external;

    /// @notice Anyone, after settlement: pays `member` (only) at the rates pinned at close. Pays once.
    function claim(uint256 id, address member) external;

    /// @notice Anyone, after the deadline of a round that was not settled: returns `member`'s exact pending amounts.
    /// Needs no decryption. Pays once. The round's net stays public; see `close`.
    function rescue(uint256 id, address member) external;
}
