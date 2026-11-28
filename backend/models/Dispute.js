const mongoose = require('mongoose');
const { ethers } = require('ethers');

const DISPUTE_STATUSES = [
  'Draft',
  'Arbitration',
  'Released',
  'Refunded',
  'Deadlocked',
  'DeadlockSettled',
];

const BYTES32_REGEX = /^0x[a-f0-9]{64}$/;

const evidenceItemSchema = new mongoose.Schema(
  {
    submittedBy: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: (val) => ethers.isAddress(val),
        message: 'Invalid submitter wallet address.',
      },
    },
    role: {
      type: String,
      enum: ['tourist', 'provider'],
      required: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 1000,
    },
    url: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const voteRecordSchema = new mongoose.Schema(
  {
    round: {
      type: Number,
      required: true,
      min: 1,
      max: 3,
    },
    arbitrator: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    vote: {
      type: String,
      enum: ['ReleaseToProvider', 'RefundToTourist'],
      required: true,
    },
    rationale: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    txHash: {
      type: String,
      required: true,
      lowercase: true,
    },
    votedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const disputeSchema = new mongoose.Schema(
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
    openedBy: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    reason: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 500,
    },
    explanation: {
      type: String,
      trim: true,
      maxlength: 3000,
      default: '',
    },
    reasonHash: {
      type: String,
      required: true,
      lowercase: true,
      validate: {
        validator: (val) => BYTES32_REGEX.test(val),
        message: 'reasonHash must be a valid bytes32 hex string.',
      },
    },
    evidenceItems: {
      type: [evidenceItemSchema],
      default: [],
    },
    round: {
      type: Number,
      default: 0,
    },
    votingDeadline: {
      type: Date,
      default: null,
    },
    assignedArbitrators: {
      type: [String],
      default: [],
      index: true,
    },
    releaseVotes: {
      type: Number,
      default: 0,
    },
    refundVotes: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      required: true,
      enum: DISPUTE_STATUSES,
      default: 'Draft',
    },
    openTxHash: {
      type: String,
      default: null,
      lowercase: true,
    },
    replaceTxHash: {
      type: String,
      default: null,
      lowercase: true,
    },
    deadlockProposeTxHash: {
      type: String,
      default: null,
      lowercase: true,
    },
    deadlockAcceptTxHash: {
      type: String,
      default: null,
      lowercase: true,
    },
    voteRecords: {
      type: [voteRecordSchema],
      default: [],
    },
    deadlockProposal: {
      proposer: { type: String, lowercase: true, default: null },
      touristAmountWei: { type: String, default: null },
      providerAmountWei: { type: String, default: null },
      active: { type: Boolean, default: false },
    },
    syncStatus: {
      type: String,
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

disputeSchema.index(
  { openTxHash: 1 },
  { unique: true, partialFilterExpression: { openTxHash: { $type: 'string' } } }
);
disputeSchema.index(
  { deadlockAcceptTxHash: 1 },
  { unique: true, partialFilterExpression: { deadlockAcceptTxHash: { $type: 'string' } } }
);

module.exports = {
  Dispute: mongoose.model('Dispute', disputeSchema),
  DISPUTE_STATUSES,
};
