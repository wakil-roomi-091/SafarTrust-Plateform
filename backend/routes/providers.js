const express = require('express');
const { ethers } = require('ethers');
const {
  ProviderProfile,
  PROVIDER_CATEGORIES,
} = require('../models/ProviderProfile');
const { User } = require('../models/User');
const {
  requireAllowedOrigin,
  requireAuth,
  requireRole,
} = require('../middleware/auth');

const router = express.Router();

function sanitizeOptionalString(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 12));
  return { page, limit, skip: (page - 1) * limit };
}

function validateProviderPayload(body) {
  const businessName =
    typeof body?.businessName === 'string' ? body.businessName.trim() : '';
  if (businessName.length < 2 || businessName.length > 120) {
    return { error: 'businessName must be between 2 and 120 characters.' };
  }

  const category = typeof body?.category === 'string' ? body.category.trim() : '';
  if (!PROVIDER_CATEGORIES.includes(category)) {
    return {
      error: `category must be one of: ${PROVIDER_CATEGORIES.join(', ')}.`,
    };
  }

  const description = sanitizeOptionalString(body?.description, 2000);

  const rawContact = body?.contact && typeof body.contact === 'object' ? body.contact : {};
  const contact = {
    email: sanitizeOptionalString(rawContact.email, 160).toLowerCase(),
    phone: sanitizeOptionalString(rawContact.phone, 40),
    website: sanitizeOptionalString(rawContact.website, 250),
  };

  const rawLocation = body?.location && typeof body.location === 'object' ? body.location : {};
  const location = {
    city: sanitizeOptionalString(rawLocation.city, 100),
    area: sanitizeOptionalString(rawLocation.area, 120),
    address: sanitizeOptionalString(rawLocation.address, 250),
  };

  return {
    data: {
      businessName,
      description,
      category,
      contact,
      location,
    },
  };
}

