const express = require('express');
const mongoose = require('mongoose');
const { Service, isValidHttpUrl } = require('../models/Service');
const {
  ProviderProfile,
  PROVIDER_CATEGORIES,
} = require('../models/ProviderProfile');
const {
  requireAllowedOrigin,
  requireAuth,
  requireRole,
} = require('../middleware/auth');

const router = express.Router();

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 12));
  return { page, limit, skip: (page - 1) * limit };
}

function validateServiceFields(body, { partial = false } = {}) {
  const updates = {};

  if (!partial || body?.title !== undefined) {
    const title = typeof body?.title === 'string' ? body.title.trim() : '';
    if (title.length < 2 || title.length > 140) {
      return { error: 'title must be between 2 and 140 characters.' };
    }
    updates.title = title;
  }

  if (!partial || body?.description !== undefined) {
    const description =
      typeof body?.description === 'string' ? body.description.trim() : '';
    if (description.length < 10 || description.length > 3000) {
      return { error: 'description must be between 10 and 3000 characters.' };
    }
    updates.description = description;
  }

  if (!partial || body?.category !== undefined) {
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    if (!PROVIDER_CATEGORIES.includes(category)) {
      return {
        error: `category must be one of: ${PROVIDER_CATEGORIES.join(', ')}.`,
      };
    }
    updates.category = category;
  }

  if (!partial || body?.price !== undefined) {
    const price = Number(body?.price);
    if (!Number.isFinite(price) || price <= 0) {
      return { error: 'price must be a positive number.' };
    }
    updates.price = price;
  }

  if (!partial || body?.currency !== undefined) {
    const currency =
      typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : '';
    if (!/^[A-Z]{2,10}$/.test(currency)) {
      return { error: 'currency must be a valid 2-10 letter code (e.g., AVAX, USD, PKR).' };
    }
    updates.currency = currency;
  }

  if (!partial || body?.location !== undefined) {
    const rawLoc = body?.location;
    if (!rawLoc || typeof rawLoc !== 'object' || Array.isArray(rawLoc)) {
      return { error: 'location must be an object with at least a city field.' };
    }
    const city = typeof rawLoc.city === 'string' ? rawLoc.city.trim().slice(0, 100) : '';
    if (!city) {
      return { error: 'location.city is required.' };
    }
    updates.location = {
      city,
      area: typeof rawLoc.area === 'string' ? rawLoc.area.trim().slice(0, 120) : '',
      address: typeof rawLoc.address === 'string' ? rawLoc.address.trim().slice(0, 250) : '',
    };
  }

  if (body?.images !== undefined) {
    if (!Array.isArray(body.images) || body.images.length > 10) {
      return { error: 'images must be an array of at most 10 URLs.' };
    }
    const sanitizedImages = [];
    for (const url of body.images) {
      if (!isValidHttpUrl(url)) {
        return { error: 'Every image entry must be a valid HTTP or HTTPS URL.' };
      }
      sanitizedImages.push(url.trim());
    }
    updates.images = sanitizedImages;
  }

  if (partial && Object.keys(updates).length === 0) {
    return { error: 'No valid updatable fields provided.' };
  }

  return { data: updates };
}

