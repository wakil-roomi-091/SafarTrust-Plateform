const mongoose = require('mongoose');
const { ethers } = require('ethers');

const BYTES32_REGEX = /^0x[a-f0-9]{64}$/;

const reviewSchema = new mongoose.Schema(
  {
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      unique: true,
    },
    bookingRef: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    onChainBookingId: {
      type: String,
      required: true,
      unique: true,
    },
    touristWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
      validate: {
        validator: (val) => ethers.isAddress(val),
        message: 'Invalid tourist wallet address.',
      },
    },
    providerWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
      validate: {
        validator: (val) => ethers.isAddress(val),
        message: 'Invalid provider wallet address.',
      },
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      validate: {
        validator: (val) => Number.isInteger(val) && val >= 1 && val <= 5,
        message: 'Rating must be an integer between 1 and 5.',
      },
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    comment: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 2000,
    },
    highlights: {
      type: [String],
      default: [],
    },
    reviewHash: {
      type: String,
      required: true,
      lowercase: true,
      validate: {
        validator: (val) => BYTES32_REGEX.test(val),
        message: 'reviewHash must be a valid bytes32 hex string.',
      },
    },
    txHash: {
      type: String,
      default: null,
      lowercase: true,
    },
    syncStatus: {
      type: String,
      required: true,
      enum: ['pending', 'verified', 'failed'],
      default: 'pending',
    },
    lastSyncError: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

reviewSchema.index(
  { txHash: 1 },
  { unique: true, partialFilterExpression: { txHash: { $type: 'string' } } }
);

module.exports = {
  Review: mongoose.model('Review', reviewSchema),
};
