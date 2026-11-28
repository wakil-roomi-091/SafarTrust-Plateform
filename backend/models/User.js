const mongoose = require('mongoose');
const { ethers } = require('ethers');

const ALLOWED_ROLES = ['tourist', 'provider', 'arbitrator', 'curator'];

const userSchema = new mongoose.Schema(
  {
    walletAddress: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: (value) => ethers.isAddress(value),
        message: 'Invalid Ethereum wallet address.',
      },
    },
    roles: {
      type: [String],
      enum: ALLOWED_ROLES,
      default: ['tourist'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'User must have at least one valid role.',
      },
    },
    activeRole: {
      type: String,
      enum: ALLOWED_ROLES,
      default: 'tourist',
      validate: {
        validator: function (value) {
          const roles = Array.isArray(this.roles)
            ? this.roles
            : this.getUpdate?.()?.$set?.roles;
          return Array.isArray(roles) && roles.includes(value);
        },
        message: 'activeRole must belong to the user roles.',
      },
    },
    providerApproved: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = {
  User: mongoose.model('User', userSchema),
  ALLOWED_ROLES,
};
