const mongoose = require('mongoose');
const { ethers } = require('ethers');

const PROVIDER_CATEGORIES = ['hotel', 'tour_guide', 'transport'];
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

const locationSchema = new mongoose.Schema(
  {
    city: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    area: {
      type: String,
      trim: true,
      maxlength: 120,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
  },
  { _id: false }
);

const contactSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 160,
      default: '',
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 40,
      default: '',
    },
    website: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
  },
  { _id: false }
);

const providerProfileSchema = new mongoose.Schema(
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
    businessName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    category: {
      type: String,
      required: true,
      enum: PROVIDER_CATEGORIES,
    },
    contact: {
      type: contactSchema,
      default: () => ({}),
    },
    location: {
      type: locationSchema,
      default: () => ({}),
    },
    approvalStatus: {
      type: String,
      required: true,
      enum: APPROVAL_STATUSES,
      default: 'pending',
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
      validate: {
        validator: (value) => value === null || value === '' || ethers.isAddress(value),
        message: 'Invalid reviewer Ethereum wallet address.',
      },
    },
  },
  {
    timestamps: true,
  }
);

providerProfileSchema.index({ approvalStatus: 1, category: 1 });

module.exports = {
  ProviderProfile: mongoose.model('ProviderProfile', providerProfileSchema),
  PROVIDER_CATEGORIES,
  APPROVAL_STATUSES,
};
