// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title SafarTrustEscrow
 * @notice Non-custodial AVAX escrow, dual-confirmed service completion,
 *         2-of-3 arbitration, deadlock mutual settlement, and verified reviews
 *         for SafarTrust (Hackathon MVP).
 * @dev Arbitrator selection in this MVP uses a demo-only deterministic rotating
 *      cursor over `arbitratorPool`. This is NOT secure randomness and is
 *      predictable. Production deployments must integrate Chainlink VRF v2.5
 *      (`VRFCoordinatorV2_5`) to select arbitrators asynchronously.
 */
contract SafarTrustEscrow is Ownable, ReentrancyGuard {
    uint64 public constant PAYMENT_WINDOW = 15 minutes;
    uint64 public constant ARBITRATION_VOTING_WINDOW = 7 days;
    uint8 public constant MAX_ARBITRATION_ROUNDS = 3;
    uint256 public constant MIN_ARBITRATOR_POOL_SIZE = 5;

    enum BookingStatus {
        Created,
        Accepted,
        Funded,
        InService,
        Completed,
        Released,
        Cancelled,
        Expired,
        Disputed,
        Arbitration,
        Refunded,
        Deadlocked,
        DeadlockSettled
    }

    enum VoteChoice {
        None,
        ReleaseToProvider,
        RefundToTourist
    }

    struct Booking {
        uint256 id;
        address tourist;
        address provider;
        uint256 amount;
        uint64 serviceStartTime;
        uint64 serviceEndTime;
        uint64 cancellationCutoffTime;
        uint64 acceptedAt;
        uint64 paymentDeadline;
        bytes32 termsHash;
        BookingStatus status;
        bool providerConfirmed;
        bool touristConfirmed;
        bool settled;
        bool hasReviewed;
    }

    struct Dispute {
        uint256 bookingId;
        address openedBy;
        uint64 openedAt;
        uint64 votingDeadline;
        bytes32 reasonHash;
        uint8 round;
        uint8 releaseVotes;
        uint8 refundVotes;
        address[3] arbitrators;
    }

    struct DeadlockProposal {
        address proposer;
        uint256 touristAmount;
        uint256 providerAmount;
        bool active;
    }

    struct Review {
        address tourist;
        address provider;
        uint8 rating;
        bytes32 reviewHash;
        uint64 createdAt;
    }

    uint256 public nextBookingId = 1;

    mapping(uint256 => Booking) private bookings;
    mapping(uint256 => Dispute) private disputes;
    mapping(uint256 => DeadlockProposal) public deadlockProposals;
    mapping(uint256 => Review) public reviews;

    // bookingId => round => arbitrator => voted
    mapping(uint256 => mapping(uint8 => mapping(address => bool))) public hasVoted;
    mapping(uint256 => mapping(uint8 => mapping(address => VoteChoice))) public voteOf;
    // bookingId => arbitrator => excluded after inactivity in a previous round
    mapping(uint256 => mapping(address => bool)) public excludedFromDispute;

    // Pull-payment fallback balances if a recipient reverts on direct transfer
    mapping(address => uint256) public pendingWithdrawals;

    // Arbitrator pool curated by Ownable Pool Curator (cannot touch escrow funds)
    address[] private arbitratorPool;
    mapping(address => bool) public isArbitrator;
    uint256 private selectionCursor;

    // Events
    event ArbitratorAdded(address indexed arbitrator);
    event ArbitratorRemoved(address indexed arbitrator);

    event BookingCreated(
        uint256 indexed bookingId,
        address indexed tourist,
        address indexed provider,
        uint256 amount,
        uint64 serviceStartTime,
        uint64 serviceEndTime,
        uint64 cancellationCutoffTime,
        bytes32 termsHash
    );
    event BookingAccepted(uint256 indexed bookingId, uint64 acceptedAt, uint64 paymentDeadline);
    event BookingDeclined(uint256 indexed bookingId, address indexed provider);
    event BookingFunded(uint256 indexed bookingId, address indexed tourist, uint256 amount);
    event BookingExpired(uint256 indexed bookingId);
    event BookingCancelled(uint256 indexed bookingId, address indexed cancelledBy);
    event ServiceStarted(uint256 indexed bookingId, uint64 startedAt);
    event CompletionConfirmed(uint256 indexed bookingId, address indexed confirmedBy);
    event BookingCompleted(uint256 indexed bookingId);

    event FundsReleased(uint256 indexed bookingId, address indexed provider, uint256 amount);
    event FundsRefunded(uint256 indexed bookingId, address indexed tourist, uint256 amount);
    event WithdrawalCredited(address indexed recipient, uint256 amount);
    event WithdrawalClaimed(address indexed recipient, uint256 amount);

    event DisputeOpened(uint256 indexed bookingId, address indexed openedBy, bytes32 reasonHash);
    event ArbitratorsAssigned(
        uint256 indexed bookingId,
        uint8 indexed round,
        address[3] arbitrators,
        uint64 votingDeadline
    );
    event VoteCast(
        uint256 indexed bookingId,
        uint8 indexed round,
        address indexed arbitrator,
        VoteChoice vote
    );
    event DisputeResolved(uint256 indexed bookingId, BookingStatus outcome);
    event DisputeDeadlocked(uint256 indexed bookingId, uint8 finalRound);
    event DeadlockSettlementProposed(
        uint256 indexed bookingId,
        address indexed proposer,
        uint256 touristAmount,
        uint256 providerAmount
    );
    event DeadlockSettlementAccepted(
        uint256 indexed bookingId,
        uint256 touristAmount,
        uint256 providerAmount
    );

    event ReviewSubmitted(
        uint256 indexed bookingId,
        address indexed tourist,
        address indexed provider,
        uint8 rating,
        bytes32 reviewHash
    );

    // Custom Errors
    error InvalidAddress();
    error InvalidAmount();
    error InvalidTimestamps();
    error InvalidStatus();
    error OnlyTourist();
    error OnlyProvider();
    error OnlyParticipant();
    error PaymentWindowExpired();
    error PaymentWindowStillOpen();
    error ServiceNotStartedYet();
    error ServiceWindowEnded();
    error CancellationCutoffPassed();
    error AlreadyConfirmed();
    error AlreadySettled();
    error InsufficientArbitrators();
    error MinArbitratorPoolReached();
    error OnlyAssignedArbitrator();
    error ArbitratorConflictOfInterest();
    error AlreadyVoted();
    error InvalidVote();
    error VotingWindowClosed();
    error VotingWindowStillOpen();
    error InvalidDeadlockSplit();
    error NoActiveProposal();
    error ProposalMismatch();
    error CannotAcceptOwnProposal();
    error NotEligibleForReview();
    error AlreadyReviewed();
    error InvalidRating();
    error ArbitratorAlreadyExists();
    error ArbitratorNotFound();
    error NothingToWithdraw();
    error TransferFailed();

    constructor() Ownable(msg.sender) {}

    // -------------------------------------------------------------------------
    // Pool Curator Management (Strictly limited to arbitrator pool membership)
    // -------------------------------------------------------------------------

    function addArbitrator(address arbitrator) external onlyOwner {
        if (arbitrator == address(0)) revert InvalidAddress();
        if (isArbitrator[arbitrator]) revert ArbitratorAlreadyExists();
        isArbitrator[arbitrator] = true;
        arbitratorPool.push(arbitrator);
        emit ArbitratorAdded(arbitrator);
    }

    /**
     * @dev Removes an arbitrator from future dispute assignments.
     *      Enforces MIN_ARBITRATOR_POOL_SIZE so disputes cannot be DoS-ed.
     *      Does NOT revoke voting rights of an arbitrator already assigned
     *      to an active round, preventing silent curator interference.
     */
    function removeArbitrator(address arbitrator) external onlyOwner {
        if (!isArbitrator[arbitrator]) revert ArbitratorNotFound();
        uint256 len = arbitratorPool.length;
        if (len <= MIN_ARBITRATOR_POOL_SIZE) revert MinArbitratorPoolReached();

        isArbitrator[arbitrator] = false;
        for (uint256 i = 0; i < len; i++) {
            if (arbitratorPool[i] == arbitrator) {
                arbitratorPool[i] = arbitratorPool[len - 1];
                arbitratorPool.pop();
                break;
            }
        }
        emit ArbitratorRemoved(arbitrator);
    }

    function getArbitratorPool() external view returns (address[] memory) {
        return arbitratorPool;
    }

    function getBooking(uint256 bookingId) external view returns (Booking memory) {
        return bookings[bookingId];
    }

    function getDispute(uint256 bookingId) external view returns (Dispute memory) {
        return disputes[bookingId];
    }

    // -------------------------------------------------------------------------
    // Booking & Escrow Lifecycle
    // -------------------------------------------------------------------------

    function createBooking(
        address provider,
        uint256 amount,
        uint64 serviceStartTime,
        uint64 serviceEndTime,
        uint64 cancellationCutoffTime,
        bytes32 termsHash
    ) external returns (uint256 bookingId) {
        if (provider == address(0) || provider == msg.sender) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (
            serviceStartTime <= block.timestamp ||
            serviceEndTime <= serviceStartTime ||
            cancellationCutoffTime > serviceStartTime
        ) {
            revert InvalidTimestamps();
        }

        bookingId = nextBookingId++;
        Booking storage b = bookings[bookingId];
        b.id = bookingId;
        b.tourist = msg.sender;
        b.provider = provider;
        b.amount = amount;
        b.serviceStartTime = serviceStartTime;
        b.serviceEndTime = serviceEndTime;
        b.cancellationCutoffTime = cancellationCutoffTime;
        b.termsHash = termsHash;
        b.status = BookingStatus.Created;

        emit BookingCreated(
            bookingId,
            msg.sender,
            provider,
            amount,
            serviceStartTime,
            serviceEndTime,
            cancellationCutoffTime,
            termsHash
        );
    }

    function acceptBooking(uint256 bookingId) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.provider) revert OnlyProvider();
        if (b.status != BookingStatus.Created) revert InvalidStatus();

        uint64 nowTs = uint64(block.timestamp);
        b.status = BookingStatus.Accepted;
        b.acceptedAt = nowTs;
        b.paymentDeadline = nowTs + PAYMENT_WINDOW;

        emit BookingAccepted(bookingId, nowTs, b.paymentDeadline);
    }

    function declineBooking(uint256 bookingId) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.provider) revert OnlyProvider();
        if (b.status != BookingStatus.Created) revert InvalidStatus();

        b.status = BookingStatus.Cancelled;
        emit BookingDeclined(bookingId, msg.sender);
    }

    function expireUnpaidBooking(uint256 bookingId) external {
        Booking storage b = bookings[bookingId];
        if (b.status != BookingStatus.Accepted) revert InvalidStatus();
        if (block.timestamp <= b.paymentDeadline) revert PaymentWindowStillOpen();

        b.status = BookingStatus.Expired;
        emit BookingExpired(bookingId);
    }

    function fundBooking(uint256 bookingId) external payable nonReentrant {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.tourist) revert OnlyTourist();
        if (b.status != BookingStatus.Accepted) revert InvalidStatus();
        if (block.timestamp > b.paymentDeadline) revert PaymentWindowExpired();
        if (msg.value != b.amount) revert InvalidAmount();

        b.status = BookingStatus.Funded;
        emit BookingFunded(bookingId, msg.sender, msg.value);
    }

    function startService(uint256 bookingId) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.provider) revert OnlyProvider();
        if (b.status != BookingStatus.Funded) revert InvalidStatus();
        if (block.timestamp < b.serviceStartTime) revert ServiceNotStartedYet();
        if (block.timestamp > b.serviceEndTime) revert ServiceWindowEnded();

        b.status = BookingStatus.InService;
        emit ServiceStarted(bookingId, uint64(block.timestamp));
    }

    function confirmCompletion(uint256 bookingId) external nonReentrant {
        Booking storage b = bookings[bookingId];
        if (b.status != BookingStatus.InService) revert InvalidStatus();
        if (b.settled) revert AlreadySettled();

        if (msg.sender == b.tourist) {
            if (b.touristConfirmed) revert AlreadyConfirmed();
            b.touristConfirmed = true;
        } else if (msg.sender == b.provider) {
            if (b.providerConfirmed) revert AlreadyConfirmed();
            b.providerConfirmed = true;
        } else {
            revert OnlyParticipant();
        }

        emit CompletionConfirmed(bookingId, msg.sender);

        if (b.touristConfirmed && b.providerConfirmed) {
            b.status = BookingStatus.Completed;
            emit BookingCompleted(bookingId);

            b.status = BookingStatus.Released;
            b.settled = true;
            emit FundsReleased(bookingId, b.provider, b.amount);

            _safeTransfer(b.provider, b.amount);
        }
    }

    function cancelBooking(uint256 bookingId) external nonReentrant {
        Booking storage b = bookings[bookingId];
        if (b.settled) revert AlreadySettled();

        if (b.status == BookingStatus.Created || b.status == BookingStatus.Accepted) {
            if (msg.sender != b.tourist) revert OnlyTourist();
            b.status = BookingStatus.Cancelled;
            emit BookingCancelled(bookingId, msg.sender);
            return;
        }

        if (b.status == BookingStatus.Funded) {
            if (msg.sender == b.provider) {
                b.status = BookingStatus.Refunded;
                b.settled = true;
                emit BookingCancelled(bookingId, msg.sender);
                emit FundsRefunded(bookingId, b.tourist, b.amount);
                _safeTransfer(b.tourist, b.amount);
                return;
            }
            if (msg.sender == b.tourist) {
                if (block.timestamp > b.cancellationCutoffTime) {
                    revert CancellationCutoffPassed();
                }
                b.status = BookingStatus.Refunded;
                b.settled = true;
                emit BookingCancelled(bookingId, msg.sender);
                emit FundsRefunded(bookingId, b.tourist, b.amount);
                _safeTransfer(b.tourist, b.amount);
                return;
            }
            revert OnlyParticipant();
        }

        revert InvalidStatus();
    }

    // -------------------------------------------------------------------------
    // Disputes & 2-of-3 Arbitration (Demo-Only Deterministic Selection)
    // -------------------------------------------------------------------------

    function openDispute(uint256 bookingId, bytes32 reasonHash) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.tourist && msg.sender != b.provider) revert OnlyParticipant();
        if (b.settled) revert AlreadySettled();
        if (b.status != BookingStatus.Funded && b.status != BookingStatus.InService) {
            revert InvalidStatus();
        }

        b.status = BookingStatus.Disputed;
        emit DisputeOpened(bookingId, msg.sender, reasonHash);

        // Demo-only synchronous arbitrator selection (not secure randomness).
        // Future production integration: request Chainlink VRF v2.5 here and
        // assign arbitrators asynchronously in fulfillRandomWords.
        address[3] memory selected = _selectArbitrators(bookingId, b.tourist, b.provider, false);
        uint64 deadline = uint64(block.timestamp) + ARBITRATION_VOTING_WINDOW;

        Dispute storage d = disputes[bookingId];
        d.bookingId = bookingId;
        d.openedBy = msg.sender;
        d.openedAt = uint64(block.timestamp);
        d.votingDeadline = deadline;
        d.reasonHash = reasonHash;
        d.round = 1;
        d.releaseVotes = 0;
        d.refundVotes = 0;
        d.arbitrators = selected;

        b.status = BookingStatus.Arbitration;
        emit ArbitratorsAssigned(bookingId, 1, selected, deadline);
    }

    function castVote(uint256 bookingId, VoteChoice vote) external nonReentrant {
        Booking storage b = bookings[bookingId];
        if (b.status != BookingStatus.Arbitration) revert InvalidStatus();
        if (b.settled) revert AlreadySettled();
        if (vote != VoteChoice.ReleaseToProvider && vote != VoteChoice.RefundToTourist) {
            revert InvalidVote();
        }

        Dispute storage d = disputes[bookingId];
        if (block.timestamp > d.votingDeadline) revert VotingWindowClosed();
        if (msg.sender == b.tourist || msg.sender == b.provider) {
            revert ArbitratorConflictOfInterest();
        }
        if (!_isAssignedArbitrator(d.arbitrators, msg.sender)) {
            revert OnlyAssignedArbitrator();
        }
        if (hasVoted[bookingId][d.round][msg.sender]) revert AlreadyVoted();

        hasVoted[bookingId][d.round][msg.sender] = true;
        voteOf[bookingId][d.round][msg.sender] = vote;

        if (vote == VoteChoice.ReleaseToProvider) {
            d.releaseVotes += 1;
        } else {
            d.refundVotes += 1;
        }

        emit VoteCast(bookingId, d.round, msg.sender, vote);

        if (d.releaseVotes == 2) {
            b.status = BookingStatus.Released;
            b.settled = true;
            emit DisputeResolved(bookingId, BookingStatus.Released);
            emit FundsReleased(bookingId, b.provider, b.amount);
            _safeTransfer(b.provider, b.amount);
        } else if (d.refundVotes == 2) {
            b.status = BookingStatus.Refunded;
            b.settled = true;
            emit DisputeResolved(bookingId, BookingStatus.Refunded);
            emit FundsRefunded(bookingId, b.tourist, b.amount);
            _safeTransfer(b.tourist, b.amount);
        }
    }

    function replaceInactiveArbitrators(uint256 bookingId) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.tourist && msg.sender != b.provider) revert OnlyParticipant();
        if (b.status != BookingStatus.Arbitration) revert InvalidStatus();
        if (b.settled) revert AlreadySettled();

        Dispute storage d = disputes[bookingId];
        if (block.timestamp <= d.votingDeadline) revert VotingWindowStillOpen();

        if (d.round >= MAX_ARBITRATION_ROUNDS) {
            b.status = BookingStatus.Deadlocked;
            emit DisputeDeadlocked(bookingId, d.round);
            return;
        }

        // Mark inactive arbitrators from the expired round as permanently excluded for this dispute
        uint8 expiredRound = d.round;
        for (uint256 i = 0; i < 3; i++) {
            address arb = d.arbitrators[i];
            if (!hasVoted[bookingId][expiredRound][arb]) {
                excludedFromDispute[bookingId][arb] = true;
            }
        }

        uint8 nextRound = expiredRound + 1;
        address[3] memory selected = _selectArbitrators(
            bookingId,
            b.tourist,
            b.provider,
            true
        );
        uint64 newDeadline = uint64(block.timestamp) + ARBITRATION_VOTING_WINDOW;

        d.round = nextRound;
        d.releaseVotes = 0;
        d.refundVotes = 0;
        d.votingDeadline = newDeadline;
        d.arbitrators = selected;

        emit ArbitratorsAssigned(bookingId, nextRound, selected, newDeadline);
    }

    // -------------------------------------------------------------------------
    // Deadlock Fallback (Mutual Settlement Only)
    // -------------------------------------------------------------------------

    function proposeDeadlockSettlement(
        uint256 bookingId,
        uint256 touristAmount,
        uint256 providerAmount
    ) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.tourist && msg.sender != b.provider) revert OnlyParticipant();
        if (b.status != BookingStatus.Deadlocked) revert InvalidStatus();
        if (b.settled) revert AlreadySettled();
        if (touristAmount + providerAmount != b.amount) revert InvalidDeadlockSplit();

        deadlockProposals[bookingId] = DeadlockProposal({
            proposer: msg.sender,
            touristAmount: touristAmount,
            providerAmount: providerAmount,
            active: true
        });

        emit DeadlockSettlementProposed(bookingId, msg.sender, touristAmount, providerAmount);
    }

    function acceptDeadlockSettlement(
        uint256 bookingId,
        uint256 expectedTouristAmount,
        uint256 expectedProviderAmount
    ) external nonReentrant {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.tourist && msg.sender != b.provider) revert OnlyParticipant();
        if (b.status != BookingStatus.Deadlocked) revert InvalidStatus();
        if (b.settled) revert AlreadySettled();

        DeadlockProposal storage p = deadlockProposals[bookingId];
        if (!p.active) revert NoActiveProposal();
        if (msg.sender == p.proposer) revert CannotAcceptOwnProposal();
        if (
            p.touristAmount != expectedTouristAmount ||
            p.providerAmount != expectedProviderAmount
        ) {
            revert ProposalMismatch();
        }

        uint256 touristAmount = p.touristAmount;
        uint256 providerAmount = p.providerAmount;

        p.active = false;
        b.settled = true;
        b.status = BookingStatus.DeadlockSettled;

        emit DeadlockSettlementAccepted(bookingId, touristAmount, providerAmount);

        if (touristAmount > 0) {
            emit FundsRefunded(bookingId, b.tourist, touristAmount);
            _safeTransfer(b.tourist, touristAmount);
        }
        if (providerAmount > 0) {
            emit FundsReleased(bookingId, b.provider, providerAmount);
            _safeTransfer(b.provider, providerAmount);
        }
    }

    // -------------------------------------------------------------------------
    // Reviews (Strictly Mutually Completed Bookings Only)
    // -------------------------------------------------------------------------

    function submitReview(
        uint256 bookingId,
        uint8 rating,
        bytes32 reviewHash
    ) external {
        Booking storage b = bookings[bookingId];
        if (msg.sender != b.tourist) revert OnlyTourist();
        if (
            b.status != BookingStatus.Released ||
            !b.providerConfirmed ||
            !b.touristConfirmed
        ) {
            revert NotEligibleForReview();
        }
        if (b.hasReviewed) revert AlreadyReviewed();
        if (rating < 1 || rating > 5) revert InvalidRating();

        b.hasReviewed = true;
        reviews[bookingId] = Review({
            tourist: msg.sender,
            provider: b.provider,
            rating: rating,
            reviewHash: reviewHash,
            createdAt: uint64(block.timestamp)
        });

        emit ReviewSubmitted(bookingId, msg.sender, b.provider, rating, reviewHash);
    }

    // -------------------------------------------------------------------------
    // Pull-Payment Withdrawal & Internal Helpers
    // -------------------------------------------------------------------------

    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        pendingWithdrawals[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit WithdrawalClaimed(msg.sender, amount);
    }

    function _safeTransfer(address recipient, uint256 amount) internal {
        (bool ok, ) = payable(recipient).call{value: amount}("");
        if (!ok) {
            pendingWithdrawals[recipient] += amount;
            emit WithdrawalCredited(recipient, amount);
        }
    }

    function _isAssignedArbitrator(
        address[3] memory arbitrators,
        address account
    ) internal pure returns (bool) {
        return
            arbitrators[0] == account ||
            arbitrators[1] == account ||
            arbitrators[2] == account;
    }

    /**
     * @dev Demo-only deterministic rotating cursor selection.
     *      NOT secure randomness; predictable from on-chain state.
     *      Never silently reselects excluded inactive arbitrators; reverts with
     *      InsufficientArbitrators if fewer than 3 eligible candidates exist.
     */
    function _selectArbitrators(
        uint256 bookingId,
        address tourist,
        address provider,
        bool checkExcluded
    ) internal returns (address[3] memory selected) {
        uint256 poolLen = arbitratorPool.length;
        if (poolLen < 3) revert InsufficientArbitrators();

        uint256 found = _scanPool(
            bookingId,
            tourist,
            provider,
            checkExcluded,
            selected
        );

        if (found < 3) revert InsufficientArbitrators();
    }

    function _scanPool(
        uint256 bookingId,
        address tourist,
        address provider,
        bool checkExcluded,
        address[3] memory outSelected
    ) internal returns (uint256 found) {
        uint256 poolLen = arbitratorPool.length;
        uint256 cursor = selectionCursor % poolLen;
        for (uint256 i = 0; i < poolLen && found < 3; i++) {
            uint256 idx = (cursor + i) % poolLen;
            address candidate = arbitratorPool[idx];

            if (candidate == tourist || candidate == provider) continue;
            if (checkExcluded && excludedFromDispute[bookingId][candidate]) continue;

            bool duplicate = false;
            for (uint256 j = 0; j < found; j++) {
                if (outSelected[j] == candidate) {
                    duplicate = true;
                    break;
                }
            }
            if (duplicate) continue;

            outSelected[found] = candidate;
            found++;
            selectionCursor = (idx + 1) % poolLen;
        }
    }
}
