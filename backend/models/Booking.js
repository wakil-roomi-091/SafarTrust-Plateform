const mongoose = require('mongoose');
const { ethers } = require('ethers');

const ON_CHAIN_BOOKING_STATUSES = [
  'NotCreated',
  'Created',
  'Accepted',
  'Funded',
  'InService',
  'Completed',
  'Released',
  'Cancelled',
  'Expired',
  'Disputed',
  'Arbitration',
  'Refunded',
  'Deadlocked',
  'DeadlockSettled',
];

const SYNC_STATUSES = ['pending', 'verified', 'failed'];

const BYTES32_REGEX = /^0x[a-f0-9]{64}$/;
const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const NON_NEGATIVE_INT_REGEX = /^\d+$/;

const bookingSchema = new mongoose.Schema(
  {
    bookingRef: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    onChainBookingId: {
      type: String,
      default: null,
      validate: {
        validator: (val) => val === null || NON_NEGATIVE_INT_REGEX.test(val),
        message: 'onChainBookingId must be a non-negative integer string.',
      },
    },
    touristWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
      validate: {
        validator: (val) => ethers.isAddress(val),
        message: 'Invalid tourist Ethereum wallet address.',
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
        message: 'Invalid provider Ethereum wallet address.',
      },
    },
    service: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true,
    },
    providerProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProviderProfile',
      required: true,
    },
    amountWei: {
      type: String,
      required: true,
      validate: {
        validator: (val) => typeof val === 'string' && POSITIVE_INT_REGEX.test(val),
        message: 'amountWei must be a positive integer string.',
      },
    },
    currency: {
      type: String,
      required: true,
      enum: ['AVAX'],
      default: 'AVAX',
    },
    serviceStartTime: {
      type: Date,
      required: true,
    },
    serviceEndTime: {
      type: Date,
      required: true,
    },
    cancellationCutoffTime: {
      type: Date,
      required: true,
    },
    termsHash: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: (val) => BYTES32_REGEX.test(val),
        message: 'termsHash must be a valid bytes32 hex string.',
      },
    },
    termsSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    createTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'createTxHash must be a valid transaction hash.',
      },
    },
    acceptTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'acceptTxHash must be a valid transaction hash.',
      },
    },
    fundTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'fundTxHash must be a valid transaction hash.',
      },
    },
    startTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'startTxHash must be a valid transaction hash.',
      },
    },
    touristConfirmTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'touristConfirmTxHash must be a valid transaction hash.',
      },
    },
    providerConfirmTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'providerConfirmTxHash must be a valid transaction hash.',
      },
    },
    cancelTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'cancelTxHash must be a valid transaction hash.',
      },
    },
    expireTxHash: {
      type: String,
      default: null,
      lowercase: true,
      validate: {
        validator: (val) => val === null || BYTES32_REGEX.test(val),
        message: 'expireTxHash must be a valid transaction hash.',
      },
    },
    touristConfirmed: {
      type: Boolean,
      default: false,
    },
    providerConfirmed: {
      type: Boolean,
      default: false,
    },
    paymentDeadline: {
      type: Date,
      default: null,
    },
    verifiedOnChainStatus: {
      type: String,
      required: true,
      enum: ON_CHAIN_BOOKING_STATUSES,
      default: 'NotCreated',
    },
    syncStatus: {
      type: String,
      required: true,
      enum: SYNC_STATUSES,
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

// Partial unique indexes prevent duplicate non-null IDs/hashes while allowing multiple null pending records
bookingSchema.index(
  { onChainBookingId: 1 },
  { unique: true, partialFilterExpression: { onChainBookingId: { $type: 'string' } } }
);
bookingSchema.index(
  { createTxHash: 1 },
  { unique: true, partialFilterExpression: { createTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { acceptTxHash: 1 },
  { unique: true, partialFilterExpression: { acceptTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { fundTxHash: 1 },
  { unique: true, partialFilterExpression: { fundTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { startTxHash: 1 },
  { unique: true, partialFilterExpression: { startTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { touristConfirmTxHash: 1 },
  { unique: true, partialFilterExpression: { touristConfirmTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { providerConfirmTxHash: 1 },
  { unique: true, partialFilterExpression: { providerConfirmTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { cancelTxHash: 1 },
  { unique: true, partialFilterExpression: { cancelTxHash: { $type: 'string' } } }
);
bookingSchema.index(
  { expireTxHash: 1 },
  { unique: true, partialFilterExpression: { expireTxHash: { $type: 'string' } } }
);

module.exports = {
  Booking: mongoose.model('Booking', bookingSchema),
  ON_CHAIN_BOOKING_STATUSES,
  SYNC_STATUSES,
};
