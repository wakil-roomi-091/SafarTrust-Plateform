const express = require('express');
const { ethers } = require('ethers');
const { Booking } = require('../models/Booking');
const { Review } = require('../models/Review');
const { VerificationError } = require('../services/escrowVerifier');
const { verifyReviewOperation } = require('../services/reviewVerifier');
const {
  requireAllowedOrigin,
  requireAuth,
  requireRole,
} = require('../middleware/auth');

function createReviewsRouter({ verifyOperation = verifyReviewOperation } = {}) {
  const router = express.Router();

  // POST /api/reviews (authenticated tourist only: prepare verified review & reviewHash)
  router.post(
    '/',
    requireAllowedOrigin,
    requireAuth,
    requireRole('tourist'),
    async (req, res) => {
      try {
        const caller = req.user.walletAddress.toLowerCase();
        const { bookingRef, rating, title, comment, highlights = [] } = req.body || {};

        if (!bookingRef || typeof bookingRef !== 'string') {
          return res.status(400).json({ error: 'bookingRef is required.' });
        }

        const parsedRating = Number(rating);
        if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
          return res
            .status(400)
            .json({ error: 'rating must be an integer between 1 and 5.' });
        }

        const cleanTitle = typeof title === 'string' ? title.trim() : '';
        if (cleanTitle.length < 2 || cleanTitle.length > 140) {
          return res
            .status(400)
            .json({ error: 'title must be between 2 and 140 characters.' });
        }

        const cleanComment = typeof comment === 'string' ? comment.trim() : '';
        if (cleanComment.length < 5 || cleanComment.length > 2000) {
          return res
            .status(400)
            .json({ error: 'comment must be between 5 and 2000 characters.' });
        }

        const cleanHighlights = Array.isArray(highlights)
          ? highlights
              .filter((h) => typeof h === 'string' && h.trim())
              .map((h) => h.trim().slice(0, 60))
              .slice(0, 5)
          : [];

        const booking = await Booking.findOne({ bookingRef: bookingRef.trim() });
        if (!booking) {
          return res.status(404).json({ error: 'Booking not found.' });
        }

        if (booking.touristWallet !== caller) {
          return res
            .status(403)
            .json({ error: 'Only the booking tourist may submit a review.' });
        }

        // Strict contract eligibility check: Released + both parties confirmed
        if (
          !booking.onChainBookingId ||
          booking.verifiedOnChainStatus !== 'Released' ||
          !booking.touristConfirmed ||
          !booking.providerConfirmed
        ) {
          return res.status(409).json({
            error:
              'Only normally completed and Released bookings (with dual confirmation) are eligible for review.',
          });
        }

        const existing = await Review.findOne({ bookingRef: booking.bookingRef });
        if (existing && existing.syncStatus === 'verified') {
          return res
            .status(409)
            .json({ error: 'A verified review has already been submitted for this booking.' });
        }

        const canonicalReview = {
          bookingRef: booking.bookingRef,
          onChainBookingId: booking.onChainBookingId,
          touristWallet: booking.touristWallet,
          providerWallet: booking.providerWallet,
          rating: parsedRating,
          title: cleanTitle,
          comment: cleanComment,
          highlights: cleanHighlights,
        };
        const reviewHash = ethers.keccak256(
          ethers.toUtf8Bytes(JSON.stringify(canonicalReview))
        );

        let review;
        if (existing) {
          existing.rating = parsedRating;
          existing.title = cleanTitle;
          existing.comment = cleanComment;
          existing.highlights = cleanHighlights;
          existing.reviewHash = reviewHash;
          existing.syncStatus = 'pending';
          existing.lastSyncError = '';
          review = await existing.save();
        } else {
          review = await Review.create({
            booking: booking._id,
            bookingRef: booking.bookingRef,
            onChainBookingId: booking.onChainBookingId,
            touristWallet: booking.touristWallet,
            providerWallet: booking.providerWallet,
            service: booking.service,
            rating: parsedRating,
            title: cleanTitle,
            comment: cleanComment,
            highlights: cleanHighlights,
            reviewHash,
            syncStatus: 'pending',
          });
        }

        return res.status(existing ? 200 : 201).json({ review, reviewHash });
      } catch (err) {
        if (err?.code === 11000) {
          return res
            .status(409)
            .json({ error: 'A review already exists for this booking.' });
        }
        return res.status(500).json({ error: 'Failed to prepare review.' });
      }
    }
  );

  // POST /api/reviews/:bookingRef/sync (authenticated tourist only)
  router.post(
    '/:bookingRef/sync',
    requireAllowedOrigin,
    requireAuth,
    requireRole('tourist'),
    async (req, res) => {
      try {
        const caller = req.user.walletAddress.toLowerCase();
        const { txHash } = req.body || {};

        if (typeof txHash !== 'string' || !/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
          return res.status(400).json({ error: 'Valid transaction hash is required.' });
        }
        const normalizedTxHash = txHash.toLowerCase();

        const review = await Review.findOne({ bookingRef: req.params.bookingRef });
        if (!review) {
          return res.status(404).json({ error: 'Review draft not found.' });
        }

        if (review.touristWallet !== caller) {
          return res
            .status(403)
            .json({ error: 'Only the review author may sync this review.' });
        }

        if (review.syncStatus === 'verified') {
          if (review.txHash === normalizedTxHash) {
            return res.json({ review, idempotent: true });
          }
          return res.status(409).json({
            error: 'Review is already verified with a different transaction hash.',
          });
        }

        const duplicateTx = await Review.findOne({
          _id: { $ne: review._id },
          txHash: normalizedTxHash,
        });
        if (duplicateTx) {
          return res.status(409).json({
            error: 'Transaction hash has already been used for another review.',
          });
        }

        try {
          await verifyOperation({ txHash: normalizedTxHash, review });
        } catch (verErr) {
          const message = verErr?.message || 'On-chain review verification failed.';
          const statusCode =
            verErr instanceof VerificationError ? verErr.statusCode : 500;
          const code = verErr instanceof VerificationError ? verErr.code : 'SYNC_ERROR';

          await Review.updateOne(
            { _id: review._id },
            { $set: { syncStatus: 'failed', lastSyncError: message } }
          );
          return res.status(statusCode).json({ error: message, code });
        }

        const updated = await Review.findOneAndUpdate(
          { _id: review._id, txHash: null },
          {
            $set: {
              txHash: normalizedTxHash,
              syncStatus: 'verified',
              lastSyncError: '',
            },
          },
          { returnDocument: 'after' }
        );

        if (!updated) {
          const latest = await Review.findById(review._id);
          if (latest && latest.txHash === normalizedTxHash) {
            return res.json({ review: latest, idempotent: true });
          }
          return res.status(409).json({ error: 'Review was already synced concurrently.' });
        }

        return res.json({ review: updated, idempotent: false });
      } catch (err) {
        if (err?.code === 11000) {
          return res.status(409).json({ error: 'Duplicate review transaction hash.' });
        }
        return res.status(500).json({ error: 'Failed to sync review.' });
      }
    }
  );

  // GET /api/reviews/mine (authenticated tourist's own reviews)
  router.get('/mine', requireAuth, async (req, res) => {
    try {
      const caller = req.user.walletAddress.toLowerCase();
      const reviews = await Review.find({ touristWallet: caller })
        .sort({ createdAt: -1 })
        .populate('service', 'title category')
        .select('-__v');

      return res.json({ reviews });
    } catch {
      return res.status(500).json({ error: 'Failed to fetch your reviews.' });
    }
  });

  // GET /api/reviews/provider/:walletAddress (public: verified reviews only)
  router.get('/provider/:walletAddress', async (req, res) => {
    try {
      const rawAddress = req.params.walletAddress;
      if (!rawAddress || !ethers.isAddress(rawAddress)) {
        return res.status(400).json({ error: 'Invalid Ethereum wallet address.' });
      }

      const providerWallet = rawAddress.toLowerCase();
      const reviews = await Review.find({
        providerWallet,
        syncStatus: 'verified',
      })
        .sort({ createdAt: -1 })
        .populate('service', 'title category')
        .select('-__v');

      const totalReviews = reviews.length;
      const averageRating =
        totalReviews > 0
          ? Number(
              (
                reviews.reduce((sum, r) => sum + Number(r.rating), 0) / totalReviews
              ).toFixed(2)
            )
          : 0;

      return res.json({
        providerWallet,
        totalReviews,
        averageRating,
        reviews,
      });
    } catch {
      return res.status(500).json({ error: 'Failed to fetch provider reviews.' });
    }
  });

  return router;
}

const defaultRouter = createReviewsRouter();
defaultRouter.createReviewsRouter = createReviewsRouter;

module.exports = defaultRouter;
