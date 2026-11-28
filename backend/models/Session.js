const mongoose = require('mongoose');
const { ethers } = require('ethers');

const sessionSchema = new mongoose.Schema({
  sessionIdHash: {
    type: String,
    required: true,
    unique: true,
  },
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
  expiresAt: {
    type: Date,
    required: true,
  },
  revokedAt: {
    type: Date,
    default: null,
  },
  userAgent: {
    type: String,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// TTL index: MongoDB removes expired sessions asynchronously.
// Session middleware must still explicitly verify revokedAt === null and expiresAt > now.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Session', sessionSchema);
