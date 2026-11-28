const express = require('express');
const { ethers } = require('ethers');
const { Booking } = require('../models/Booking');
const { Dispute } = require('../models/Dispute');
const { VerificationError } = require('../services/escrowVerifier');
const { verifyDisputeOperation } = require('../services/disputeVerifier');
const { requireAllowedOrigin, requireAuth } = require('../middleware/auth');

const VALID_SYNC_OPERATIONS = [
  'openDispute',
  'castVote',
  'replaceInactiveArbitrators',
  'proposeDeadlockSettlement',
  'acceptDeadlockSettlement',
];

function isValidHttpUrl(value) {
  if (!value) return true;
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function createDisputesRouter({ verifyOperation = verifyDisputeOperation } = {}) {
  const router = express.Router();

  // POST /api/disputes (booking participant only: prepare dispute & reasonHash)
  router.post('/', requireAllowedOrigin, requireAuth, async (req, res) => {
    try {
      const caller = req.user.walletAddress.toLowerCase();
      const { bookingRef, reason, explanation = '', evidenceSummary, evidenceUrl } =
        req.body || {};

      if (!bookingRef || typeof bookingRef !== 'string') {
        return res.status(400).json({ error: 'bookingRef is required.' });
      }
      const cleanReason = typeof reason === 'string' ? reason.trim() : '';
      if (cleanReason.length < 3 || cleanReason.length > 500) {
        return res
          .status(400)
          .json({ error: 'reason must be between 3 and 500 characters.' });
      }
      const cleanExplanation =
        typeof explanation === 'string' ? explanation.trim().slice(0, 3000) : '';

      const booking = await Booking.findOne({ bookingRef: bookingRef.trim() });
      if (!booking) {
        return res.status(404).json({ error: 'Booking not found.' });
      }

      if (booking.touristWallet !== caller && booking.providerWallet !== caller) {
        return res
          .status(403)
          .json({ error: 'Only booking participants may open a dispute.' });
      }

      if (
        !booking.onChainBookingId ||
        !['Funded', 'InService'].includes(booking.verifiedOnChainStatus)
      ) {
        return res.status(409).json({
          error:
            'Disputes can only be opened for Funded or InService on-chain bookings.',
        });
      }

      const existing = await Dispute.findOne({ bookingRef: booking.bookingRef });
      if (existing) {
        if (existing.status === 'Draft' && existing.openedBy === caller) {
          return res.json({ dispute: existing, reasonHash: existing.reasonHash });
        }
        return res
          .status(409)
          .json({ error: 'A dispute already exists for this booking.' });
      }

      const reasonPayload = {
        bookingRef: booking.bookingRef,
        onChainBookingId: booking.onChainBookingId,
        openedBy: caller,
        reason: cleanReason,
        explanation: cleanExplanation,
      };
      const reasonHash = ethers.keccak256(
        ethers.toUtf8Bytes(JSON.stringify(reasonPayload))
      );

      const initialEvidence = [];
      if (typeof evidenceSummary === 'string' && evidenceSummary.trim().length >= 3) {
        if (evidenceUrl && !isValidHttpUrl(evidenceUrl)) {
          return res.status(400).json({ error: 'evidenceUrl must be a valid HTTP/HTTPS URL.' });
        }
        initialEvidence.push({
          submittedBy: caller,
          role: caller === booking.touristWallet ? 'tourist' : 'provider',
          summary: evidenceSummary.trim().slice(0, 1000),
          url: evidenceUrl ? evidenceUrl.trim() : '',
        });
      }

      const dispute = await Dispute.create({
        booking: booking._id,
        bookingRef: booking.bookingRef,
        onChainBookingId: booking.onChainBookingId,
        touristWallet: booking.touristWallet,
        providerWallet: booking.providerWallet,
        openedBy: caller,
        reason: cleanReason,
        explanation: cleanExplanation,
        reasonHash,
        evidenceItems: initialEvidence,
        status: 'Draft',
        syncStatus: 'pending',
      });

      return res.status(201).json({ dispute, reasonHash });
    } catch (err) {
      if (err?.code === 11000) {
        return res
          .status(409)
          .json({ error: 'A dispute already exists for this booking.' });
      }
      return res.status(500).json({ error: 'Failed to initialize dispute.' });
    }
  });

  // GET /api/disputes (participant or assigned arbitrator)
  router.get('/', requireAuth, async (req, res) => {
    try {
      const caller = req.user.walletAddress.toLowerCase();
      const role = req.query.role ? String(req.query.role).trim() : 'participant';

      let filter;
      if (role === 'arbitrator') {
        filter = { assignedArbitrators: caller };
      } else {
        filter = { $or: [{ touristWallet: caller }, { providerWallet: caller }] };
      }

      const disputes = await Dispute.find(filter)
        .sort({ createdAt: -1 })
        .populate('booking', 'bookingRef amountWei currency serviceStartTime serviceEndTime verifiedOnChainStatus')
        .select('-__v');

      return res.json({ disputes });
    } catch {
      return res.status(500).json({ error: 'Failed to fetch disputes.' });
    }
  });

  // GET /api/disputes/:bookingRef (participants & assigned arbitrators only)
  router.get('/:bookingRef', requireAuth, async (req, res) => {
    try {
      const caller = req.user.walletAddress.toLowerCase();
      const dispute = await Dispute.findOne({ bookingRef: req.params.bookingRef })
        .populate('booking', 'bookingRef amountWei currency serviceStartTime serviceEndTime verifiedOnChainStatus termsSnapshot')
        .select('-__v');

      if (!dispute) {
        return res.status(404).json({ error: 'Dispute not found.' });
      }

      const isParticipant =
        dispute.touristWallet === caller || dispute.providerWallet === caller;
      const isAssignedArb =
        Array.isArray(dispute.assignedArbitrators) &&
        dispute.assignedArbitrators.includes(caller);

      if (!isParticipant && !isAssignedArb) {
        return res
          .status(403)
          .json({ error: 'You are not authorized to view this dispute.' });
      }

      return res.json({ dispute });
    } catch {
      return res.status(500).json({ error: 'Failed to fetch dispute.' });
    }
  });

  // POST /api/disputes/:bookingRef/evidence (booking participants only, while open)
  router.post(
    '/:bookingRef/evidence',
    requireAllowedOrigin,
    requireAuth,
    async (req, res) => {
      try {
        const caller = req.user.walletAddress.toLowerCase();
        const { summary, url = '' } = req.body || {};

        const cleanSummary = typeof summary === 'string' ? summary.trim() : '';
        if (cleanSummary.length < 3 || cleanSummary.length > 1000) {
          return res
            .status(400)
            .json({ error: 'Evidence summary must be between 3 and 1000 characters.' });
        }
        if (url && !isValidHttpUrl(url)) {
          return res.status(400).json({ error: 'Evidence URL must be HTTP or HTTPS.' });
        }

        const dispute = await Dispute.findOne({ bookingRef: req.params.bookingRef });
        if (!dispute) {
          return res.status(404).json({ error: 'Dispute not found.' });
        }

        if (dispute.touristWallet !== caller && dispute.providerWallet !== caller) {
          return res
            .status(403)
            .json({ error: 'Only booking participants may submit evidence.' });
        }

        if (!['Draft', 'Arbitration'].includes(dispute.status)) {
          return res.status(409).json({
            error: 'Evidence can only be submitted while the dispute is open.',
          });
        }

        dispute.evidenceItems.push({
          submittedBy: caller,
          role: caller === dispute.touristWallet ? 'tourist' : 'provider',
          summary: cleanSummary,
          url: typeof url === 'string' ? url.trim() : '',
        });
        await dispute.save();

        return res.status(201).json({ dispute });
      } catch {
        return res.status(500).json({ error: 'Failed to submit evidence.' });
      }
    }
  );

  // POST /api/disputes/:bookingRef/sync
  router.post(
    '/:bookingRef/sync',
    requireAllowedOrigin,
    requireAuth,
    async (req, res) => {
      try {
        const caller = req.user.walletAddress.toLowerCase();
        const { operation, txHash, rationale = '' } = req.body || {};

        if (!VALID_SYNC_OPERATIONS.includes(operation)) {
          return res.status(400).json({
            error: `operation must be one of: ${VALID_SYNC_OPERATIONS.join(', ')}.`,
          });
        }
        if (typeof txHash !== 'string' || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
          return res.status(400).json({ error: 'Valid transaction hash is required.' });
        }
        const normalizedTxHash = txHash.toLowerCase();

        const dispute = await Dispute.findOne({ bookingRef: req.params.bookingRef });
        if (!dispute) {
          return res.status(404).json({ error: 'Dispute not found.' });
        }

        const isParticipant =
          dispute.touristWallet === caller || dispute.providerWallet === caller;
        const isAssignedArb =
          Array.isArray(dispute.assignedArbitrators) &&
          dispute.assignedArbitrators.includes(caller);

        if (operation === 'castVote') {
          if (!isAssignedArb || isParticipant) {
            return res.status(403).json({
              error: 'Only assigned non-participant arbitrators may sync a vote.',
            });
          }
        } else if (!isParticipant) {
          return res.status(403).json({
            error: 'Only booking participants may sync this dispute operation.',
          });
        }

        // Idempotency checks
        if (operation === 'openDispute' && dispute.openTxHash === normalizedTxHash) {
          return res.json({ dispute, idempotent: true });
        }
        if (operation === 'castVote') {
          const existingVoteByTx = dispute.voteRecords.find(
            (v) => v.txHash === normalizedTxHash
          );
          if (existingVoteByTx) {
            if (existingVoteByTx.arbitrator === caller) {
              return res.json({ dispute, idempotent: true });
            }
            return res.status(409).json({
              error: 'Transaction hash has already been recorded for another arbitrator vote.',
            });
          }
        }
        if (
          operation === 'acceptDeadlockSettlement' &&
          dispute.deadlockAcceptTxHash === normalizedTxHash
        ) {
          return res.json({ dispute, idempotent: true });
        }

        // Prevent txHash reuse across different disputes
        const existingOther = await Dispute.findOne({
          _id: { $ne: dispute._id },
          $or: [
            { openTxHash: normalizedTxHash },
            { replaceTxHash: normalizedTxHash },
            { deadlockProposeTxHash: normalizedTxHash },
            { deadlockAcceptTxHash: normalizedTxHash },
            { 'voteRecords.txHash': normalizedTxHash },
          ],
        });
        if (existingOther) {
          return res.status(409).json({
            error: 'Transaction hash has already been used for another dispute.',
          });
        }

        const booking = await Booking.findById(dispute.booking);
        if (!booking) {
          return res.status(404).json({ error: 'Associated booking not found.' });
        }

        let verified;
        try {
          verified = await verifyOperation({
            operation,
            txHash: normalizedTxHash,
            dispute,
            booking,
            expectedCaller: caller,
          });
        } catch (verErr) {
          const message = verErr?.message || 'On-chain dispute verification failed.';
          const statusCode =
            verErr instanceof VerificationError ? verErr.statusCode : 500;
          const code = verErr instanceof VerificationError ? verErr.code : 'SYNC_ERROR';

          await Dispute.updateOne(
            { _id: dispute._id },
            {
              $set: {
                lastSyncError: message,
                ...(dispute.status === 'Draft' ? { syncStatus: 'failed' } : {}),
              },
            }
          );
          return res.status(statusCode).json({ error: message, code });
        }

        dispute.status = verified.status;
        dispute.round = verified.round;
        dispute.votingDeadline = verified.votingDeadline;
        dispute.assignedArbitrators = verified.assignedArbitrators;
        dispute.releaseVotes = verified.releaseVotes;
        dispute.refundVotes = verified.refundVotes;
        dispute.syncStatus = 'verified';
        dispute.lastSyncError = '';

        if (operation === 'openDispute') {
          dispute.openTxHash = normalizedTxHash;
        } else if (operation === 'replaceInactiveArbitrators') {
          dispute.replaceTxHash = normalizedTxHash;
        } else if (operation === 'proposeDeadlockSettlement') {
          dispute.deadlockProposeTxHash = normalizedTxHash;
          dispute.deadlockProposal = verified.deadlockProposal;
        } else if (operation === 'acceptDeadlockSettlement') {
          dispute.deadlockAcceptTxHash = normalizedTxHash;
          dispute.deadlockProposal = verified.deadlockProposal;
        } else if (operation === 'castVote' && verified.voteDetail) {
          const alreadyRecorded = dispute.voteRecords.some(
            (v) =>
              v.round === verified.voteDetail.round &&
              v.arbitrator === verified.voteDetail.arbitrator
          );
          if (!alreadyRecorded) {
            dispute.voteRecords.push({
              ...verified.voteDetail,
              rationale:
                typeof rationale === 'string' ? rationale.trim().slice(0, 2000) : '',
            });
          }
        }

        await dispute.save();

        booking.verifiedOnChainStatus = verified.status;
        await booking.save();

        return res.json({ dispute, idempotent: false });
      } catch (err) {
        if (err?.code === 11000) {
          return res.status(409).json({ error: 'Duplicate dispute transaction hash.' });
        }
        return res.status(500).json({ error: 'Failed to sync dispute.' });
      }
    }
  );

  return router;
}

const defaultRouter = createDisputesRouter();
defaultRouter.createDisputesRouter = createDisputesRouter;

module.exports = defaultRouter;
