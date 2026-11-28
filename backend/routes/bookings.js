const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const {
  Booking,
  ON_CHAIN_BOOKING_STATUSES,
} = require('../models/Booking');
const { Service } = require('../models/Service');
const { CONTRACT_ADDRESS: _unused } = {};
const {
  FUJI_CHAIN_ID,
  VerificationError,
  verifyBookingOperation,
} = require('../services/escrowVerifier');
const {
  requireAllowedOrigin,
  requireAuth,
  requireRole,
} = require('../middleware/auth');

const OPERATION_TO_TX_FIELD = {
  createBooking: 'createTxHash',
  acceptBooking: 'acceptTxHash',
  fundBooking: 'fundTxHash',
  startService: 'startTxHash',
  cancelBooking: 'cancelTxHash',
  declineBooking: 'cancelTxHash',
  expireUnpaidBooking: 'expireTxHash',
};

function resolveTxFieldForSync(operation, callerWallet, booking) {
  if (operation === 'confirmCompletion') {
    return callerWallet === booking.providerWallet
      ? 'providerConfirmTxHash'
      : 'touristConfirmTxHash';
  }
  return OPERATION_TO_TX_FIELD[operation] || null;
}

const VALID_SYNC_OPERATIONS = [
  'createBooking',
  'acceptBooking',
  'fundBooking',
  'startService',
  'confirmCompletion',
  'cancelBooking',
  'declineBooking',
  'expireUnpaidBooking',
];

