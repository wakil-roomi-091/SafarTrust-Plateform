// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ISafarTrustEscrow {
    function acceptBooking(uint256 bookingId) external;
    function startService(uint256 bookingId) external;
    function confirmCompletion(uint256 bookingId) external;
    function withdraw() external;
}

/**
 * @dev Test-only mock contract used to verify ReentrancyGuard and
 *      pull-payment fallback behavior in SafarTrustEscrow.
 */
contract ReentrantAttacker {
    ISafarTrustEscrow public immutable escrow;
    uint256 public targetBookingId;
    bool public attackOnReceive;
    bool public rejectReceive;

    constructor(address escrowAddress) {
        escrow = ISafarTrustEscrow(escrowAddress);
    }

    function setTarget(uint256 bookingId, bool shouldAttack, bool shouldReject) external {
        targetBookingId = bookingId;
        attackOnReceive = shouldAttack;
        rejectReceive = shouldReject;
    }

    function accept(uint256 bookingId) external {
        escrow.acceptBooking(bookingId);
    }

    function start(uint256 bookingId) external {
        escrow.startService(bookingId);
    }

    function confirm(uint256 bookingId) external {
        escrow.confirmCompletion(bookingId);
    }

    function claimWithdrawal() external {
        escrow.withdraw();
    }

    receive() external payable {
        if (rejectReceive) {
            revert("Rejecting AVAX");
        }
        if (attackOnReceive) {
            attackOnReceive = false;
            escrow.withdraw();
        }
    }
}