// POST /api/providers/apply
router.post('/apply', requireAllowedOrigin, requireAuth, async (req, res) => {
  try {
    const walletAddress = req.user.walletAddress.toLowerCase();
    const { data, error } = validateProviderPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const existing = await ProviderProfile.findOne({ walletAddress });
    if (existing) {
      if (existing.approvalStatus === 'pending') {
        return res
          .status(409)
          .json({ error: 'A provider application for this wallet is already pending review.' });
      }
      if (existing.approvalStatus === 'approved') {
        return res
          .status(409)
          .json({ error: 'This wallet is already an approved provider.' });
      }

      // Rejected application can be resubmitted as pending
      existing.businessName = data.businessName;
      existing.description = data.description;
      existing.category = data.category;
      existing.contact = data.contact;
      existing.location = data.location;
      existing.approvalStatus = 'pending';
      existing.submittedAt = new Date();
      existing.reviewedAt = null;
      existing.reviewedBy = null;
      await existing.save();

      return res.json({ provider: existing });
    }

    const provider = await ProviderProfile.create({
      walletAddress,
      ...data,
      approvalStatus: 'pending',
      submittedAt: new Date(),
      reviewedAt: null,
      reviewedBy: null,
    });

    return res.status(201).json({ provider });
  } catch (err) {
    if (err?.code === 11000) {
      return res
        .status(409)
        .json({ error: 'A provider application for this wallet already exists.' });
    }
    if (err?.name === 'ValidationError') {
      return res.status(400).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Failed to submit provider application.' });
  }
});

// GET /api/providers/me
router.get('/me', requireAuth, async (req, res) => {
  try {
    const walletAddress = req.user.walletAddress.toLowerCase();
    const profile = await ProviderProfile.findOne({ walletAddress });
    return res.json({
      profile: profile || null,
      applicationStatus: profile ? profile.approvalStatus : null,
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch provider profile.' });
  }
});

// GET /api/providers/pending (curator only: list pending provider applications)
router.get('/pending', requireAuth, requireRole('curator'), async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { approvalStatus: 'pending' };
    const [applications, total] = await Promise.all([
      ProviderProfile.find(filter)
        .sort({ submittedAt: 1 })
        .skip(skip)
        .limit(limit)
        .select('-__v'),
      ProviderProfile.countDocuments(filter),
    ]);

    return res.json({
      applications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch pending provider applications.' });
  }
});

// GET /api/providers (public: approved providers only)
router.get('/', async (req, res) => {
  try {
    const filter = { approvalStatus: 'approved' };

    if (req.query.category !== undefined && req.query.category !== '') {
      const category = String(req.query.category).trim();
      if (!PROVIDER_CATEGORIES.includes(category)) {
        return res.status(400).json({
          error: `Invalid category. Must be one of: ${PROVIDER_CATEGORIES.join(', ')}.`,
        });
      }
      filter.category = category;
    }

    const { page, limit, skip } = parsePagination(req.query);
    const [providers, total] = await Promise.all([
      ProviderProfile.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-__v'),
      ProviderProfile.countDocuments(filter),
    ]);

    return res.json({
      providers,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch providers.' });
  }
});

// GET /api/providers/:walletAddress (public: approved profile only)
router.get('/:walletAddress', async (req, res) => {
  try {
    const rawAddress = req.params.walletAddress;
    if (!rawAddress || !ethers.isAddress(rawAddress)) {
      return res.status(400).json({ error: 'Invalid Ethereum wallet address.' });
    }

    const provider = await ProviderProfile.findOne({
      walletAddress: rawAddress.toLowerCase(),
      approvalStatus: 'approved',
    }).select('-__v');

    if (!provider) {
      return res.status(404).json({ error: 'Approved provider not found.' });
    }

    return res.json({ provider });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch provider profile.' });
  }
});

// PATCH /api/providers/:walletAddress/review (curator only)
router.patch(
  '/:walletAddress/review',
  requireAllowedOrigin,
  requireAuth,
  requireRole('curator'),
  async (req, res) => {
    try {
      const rawAddress = req.params.walletAddress;
      if (!rawAddress || !ethers.isAddress(rawAddress)) {
        return res.status(400).json({ error: 'Invalid Ethereum wallet address.' });
      }

      const targetWallet = rawAddress.toLowerCase();
      const reviewerWallet = req.user.walletAddress.toLowerCase();

      if (targetWallet === reviewerWallet) {
        return res
          .status(403)
          .json({ error: 'Users cannot review or approve their own provider application.' });
      }

      const decision =
        typeof req.body?.decision === 'string'
          ? req.body.decision.trim()
          : typeof req.body?.approvalStatus === 'string'
            ? req.body.approvalStatus.trim()
            : '';

      if (decision !== 'approved' && decision !== 'rejected') {
        return res
          .status(400)
          .json({ error: "Decision must be 'approved' or 'rejected'." });
      }

      const profile = await ProviderProfile.findOne({ walletAddress: targetWallet });
      if (!profile) {
        return res.status(404).json({ error: 'Provider application not found.' });
      }

      if (profile.approvalStatus !== 'pending') {
        return res
          .status(409)
          .json({ error: 'Only pending provider applications can be reviewed.' });
      }

      profile.approvalStatus = decision;
      profile.reviewedAt = new Date();
      profile.reviewedBy = reviewerWallet;
      await profile.save();

      const targetUser = await User.findOne({ walletAddress: targetWallet });
      if (targetUser) {
        if (decision === 'approved') {
          targetUser.providerApproved = true;
          if (!targetUser.roles.includes('provider')) {
            targetUser.roles.push('provider');
          }
        } else {
          targetUser.providerApproved = false;
          targetUser.roles = targetUser.roles.filter((r) => r !== 'provider');
          if (targetUser.activeRole === 'provider') {
            targetUser.activeRole = 'tourist';
          }
        }
        await targetUser.save();
      }

      return res.json({ provider: profile });
    } catch (_err) {
      return res.status(500).json({ error: 'Failed to review provider application.' });
    }
  }
);

module.exports = router;