function generateBookingRef() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ST-${datePart}-${randPart}`;
}

function parseUnixSecondsDate(value) {
  if (value === undefined || value === null || value === '') return null;
  let ms;
  if (typeof value === 'number' && Number.isFinite(value)) {
    ms = value < 1e12 ? value * 1000 : value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      ms = num < 1e12 ? num * 1000 : num;
    } else {
      ms = Date.parse(trimmed);
    }
  } else if (value instanceof Date) {
    ms = value.getTime();
  } else {
    return null;
  }

  if (!Number.isFinite(ms)) return null;
  // Normalize to whole seconds to match Solidity uint64 timestamps
  return new Date(Math.floor(ms / 1000) * 1000);
}

function parseAmountWei(body) {
  if (body?.amountWei !== undefined && body?.amountWei !== null && body?.amountWei !== '') {
    const raw = String(body.amountWei).trim();
    if (!/^[1-9]\d*$/.test(raw)) {
      return { error: 'amountWei must be a positive integer string.' };
    }
    return { amountWei: raw };
  }

  if (body?.amountAvax !== undefined && body?.amountAvax !== null && body?.amountAvax !== '') {
    try {
      const parsed = ethers.parseEther(String(body.amountAvax).trim());
      if (parsed <= 0n) {
        return { error: 'amountAvax must be greater than 0.' };
      }
      return { amountWei: parsed.toString() };
    } catch {
      return { error: 'amountAvax must be a valid decimal AVAX amount.' };
    }
  }

  return { error: 'amountWei (or amountAvax) is required.' };
}

function createBookingsRouter({ verifyOperation = verifyBookingOperation } = {}) {
  const router = express.Router();

  // POST /api/bookings (authenticated tourist only)
  router.post(
    '/',
    requireAllowedOrigin,
    requireAuth,
    requireRole('tourist'),
    async (req, res) => {
      try {
        const touristWallet = req.user.walletAddress.toLowerCase();
        const { serviceId } = req.body || {};

        if (!serviceId || !mongoose.isValidObjectId(serviceId)) {
          return res.status(400).json({ error: 'Valid serviceId is required.' });
        }

        const service = await Service.findOne({
          _id: serviceId,
          isActive: true,
        }).populate('providerProfile');

        if (
          !service ||
          !service.providerProfile ||
          service.providerProfile.approvalStatus !== 'approved'
        ) {
          return res
            .status(404)
            .json({ error: 'Active service from an approved provider not found.' });
        }

        if (service.currency !== 'AVAX') {
          return res.status(400).json({
            error:
              'Only AVAX-priced services are eligible for on-chain escrow booking in this MVP.',
          });
        }

        const providerWallet = service.providerWallet.toLowerCase();
        if (touristWallet === providerWallet) {
          return res
            .status(400)
            .json({ error: 'You cannot create a booking for your own service.' });
        }

        const { amountWei, error: amountError } = parseAmountWei(req.body);
        if (amountError) {
          return res.status(400).json({ error: amountError });
        }

        const startDate = parseUnixSecondsDate(req.body?.serviceStartTime);
        const endDate = parseUnixSecondsDate(req.body?.serviceEndTime);
        const cutoffDate = parseUnixSecondsDate(req.body?.cancellationCutoffTime);

        if (!startDate || !endDate || !cutoffDate) {
          return res.status(400).json({
            error:
              'Valid serviceStartTime, serviceEndTime, and cancellationCutoffTime are required.',
          });
        }

        const nowSec = Math.floor(Date.now() / 1000);
        const startSec = Math.floor(startDate.getTime() / 1000);
        const endSec = Math.floor(endDate.getTime() / 1000);
        const cutoffSec = Math.floor(cutoffDate.getTime() / 1000);

        if (startSec <= nowSec) {
          return res
            .status(400)
            .json({ error: 'serviceStartTime must be in the future.' });
        }
        if (endSec <= startSec) {
          return res
            .status(400)
            .json({ error: 'serviceEndTime must be after serviceStartTime.' });
        }
        if (cutoffSec > startSec) {
          return res.status(400).json({
            error: 'cancellationCutoffTime must be on or before serviceStartTime.',
          });
        }

        const notes =
          typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';
        const bookingRef = generateBookingRef();

        const termsSnapshot = {
          bookingRef,
          serviceId: String(service._id),
          serviceTitle: service.title,
          category: service.category,
          providerBusinessName: service.providerProfile.businessName,
          touristWallet,
          providerWallet,
          amountWei,
          currency: 'AVAX',
          serviceStartTime: startSec,
          serviceEndTime: endSec,
          cancellationCutoffTime: cutoffSec,
          notes,
        };

        const termsHash = ethers.keccak256(
          ethers.toUtf8Bytes(JSON.stringify(termsSnapshot))
        );

        const booking = await Booking.create({
          bookingRef,
          onChainBookingId: null,
          touristWallet,
          providerWallet,
          service: service._id,
          providerProfile: service.providerProfile._id,
          amountWei,
          currency: 'AVAX',
          serviceStartTime: startDate,
          serviceEndTime: endDate,
          cancellationCutoffTime: cutoffDate,
          termsHash,
          termsSnapshot,
          verifiedOnChainStatus: 'NotCreated',
          syncStatus: 'pending',
        });

        const contractAddress = process.env.CONTRACT_ADDRESS || null;

        return res.status(201).json({
          bookingRef: booking.bookingRef,
          termsHash: booking.termsHash,
          amountWei: booking.amountWei,
          currency: booking.currency,
          contractAddress,
          chainId: FUJI_CHAIN_ID,
          booking,
          instructions:
            'Submit createBooking() on Avalanche Fuji via MetaMask, then call POST /api/bookings/:bookingRef/sync with the transaction hash.',
        });
      } catch (err) {
        if (err?.name === 'ValidationError') {
          return res.status(400).json({ error: err.message });
        }
        return res.status(500).json({ error: 'Failed to initialize booking.' });
      }
    }
  );

  // POST /api/bookings/:bookingRef/sync (authenticated booking participant only)
  router.post(
    '/:bookingRef/sync',
    requireAllowedOrigin,
    requireAuth,
    async (req, res) => {
      try {
        const callerWallet = req.user.walletAddress.toLowerCase();
        const { bookingRef } = req.params;
        const { operation, txHash } = req.body || {};

        if (!VALID_SYNC_OPERATIONS.includes(operation)) {
          return res.status(400).json({
            error: `operation must be one of: ${VALID_SYNC_OPERATIONS.join(', ')}.`,
          });
        }

        if (typeof txHash !== 'string' || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
          return res.status(400).json({ error: 'Valid transaction hash is required.' });
        }
        const normalizedTxHash = txHash.toLowerCase();

        const booking = await Booking.findOne({ bookingRef });
        if (!booking) {
          return res.status(404).json({ error: 'Booking not found.' });
        }

        if (
          booking.touristWallet !== callerWallet &&
          booking.providerWallet !== callerWallet
        ) {
          return res
            .status(403)
            .json({ error: 'Only booking participants may sync this booking.' });
        }

        const expectedCaller =
          operation === 'acceptBooking' ||
          operation === 'startService' ||
          operation === 'declineBooking'
            ? booking.providerWallet
            : operation === 'createBooking' || operation === 'fundBooking'
              ? booking.touristWallet
              : callerWallet; // confirmCompletion, cancelBooking, expireUnpaidBooking can be called by participant

        if (callerWallet !== expectedCaller) {
          return res.status(403).json({
            error: `Only the ${
              expectedCaller === booking.providerWallet ? 'provider' : 'tourist'
            } may sync ${operation}.`,
          });
        }

        const txField = resolveTxFieldForSync(operation, callerWallet, booking);

        // Idempotent replay check
        if (booking[txField]) {
          if (booking[txField] === normalizedTxHash) {
            return res.json({ booking, idempotent: true });
          }
          return res.status(409).json({
            error: `${operation} is already synced with a different transaction hash.`,
          });
        }

        // Prevent txHash reuse across any booking or operation
        const existingTxOwner = await Booking.findOne({
          $or: [
            { createTxHash: normalizedTxHash },
            { acceptTxHash: normalizedTxHash },
            { fundTxHash: normalizedTxHash },
            { startTxHash: normalizedTxHash },
            { touristConfirmTxHash: normalizedTxHash },
            { providerConfirmTxHash: normalizedTxHash },
            { cancelTxHash: normalizedTxHash },
            { expireTxHash: normalizedTxHash },
          ],
        });
        if (existingTxOwner) {
          return res.status(409).json({
            error: 'Transaction hash has already been used for another booking or operation.',
          });
        }

        let verified;
        try {
          verified = await verifyOperation({
            operation,
            txHash: normalizedTxHash,
            booking,
            expectedCaller,
          });
        } catch (verErr) {
          const message = verErr?.message || 'On-chain verification failed.';
          const statusCode =
            verErr instanceof VerificationError ? verErr.statusCode : 500;
          const code = verErr instanceof VerificationError ? verErr.code : 'SYNC_ERROR';

          await Booking.updateOne(
            { _id: booking._id },
            {
              $set: {
                lastSyncError: message,
                ...(booking.verifiedOnChainStatus === 'NotCreated'
                  ? { syncStatus: 'failed' }
                  : {}),
              },
            }
          );

          return res.status(statusCode).json({ error: message, code });
        }

        const updated = await Booking.findOneAndUpdate(
          {
            _id: booking._id,
            [txField]: null,
          },
          {
            $set: {
              onChainBookingId: verified.onChainBookingId,
              [txField]: verified.normalizedTxHash,
              verifiedOnChainStatus: verified.verifiedOnChainStatus,
              touristConfirmed: Boolean(verified.touristConfirmed),
              providerConfirmed: Boolean(verified.providerConfirmed),
              ...(verified.paymentDeadline
                ? { paymentDeadline: verified.paymentDeadline }
                : {}),
              syncStatus: 'verified',
              lastSyncError: '',
            },
          },
          { returnDocument: 'after' }
        );

        if (!updated) {
          const latest = await Booking.findById(booking._id);
          if (latest && latest[txField] === verified.normalizedTxHash) {
            return res.json({ booking: latest, idempotent: true });
          }
          return res.status(409).json({
            error: 'Booking was updated concurrently with a different transaction.',
          });
        }

        return res.json({ booking: updated, idempotent: false });
      } catch (err) {
        if (err?.code === 11000) {
          return res.status(409).json({
            error: 'Duplicate on-chain booking ID or transaction hash.',
          });
        }
        return res.status(500).json({ error: 'Failed to sync booking.' });
      }
    }
  );

  // GET /api/bookings (authenticated participant's bookings only)
  router.get('/', requireAuth, async (req, res) => {
    try {
      const caller = req.user.walletAddress.toLowerCase();
      const filter = {};

      if (req.query.role !== undefined && req.query.role !== '') {
        const roleFilter = String(req.query.role).trim();
        if (roleFilter === 'tourist') {
          filter.touristWallet = caller;
        } else if (roleFilter === 'provider') {
          filter.providerWallet = caller;
        } else {
          return res
            .status(400)
            .json({ error: "role filter must be 'tourist' or 'provider'." });
        }
      } else {
        filter.$or = [{ touristWallet: caller }, { providerWallet: caller }];
      }

      if (req.query.status !== undefined && req.query.status !== '') {
        const statusFilter = String(req.query.status).trim();
        if (!ON_CHAIN_BOOKING_STATUSES.includes(statusFilter)) {
          return res.status(400).json({ error: 'Invalid booking status filter.' });
        }
        filter.verifiedOnChainStatus = statusFilter;
      }

      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
      const skip = (page - 1) * limit;

      const [bookings, total] = await Promise.all([
        Booking.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate('service', 'title category price currency location')
          .populate('providerProfile', 'businessName walletAddress category')
          .select('-__v'),
        Booking.countDocuments(filter),
      ]);

      return res.json({
        bookings,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    } catch (_err) {
      return res.status(500).json({ error: 'Failed to fetch bookings.' });
    }
  });

  // GET /api/bookings/:bookingRef (authenticated participant only)
  router.get('/:bookingRef', requireAuth, async (req, res) => {
    try {
      const caller = req.user.walletAddress.toLowerCase();
      const booking = await Booking.findOne({ bookingRef: req.params.bookingRef })
        .populate('service', 'title category price currency location')
        .populate('providerProfile', 'businessName walletAddress category')
        .select('-__v');

      if (!booking) {
        return res.status(404).json({ error: 'Booking not found.' });
      }

      if (booking.touristWallet !== caller && booking.providerWallet !== caller) {
        return res
          .status(403)
          .json({ error: 'You are not authorized to view this booking.' });
      }

      return res.json({ booking });
    } catch (_err) {
      return res.status(500).json({ error: 'Failed to fetch booking.' });
    }
  });

  return router;
}

const defaultRouter = createBookingsRouter();
defaultRouter.createBookingsRouter = createBookingsRouter;

module.exports = defaultRouter;