// POST /api/services (approved provider only)
router.post(
  '/',
  requireAllowedOrigin,
  requireAuth,
  requireRole('provider'),
  async (req, res) => {
    try {
      const providerWallet = req.user.walletAddress.toLowerCase();
      const profile = await ProviderProfile.findOne({
        walletAddress: providerWallet,
        approvalStatus: 'approved',
      });

      if (!profile) {
        return res
          .status(403)
          .json({ error: 'Only approved providers may publish services.' });
      }

      const { data, error } = validateServiceFields(req.body, { partial: false });
      if (error) {
        return res.status(400).json({ error });
      }

      const service = await Service.create({
        providerWallet,
        providerProfile: profile._id,
        ...data,
        isActive: true,
      });

      return res.status(201).json({ service });
    } catch (err) {
      if (err?.name === 'ValidationError') {
        return res.status(400).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to create service.' });
    }
  }
);

// GET /api/services/mine (authenticated provider's own services, active & inactive)
router.get('/mine', requireAuth, requireRole('provider'), async (req, res) => {
  try {
    const providerWallet = req.user.walletAddress.toLowerCase();
    const { page, limit, skip } = parsePagination(req.query);
    const filter = { providerWallet };

    const [services, total] = await Promise.all([
      Service.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-__v'),
      Service.countDocuments(filter),
    ]);

    return res.json({
      services,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch your services.' });
  }
});

// GET /api/services (public: active services of approved providers only)
router.get('/', async (req, res) => {
  try {
    const approvedProviderIds = await ProviderProfile.find({
      approvalStatus: 'approved',
    }).distinct('_id');

    const filter = {
      isActive: true,
      providerProfile: { $in: approvedProviderIds },
    };

    if (req.query.category !== undefined && req.query.category !== '') {
      const category = String(req.query.category).trim();
      if (!PROVIDER_CATEGORIES.includes(category)) {
        return res.status(400).json({
          error: `Invalid category. Must be one of: ${PROVIDER_CATEGORIES.join(', ')}.`,
        });
      }
      filter.category = category;
    }

    if (req.query.city !== undefined && String(req.query.city).trim() !== '') {
      const cityPattern = escapeRegex(String(req.query.city).trim());
      filter['location.city'] = new RegExp(cityPattern, 'i');
    }

    if (req.query.search !== undefined && String(req.query.search).trim() !== '') {
      const searchPattern = escapeRegex(String(req.query.search).trim());
      const regex = new RegExp(searchPattern, 'i');
      filter.$or = [{ title: regex }, { description: regex }];
    }

    const { page, limit, skip } = parsePagination(req.query);
    const [services, total] = await Promise.all([
      Service.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate(
          'providerProfile',
          'businessName walletAddress category location approvalStatus'
        )
        .select('-__v'),
      Service.countDocuments(filter),
    ]);

    return res.json({
      services,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch services.' });
  }
});

// GET /api/services/:id (public: active service of approved provider only)
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid service ID.' });
    }

    const service = await Service.findOne({
      _id: req.params.id,
      isActive: true,
    })
      .populate(
        'providerProfile',
        'businessName walletAddress category location approvalStatus'
      )
      .select('-__v');

    if (
      !service ||
      !service.providerProfile ||
      service.providerProfile.approvalStatus !== 'approved'
    ) {
      return res.status(404).json({ error: 'Service not found.' });
    }

    return res.json({ service });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to fetch service.' });
  }
});

// PATCH /api/services/:id (owning approved provider only)
router.patch(
  '/:id',
  requireAllowedOrigin,
  requireAuth,
  requireRole('provider'),
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ error: 'Invalid service ID.' });
      }

      const service = await Service.findById(req.params.id);
      if (!service) {
        return res.status(404).json({ error: 'Service not found.' });
      }

      const callerWallet = req.user.walletAddress.toLowerCase();
      if (service.providerWallet !== callerWallet) {
        return res.status(403).json({ error: 'You may only edit your own services.' });
      }

      const profile = await ProviderProfile.findOne({
        walletAddress: callerWallet,
        approvalStatus: 'approved',
      });
      if (!profile) {
        return res
          .status(403)
          .json({ error: 'Only approved providers may edit services.' });
      }

      const { data, error } = validateServiceFields(req.body, { partial: true });
      if (error) {
        return res.status(400).json({ error });
      }

      Object.assign(service, data);
      await service.save();

      return res.json({ service });
    } catch (err) {
      if (err?.name === 'ValidationError') {
        return res.status(400).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Failed to update service.' });
    }
  }
);

// PATCH /api/services/:id/status (owning provider only)
router.patch(
  '/:id/status',
  requireAllowedOrigin,
  requireAuth,
  requireRole('provider'),
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ error: 'Invalid service ID.' });
      }

      if (typeof req.body?.isActive !== 'boolean') {
        return res.status(400).json({ error: 'isActive must be a boolean.' });
      }

      const service = await Service.findById(req.params.id);
      if (!service) {
        return res.status(404).json({ error: 'Service not found.' });
      }

      const callerWallet = req.user.walletAddress.toLowerCase();
      if (service.providerWallet !== callerWallet) {
        return res
          .status(403)
          .json({ error: 'You may only update the status of your own services.' });
      }

      service.isActive = req.body.isActive;
      await service.save();

      return res.json({ service });
    } catch (_err) {
      return res.status(500).json({ error: 'Failed to update service status.' });
    }
  }
);

module.exports = router;
