const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("SafarTrustEscrow", function () {
  const AMOUNT = ethers.parseEther("1.5");
  const TERMS_HASH = ethers.keccak256(ethers.toUtf8Bytes("itinerary-v1"));
  const REASON_HASH = ethers.keccak256(ethers.toUtf8Bytes("dispute-evidence-v1"));
  const REVIEW_HASH = ethers.keccak256(ethers.toUtf8Bytes("great-trip"));

  async function deployFixture() {
    const signers = await ethers.getSigners();
    const [owner, tourist, provider, ...rest] = signers;
    const arbitrators = rest.slice(0, 9);
    const outsider = rest[9];

    const Escrow = await ethers.getContractFactory("SafarTrustEscrow");
    const escrow = await Escrow.deploy();

    for (const arb of arbitrators) {
      await escrow.connect(owner).addArbitrator(arb.address);
    }

    const now = await time.latest();
    const cancellationCutoff = now + 3600; // +1h
    const serviceStart = now + 7200; // +2h
    const serviceEnd = now + 14400; // +4h

    return {
      escrow,
      owner,
      tourist,
      provider,
      arbitrators,
      outsider,
      cancellationCutoff,
      serviceStart,
      serviceEnd,
    };
  }

  async function createAndFundBooking(fix) {
    const { escrow, tourist, provider, serviceStart, serviceEnd, cancellationCutoff } = fix;
    await escrow
      .connect(tourist)
      .createBooking(
        provider.address,
        AMOUNT,
        serviceStart,
        serviceEnd,
        cancellationCutoff,
        TERMS_HASH
      );
    const bookingId = 1n;
    await escrow.connect(provider).acceptBooking(bookingId);
    await escrow.connect(tourist).fundBooking(bookingId, { value: AMOUNT });
    return bookingId;
  }

  describe("1. Normal Booking, Escrow, Dual Completion & Release", function () {
    it("completes full lifecycle Created -> Accepted -> Funded -> InService -> Released", async function () {
      const fix = await deployFixture();
      const { escrow, tourist, provider, serviceStart, serviceEnd, cancellationCutoff } = fix;

      await expect(
        escrow
          .connect(tourist)
          .createBooking(
            provider.address,
            AMOUNT,
            serviceStart,
            serviceEnd,
            cancellationCutoff,
            TERMS_HASH
          )
      ).to.emit(escrow, "BookingCreated");

      await escrow.connect(provider).acceptBooking(1);
      let b = await escrow.getBooking(1);
      expect(b.status).to.equal(1); // Accepted

      await escrow.connect(tourist).fundBooking(1, { value: AMOUNT });
      b = await escrow.getBooking(1);
      expect(b.status).to.equal(2); // Funded
      expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT);

      await time.increaseTo(serviceStart);
      await escrow.connect(provider).startService(1);
      b = await escrow.getBooking(1);
      expect(b.status).to.equal(3); // InService

      // Provider confirms first -> still InService
      await escrow.connect(provider).confirmCompletion(1);
      b = await escrow.getBooking(1);
      expect(b.status).to.equal(3);
      expect(b.providerConfirmed).to.be.true;
      expect(b.touristConfirmed).to.be.false;

      // Double confirmation by same party reverts
      await expect(
        escrow.connect(provider).confirmCompletion(1)
      ).to.be.revertedWithCustomError(escrow, "AlreadyConfirmed");

      // Tourist confirms second -> Completed & Released
      await expect(escrow.connect(tourist).confirmCompletion(1))
        .to.emit(escrow, "BookingCompleted")
        .withArgs(1)
        .and.to.emit(escrow, "FundsReleased")
        .withArgs(1, provider.address, AMOUNT);

      b = await escrow.getBooking(1);
      expect(b.status).to.equal(5); // Released
      expect(b.settled).to.be.true;
      expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
    });

    it("rejects funding with incorrect AVAX amount", async function () {
      const fix = await deployFixture();
      const { escrow, tourist, provider, serviceStart, serviceEnd, cancellationCutoff } = fix;
      await escrow
        .connect(tourist)
        .createBooking(
          provider.address,
          AMOUNT,
          serviceStart,
          serviceEnd,
          cancellationCutoff,
          TERMS_HASH
        );
      await escrow.connect(provider).acceptBooking(1);

      await expect(
        escrow.connect(tourist).fundBooking(1, { value: AMOUNT - 1n })
      ).to.be.revertedWithCustomError(escrow, "InvalidAmount");
    });
  });

  describe("2. Cancellation & 15-Minute Unpaid Expiry", function () {
    it("allows tourist to cancel Created booking and provider to decline", async function () {
      const fix = await deployFixture();
      const { escrow, tourist, provider, serviceStart, serviceEnd, cancellationCutoff } = fix;

      await escrow
        .connect(tourist)
        .createBooking(
          provider.address,
          AMOUNT,
          serviceStart,
          serviceEnd,
          cancellationCutoff,
          TERMS_HASH
        );
      await escrow.connect(tourist).cancelBooking(1);
      expect((await escrow.getBooking(1)).status).to.equal(6); // Cancelled

      await escrow
        .connect(tourist)
        .createBooking(
          provider.address,
          AMOUNT,
          serviceStart,
          serviceEnd,
          cancellationCutoff,
          TERMS_HASH
        );
      await escrow.connect(provider).declineBooking(2);
      expect((await escrow.getBooking(2)).status).to.equal(6); // Cancelled
    });

    it("expires unpaid Accepted booking after 15 minutes", async function () {
      const fix = await deployFixture();
      const { escrow, tourist, provider, outsider, serviceStart, serviceEnd, cancellationCutoff } = fix;

      await escrow
        .connect(tourist)
        .createBooking(
          provider.address,
          AMOUNT,
          serviceStart,
          serviceEnd,
          cancellationCutoff,
          TERMS_HASH
        );
      await escrow.connect(provider).acceptBooking(1);

      await expect(
        escrow.connect(outsider).expireUnpaidBooking(1)
      ).to.be.revertedWithCustomError(escrow, "PaymentWindowStillOpen");

      await time.increase(15 * 60 + 1);

      await expect(
        escrow.connect(tourist).fundBooking(1, { value: AMOUNT })
      ).to.be.revertedWithCustomError(escrow, "PaymentWindowExpired");

      await expect(escrow.connect(outsider).expireUnpaidBooking(1))
        .to.emit(escrow, "BookingExpired")
        .withArgs(1);

      expect((await escrow.getBooking(1)).status).to.equal(7); // Expired
    });

    it("rejects startService after serviceEndTime (F-04)", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);
      await time.increaseTo(fix.serviceEnd + 1);
      await expect(
        fix.escrow.connect(fix.provider).startService(bookingId)
      ).to.be.revertedWithCustomError(fix.escrow, "ServiceWindowEnded");
    });

    it("enforces pre-funded cancellationCutoffTime for tourist and full refund on provider cancel", async function () {
      const fix = await deployFixture();
      const bookingId1 = await createAndFundBooking(fix);

      // Tourist cancels before cancellationCutoffTime -> Refunded
      await expect(fix.escrow.connect(fix.tourist).cancelBooking(bookingId1))
        .to.emit(fix.escrow, "FundsRefunded")
        .withArgs(bookingId1, fix.tourist.address, AMOUNT);
      expect((await fix.escrow.getBooking(bookingId1)).status).to.equal(10); // Refunded

      // Second booking: advance past cancellationCutoffTime
      await fix.escrow
        .connect(fix.tourist)
        .createBooking(
          fix.provider.address,
          AMOUNT,
          fix.serviceStart,
          fix.serviceEnd,
          fix.cancellationCutoff,
          TERMS_HASH
        );
      await fix.escrow.connect(fix.provider).acceptBooking(2);
      await fix.escrow.connect(fix.tourist).fundBooking(2, { value: AMOUNT });

      await time.increaseTo(fix.cancellationCutoff + 1);
      await expect(
        fix.escrow.connect(fix.tourist).cancelBooking(2)
      ).to.be.revertedWithCustomError(fix.escrow, "CancellationCutoffPassed");

      // Provider can still cancel pre-service for full refund
      await expect(fix.escrow.connect(fix.provider).cancelBooking(2))
        .to.emit(fix.escrow, "FundsRefunded")
        .withArgs(2, fix.tourist.address, AMOUNT);
    });
  });

  describe("3. Disputes & 2-of-3 Majority Voting", function () {
    it("resolves dispute with 2-of-3 ReleaseToProvider votes", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);

      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);
      const dispute = await fix.escrow.getDispute(bookingId);
      expect(dispute.round).to.equal(1);

      const signersByAddr = new Map(
        fix.arbitrators.map((s) => [s.address, s])
      );
      const a0 = signersByAddr.get(dispute.arbitrators[0]);
      const a1 = signersByAddr.get(dispute.arbitrators[1]);

      await fix.escrow.connect(a0).castVote(bookingId, 1); // ReleaseToProvider
      await expect(fix.escrow.connect(a1).castVote(bookingId, 1))
        .to.emit(fix.escrow, "DisputeResolved")
        .withArgs(bookingId, 5) // Released
        .and.to.emit(fix.escrow, "FundsReleased")
        .withArgs(bookingId, fix.provider.address, AMOUNT);

      expect((await fix.escrow.getBooking(bookingId)).settled).to.be.true;
    });

    it("resolves dispute with 2-of-3 RefundToTourist votes and prevents double voting / non-arbitrator voting", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);

      await fix.escrow.connect(fix.provider).openDispute(bookingId, REASON_HASH);
      const dispute = await fix.escrow.getDispute(bookingId);
      const signersByAddr = new Map(
        fix.arbitrators.map((s) => [s.address, s])
      );
      const a0 = signersByAddr.get(dispute.arbitrators[0]);
      const a1 = signersByAddr.get(dispute.arbitrators[1]);

      await expect(
        fix.escrow.connect(fix.outsider).castVote(bookingId, 2)
      ).to.be.revertedWithCustomError(fix.escrow, "OnlyAssignedArbitrator");

      await fix.escrow.connect(a0).castVote(bookingId, 2); // RefundToTourist
      await expect(
        fix.escrow.connect(a0).castVote(bookingId, 2)
      ).to.be.revertedWithCustomError(fix.escrow, "AlreadyVoted");

      await expect(fix.escrow.connect(a1).castVote(bookingId, 2))
        .to.emit(fix.escrow, "DisputeResolved")
        .withArgs(bookingId, 10) // Refunded
        .and.to.emit(fix.escrow, "FundsRefunded")
        .withArgs(bookingId, fix.tourist.address, AMOUNT);
    });

    it("never assigns or allows tourist/provider to vote even if they are in arbitratorPool", async function () {
      const fix = await deployFixture();
      // Add tourist to arbitratorPool
      await fix.escrow.connect(fix.owner).addArbitrator(fix.tourist.address);

      const bookingId = await createAndFundBooking(fix);
      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);

      const dispute = await fix.escrow.getDispute(bookingId);
      expect(dispute.arbitrators).to.not.include(fix.tourist.address);
      expect(dispute.arbitrators).to.not.include(fix.provider.address);

      await expect(
        fix.escrow.connect(fix.tourist).castVote(bookingId, 2)
      ).to.be.revertedWithCustomError(fix.escrow, "ArbitratorConflictOfInterest");
    });

    it("rejects VoteChoice.None (InvalidVote) and voting after 7-day deadline (VotingWindowClosed)", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);
      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);

      const dispute = await fix.escrow.getDispute(bookingId);
      const signersByAddr = new Map(fix.arbitrators.map((s) => [s.address, s]));
      const a0 = signersByAddr.get(dispute.arbitrators[0]);

      await expect(
        fix.escrow.connect(a0).castVote(bookingId, 0) // VoteChoice.None
      ).to.be.revertedWithCustomError(fix.escrow, "InvalidVote");

      await time.increase(7 * 24 * 3600 + 1);
      await expect(
        fix.escrow.connect(a0).castVote(bookingId, 1)
      ).to.be.revertedWithCustomError(fix.escrow, "VotingWindowClosed");
    });

    it("allows opening and resolving a dispute while booking is InService", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);

      await time.increaseTo(fix.serviceStart);
      await fix.escrow.connect(fix.provider).startService(bookingId);
      expect((await fix.escrow.getBooking(bookingId)).status).to.equal(3); // InService

      await expect(
        fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH)
      )
        .to.emit(fix.escrow, "DisputeOpened")
        .withArgs(bookingId, fix.tourist.address, REASON_HASH);

      const dispute = await fix.escrow.getDispute(bookingId);
      const signersByAddr = new Map(fix.arbitrators.map((s) => [s.address, s]));
      await fix.escrow.connect(signersByAddr.get(dispute.arbitrators[0])).castVote(bookingId, 2);
      await expect(
        fix.escrow.connect(signersByAddr.get(dispute.arbitrators[1])).castVote(bookingId, 2)
      )
        .to.emit(fix.escrow, "DisputeResolved")
        .withArgs(bookingId, 10); // Refunded
    });
  });

  describe("4. Arbitrator Inactivity, Replacement Rounds & Deadlock Mutual Settlement", function () {
    it("replaces inactive arbitrators up to MAX_ARBITRATION_ROUNDS (3) and transitions to Deadlocked", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);

      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);

      // Cannot replace before 7-day votingDeadline
      await expect(
        fix.escrow.connect(fix.tourist).replaceInactiveArbitrators(bookingId)
      ).to.be.revertedWithCustomError(fix.escrow, "VotingWindowStillOpen");

      const d1 = await fix.escrow.getDispute(bookingId);
      // Round 1 expires with 0 votes -> Round 2 (excludes Round 1 inactive arbitrators)
      await time.increase(7 * 24 * 3600 + 1);
      await expect(
        fix.escrow.connect(fix.tourist).replaceInactiveArbitrators(bookingId)
      ).to.emit(fix.escrow, "ArbitratorsAssigned");

      let d2 = await fix.escrow.getDispute(bookingId);
      expect(d2.round).to.equal(2);
      for (const prevArb of d1.arbitrators) {
        expect(d2.arbitrators).to.not.include(prevArb);
      }

      // Round 2 expires with 1 vote -> Round 3 (excludes Round 2 inactive arbitrators)
      const signersByAddr = new Map(fix.arbitrators.map((s) => [s.address, s]));
      await fix.escrow.connect(signersByAddr.get(d2.arbitrators[0])).castVote(bookingId, 1);

      await time.increase(7 * 24 * 3600 + 1);
      await fix.escrow.connect(fix.provider).replaceInactiveArbitrators(bookingId);
      const d3 = await fix.escrow.getDispute(bookingId);
      expect(d3.round).to.equal(3);
      expect(d3.arbitrators).to.not.include(d2.arbitrators[1]);
      expect(d3.arbitrators).to.not.include(d2.arbitrators[2]);

      // Round 3 expires with < 2 votes -> Deadlocked (no automatic payout!)
      await time.increase(7 * 24 * 3600 + 1);
      await expect(fix.escrow.connect(fix.tourist).replaceInactiveArbitrators(bookingId))
        .to.emit(fix.escrow, "DisputeDeadlocked")
        .withArgs(bookingId, 3);

      const b = await fix.escrow.getBooking(bookingId);
      expect(b.status).to.equal(11); // Deadlocked
      expect(b.settled).to.be.false;
      expect(await ethers.provider.getBalance(await fix.escrow.getAddress())).to.equal(AMOUNT);
    });

    it("fails safely with InsufficientArbitrators instead of reselecting inactive arbitrators (F-03)", async function () {
      const [owner, tourist, provider, a1, a2, a3, a4, a5] = await ethers.getSigners();
      const Escrow = await ethers.getContractFactory("SafarTrustEscrow");
      const escrow = await Escrow.deploy();
      for (const a of [a1, a2, a3, a4, a5]) {
        await escrow.connect(owner).addArbitrator(a.address);
      }

      const now = await time.latest();
      await escrow
        .connect(tourist)
        .createBooking(provider.address, AMOUNT, now + 7200, now + 14400, now + 3600, TERMS_HASH);
      await escrow.connect(provider).acceptBooking(1);
      await escrow.connect(tourist).fundBooking(1, { value: AMOUNT });
      await escrow.connect(tourist).openDispute(1, REASON_HASH);

      await time.increase(7 * 24 * 3600 + 1);
      await expect(
        escrow.connect(tourist).replaceInactiveArbitrators(1)
      ).to.be.revertedWithCustomError(escrow, "InsufficientArbitrators");

      // Small-pool recovery path: owner adds a fresh eligible arbitrator and retries
      const a6 = (await ethers.getSigners())[8];
      await escrow.connect(owner).addArbitrator(a6.address);

      await expect(escrow.connect(tourist).replaceInactiveArbitrators(1))
        .to.emit(escrow, "ArbitratorsAssigned");

      const d2 = await escrow.getDispute(1);
      expect(d2.round).to.equal(2);
      // Previously inactive arbitrators (a1, a2, a3) remain excluded
      for (const excluded of [a1.address, a2.address, a3.address]) {
        expect(d2.arbitrators).to.not.include(excluded);
      }

      // Dispute resolves cleanly in Round 2
      const map = new Map([a4, a5, a6].map((s) => [s.address, s]));
      await escrow.connect(map.get(d2.arbitrators[0])).castVote(1, 1);
      await expect(escrow.connect(map.get(d2.arbitrators[1])).castVote(1, 1))
        .to.emit(escrow, "DisputeResolved")
        .withArgs(1, 5);
    });

    it("blocks front-running of deadlock settlement and settles cleanly as DeadlockSettled (F-01, F-06)", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);
      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);

      for (let r = 0; r < 3; r++) {
        await time.increase(7 * 24 * 3600 + 1);
        await fix.escrow.connect(fix.tourist).replaceInactiveArbitrators(bookingId);
      }

      // Neither party can cancel or confirmCompletion in Deadlocked
      await expect(
        fix.escrow.connect(fix.tourist).cancelBooking(bookingId)
      ).to.be.revertedWithCustomError(fix.escrow, "InvalidStatus");

      // Invalid split reverts
      await expect(
        fix.escrow.connect(fix.tourist).proposeDeadlockSettlement(bookingId, AMOUNT, 1n)
      ).to.be.revertedWithCustomError(fix.escrow, "InvalidDeadlockSplit");

      const half = AMOUNT / 2n;
      const otherHalf = AMOUNT - half;
      await fix.escrow
        .connect(fix.tourist)
        .proposeDeadlockSettlement(bookingId, half, otherHalf);

      // Proposer cannot accept own proposal
      await expect(
        fix.escrow.connect(fix.tourist).acceptDeadlockSettlement(bookingId, half, otherHalf)
      ).to.be.revertedWithCustomError(fix.escrow, "CannotAcceptOwnProposal");

      // Owner (Pool Curator) cannot accept or interfere
      await expect(
        fix.escrow.connect(fix.owner).acceptDeadlockSettlement(bookingId, half, otherHalf)
      ).to.be.revertedWithCustomError(fix.escrow, "OnlyParticipant");

      // Simulate front-running: tourist changes proposal before provider's acceptance mines
      await fix.escrow
        .connect(fix.tourist)
        .proposeDeadlockSettlement(bookingId, AMOUNT, 0n);

      await expect(
        fix.escrow.connect(fix.provider).acceptDeadlockSettlement(bookingId, half, otherHalf)
      ).to.be.revertedWithCustomError(fix.escrow, "ProposalMismatch");

      // Provider proposes fair split and tourist accepts with exact matching amounts
      await fix.escrow
        .connect(fix.provider)
        .proposeDeadlockSettlement(bookingId, half, otherHalf);

      await expect(
        fix.escrow.connect(fix.tourist).acceptDeadlockSettlement(bookingId, half, otherHalf)
      )
        .to.emit(fix.escrow, "DeadlockSettlementAccepted")
        .withArgs(bookingId, half, otherHalf);

      const b = await fix.escrow.getBooking(bookingId);
      expect(b.status).to.equal(12); // DeadlockSettled
      expect(b.settled).to.be.true;
      expect(await ethers.provider.getBalance(await fix.escrow.getAddress())).to.equal(0n);

      // DeadlockSettled is not eligible for reviews
      await expect(
        fix.escrow.connect(fix.tourist).submitReview(bookingId, 5, REVIEW_HASH)
      ).to.be.revertedWithCustomError(fix.escrow, "NotEligibleForReview");
    });
  });

  describe("5. Reviews Eligibility", function () {
    it("allows one review only after mutually confirmed Released booking", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);

      await time.increaseTo(fix.serviceStart);
      await fix.escrow.connect(fix.provider).startService(bookingId);
      await fix.escrow.connect(fix.provider).confirmCompletion(bookingId);
      await fix.escrow.connect(fix.tourist).confirmCompletion(bookingId);

      // Non-tourist cannot review
      await expect(
        fix.escrow.connect(fix.provider).submitReview(bookingId, 5, REVIEW_HASH)
      ).to.be.revertedWithCustomError(fix.escrow, "OnlyTourist");

      // Valid review
      await expect(fix.escrow.connect(fix.tourist).submitReview(bookingId, 5, REVIEW_HASH))
        .to.emit(fix.escrow, "ReviewSubmitted")
        .withArgs(bookingId, fix.tourist.address, fix.provider.address, 5, REVIEW_HASH);

      // Duplicate review reverts
      await expect(
        fix.escrow.connect(fix.tourist).submitReview(bookingId, 4, REVIEW_HASH)
      ).to.be.revertedWithCustomError(fix.escrow, "AlreadyReviewed");
    });

    it("blocks reviews on dispute-resolved Released bookings", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);

      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);
      const d = await fix.escrow.getDispute(bookingId);
      const signersByAddr = new Map(fix.arbitrators.map((s) => [s.address, s]));
      await fix.escrow.connect(signersByAddr.get(d.arbitrators[0])).castVote(bookingId, 1);
      await fix.escrow.connect(signersByAddr.get(d.arbitrators[1])).castVote(bookingId, 1);

      expect((await fix.escrow.getBooking(bookingId)).status).to.equal(5); // Released via dispute
      await expect(
        fix.escrow.connect(fix.tourist).submitReview(bookingId, 1, REVIEW_HASH)
      ).to.be.revertedWithCustomError(fix.escrow, "NotEligibleForReview");
    });
  });

  describe("6. Access Control & Reentrancy / Pull-Payment Safety", function () {
    it("restricts add/removeArbitrator to owner and enforces MIN_ARBITRATOR_POOL_SIZE (F-02)", async function () {
      const fix = await deployFixture();
      await expect(
        fix.escrow.connect(fix.outsider).addArbitrator(fix.outsider.address)
      ).to.be.revertedWithCustomError(fix.escrow, "OwnableUnauthorizedAccount");

      // Shrink from 9 down to 5
      for (let i = 0; i < 4; i++) {
        await fix.escrow.connect(fix.owner).removeArbitrator(fix.arbitrators[i].address);
        expect(await fix.escrow.isArbitrator(fix.arbitrators[i].address)).to.be.false;
      }

      // Cannot shrink below MIN_ARBITRATOR_POOL_SIZE (5)
      await expect(
        fix.escrow.connect(fix.owner).removeArbitrator(fix.arbitrators[4].address)
      ).to.be.revertedWithCustomError(fix.escrow, "MinArbitratorPoolReached");
    });

    it("does not silently revoke active panel vote when arbitrator is removed mid-dispute (F-02)", async function () {
      const fix = await deployFixture();
      const bookingId = await createAndFundBooking(fix);
      await fix.escrow.connect(fix.tourist).openDispute(bookingId, REASON_HASH);

      const d = await fix.escrow.getDispute(bookingId);
      const signersByAddr = new Map(fix.arbitrators.map((s) => [s.address, s]));
      const assigned0 = signersByAddr.get(d.arbitrators[0]);
      const assigned1 = signersByAddr.get(d.arbitrators[1]);

      // Owner removes assigned0 from future pool mid-dispute
      await fix.escrow.connect(fix.owner).removeArbitrator(assigned0.address);
      expect(await fix.escrow.isArbitrator(assigned0.address)).to.be.false;

      // Active panel member can still cast their vote in the already-assigned round
      await fix.escrow.connect(assigned0).castVote(bookingId, 1);
      await expect(fix.escrow.connect(assigned1).castVote(bookingId, 1))
        .to.emit(fix.escrow, "DisputeResolved")
        .withArgs(bookingId, 5);
    });

    it("handles reverting recipient via pendingWithdrawals and blocks reentrancy on withdraw", async function () {
      const fix = await deployFixture();
      const Attacker = await ethers.getContractFactory("ReentrantAttacker");
      const attacker = await Attacker.deploy(await fix.escrow.getAddress());
      const attackerAddr = await attacker.getAddress();

      await fix.escrow
        .connect(fix.tourist)
        .createBooking(
          attackerAddr,
          AMOUNT,
          fix.serviceStart,
          fix.serviceEnd,
          fix.cancellationCutoff,
          TERMS_HASH
        );
      await attacker.accept(1);
      await fix.escrow.connect(fix.tourist).fundBooking(1, { value: AMOUNT });

      await time.increaseTo(fix.serviceStart);
      await attacker.start(1);
      await attacker.confirm(1);

      // Direct transfer to attacker reverts -> credited to pendingWithdrawals
      await attacker.setTarget(1, false, true);
      await expect(fix.escrow.connect(fix.tourist).confirmCompletion(1))
        .to.emit(fix.escrow, "WithdrawalCredited")
        .withArgs(attackerAddr, AMOUNT);

      expect(await fix.escrow.pendingWithdrawals(attackerAddr)).to.equal(AMOUNT);

      // Reentrancy attempt on withdraw() is blocked by ReentrancyGuard
      await attacker.setTarget(1, true, false);
      await expect(attacker.claimWithdrawal()).to.be.revertedWithCustomError(
        fix.escrow,
        "TransferFailed"
      );

      // Normal claim succeeds
      await attacker.setTarget(1, false, false);
      await attacker.claimWithdrawal();
      expect(await fix.escrow.pendingWithdrawals(attackerAddr)).to.equal(0n);
      expect(await ethers.provider.getBalance(attackerAddr)).to.equal(AMOUNT);
    });

    it("reverts with NothingToWithdraw when caller has zero pending balance", async function () {
      const fix = await deployFixture();
      await expect(
        fix.escrow.connect(fix.outsider).withdraw()
      ).to.be.revertedWithCustomError(fix.escrow, "NothingToWithdraw");
    });

    it("maintains isolated escrow balances and settlement accounting across multiple bookings", async function () {
      const fix = await deployFixture();
      const { escrow, tourist, provider, outsider, serviceStart, serviceEnd, cancellationCutoff } = fix;
      const amount1 = ethers.parseEther("1.5");
      const amount2 = ethers.parseEther("2.0");

      await escrow
        .connect(tourist)
        .createBooking(provider.address, amount1, serviceStart, serviceEnd, cancellationCutoff, TERMS_HASH);
      await escrow
        .connect(outsider)
        .createBooking(provider.address, amount2, serviceStart, serviceEnd, cancellationCutoff, TERMS_HASH);

      await escrow.connect(provider).acceptBooking(1);
      await escrow.connect(provider).acceptBooking(2);
      await escrow.connect(tourist).fundBooking(1, { value: amount1 });
      await escrow.connect(outsider).fundBooking(2, { value: amount2 });

      const escrowAddr = await escrow.getAddress();
      expect(await ethers.provider.getBalance(escrowAddr)).to.equal(amount1 + amount2);

      // Settle booking 1 via cancellation refund; booking 2 remains untouched
      await escrow.connect(tourist).cancelBooking(1);
      expect(await ethers.provider.getBalance(escrowAddr)).to.equal(amount2);
      expect((await escrow.getBooking(1)).settled).to.be.true;
      expect((await escrow.getBooking(2)).settled).to.be.false;

      // Settle booking 2 via dual completion
      await time.increaseTo(serviceStart);
      await escrow.connect(provider).startService(2);
      await escrow.connect(provider).confirmCompletion(2);
      await escrow.connect(outsider).confirmCompletion(2);

      expect(await ethers.provider.getBalance(escrowAddr)).to.equal(0n);
      expect((await escrow.getBooking(2)).settled).to.be.true;
    });
  });
});
