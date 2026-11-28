const mongoose = require('mongoose');
const { ethers } = require('ethers');
const { PROVIDER_CATEGORIES } = require('./ProviderProfile');

function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const serviceLocationSchema = new mongoose.Schema(
  {
    city: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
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

const serviceSchema = new mongoose.Schema(
  {
    providerWallet: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
      validate: {
        validator: (value) => ethers.isAddress(value),
        message: 'Invalid provider Ethereum wallet address.',
      },
    },
    providerProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProviderProfile',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 3000,
    },
    category: {
      type: String,
      required: true,
      enum: PROVIDER_CATEGORIES,
    },
    price: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
        message: 'Price must be a positive number.',
      },
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z]{2,10}$/, 'Currency must be a valid 2-10 letter code (e.g., AVAX, USD, PKR).'],
    },
    images: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) =>
          Array.isArray(arr) &&
          arr.length <= 10 &&
          arr.every((item) => isValidHttpUrl(item)),
        message: 'Images must be an array of up to 10 valid HTTP/HTTPS URLs.',
      },
    },
    location: {
      type: serviceLocationSchema,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

serviceSchema.index({ isActive: 1, category: 1, 'location.city': 1 });

module.exports = {
  Service: mongoose.model('Service', serviceSchema),
  isValidHttpUrl,
};
