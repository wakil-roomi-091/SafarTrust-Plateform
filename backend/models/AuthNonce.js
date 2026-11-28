const mongoose = require('mongoose');
const { ethers } = require('ethers');

const authNonceSchema = new mongoose.Schema({
  walletAddress: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    index: true,
    validate: {
      validator: (value) => ethers.isAddress(value),
      message: 'Invalid Ethereum wallet address.',
    },
  },
  nonce: {
    type: String,
    required: true,
    unique: true,
  },
  message: {
    type: String,
    required: true,
  },
  chainId: {
    type: Number,
    required: true,
  },
  domain: {
    type: String,
    required: true,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
  usedAt: {
    type: Date,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// TTL index: MongoDB removes expired documents asynchronously.
// Authentication logic must still explicitly validate expiresAt and usedAt.
authNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('AuthNonce', authNonceSchema);
