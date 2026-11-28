const express = require('express');
const rateLimit = require('express-rate-limit');
const { ethers } = require('ethers');
const AuthNonce = require('../models/AuthNonce');
const { User } = require('../models/User');
const Session = require('../models/Session');
const {
  sha256,
  generateSecureToken,
  buildSiweMessage,
  deriveUserRoles,
} = require('../utils/authUtils');
const { getOnChainRoleFlags } = require('../services/contractRoles');
const {
  SESSION_COOKIE_NAME,
  requireAllowedOrigin,
  requireAuth,
} = require('../middleware/auth');

const router = express.Router();

const FUJI_CHAIN_ID = 43113;
const NONCE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const nonceLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many nonce requests. Please try again later.' },
});

const verifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification attempts. Please try again later.' },
});

function getSessionCookieOptions() {
  const originEnv = process.env.FRONTEND_ORIGIN || '';
  const isHttpsCrossSite =
    process.env.NODE_ENV === 'production' || originEnv.startsWith('https://');

  return {
    httpOnly: true,
    sameSite: isHttpsCrossSite ? 'none' : 'lax',
    secure: isHttpsCrossSite,
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

router.post('/nonce', nonceLimiter, requireAllowedOrigin, async (req, res) => {
  try {
    const rawAddress = req.body?.walletAddress;
    const rawChainId = req.body?.chainId;

    if (!rawAddress || !ethers.isAddress(rawAddress)) {
      return res.status(400).json({ error: 'Valid Ethereum walletAddress is required.' });
    }

    if (Number(rawChainId) !== FUJI_CHAIN_ID) {
      return res.status(400).json({ error: 'Chain ID must be 43113 (Avalanche Fuji).' });
    }

    const checksumAddress = ethers.getAddress(rawAddress);
    const normalizedAddress = checksumAddress.toLowerCase();
    const nonce = generateSecureToken(16);
    const issuedAtDate = new Date();
    const expiresAt = new Date(issuedAtDate.getTime() + NONCE_TTL_MS);
    const domain = process.env.AUTH_DOMAIN || 'localhost';
    const uri = process.env.FRONTEND_ORIGIN || 'http://localhost:5174';

    const message = buildSiweMessage({
      domain,
      address: checksumAddress,
      uri,
      chainId: FUJI_CHAIN_ID,
      nonce,
      issuedAt: issuedAtDate.toISOString(),
      expirationTime: expiresAt.toISOString(),
    });

    await AuthNonce.create({
      walletAddress: normalizedAddress,
      nonce,
      message,
      chainId: FUJI_CHAIN_ID,
      domain,
      expiresAt,
    });

    return res.json({
      nonce,
      message,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Failed to generate authentication nonce.' });
  }
});

router.post('/verify', verifyLimiter, requireAllowedOrigin, async (req, res) => {
  try {
    const { walletAddress, chainId, message, nonce, signature } = req.body || {};

    if (!walletAddress || !ethers.isAddress(walletAddress)) {
      return res.status(400).json({ error: 'Authentication failed.' });
    }
    if (Number(chainId) !== FUJI_CHAIN_ID) {
      return res.status(400).json({ error: 'Authentication failed.' });
    }
    if (
      typeof message !== 'string' ||
      !message ||
      typeof nonce !== 'string' ||
      !nonce ||
      typeof signature !== 'string' ||
      !signature
    ) {
      return res.status(400).json({ error: 'Authentication failed.' });
    }

    const checksumAddress = ethers.getAddress(walletAddress);
    const normalizedAddress = checksumAddress.toLowerCase();
    const now = new Date();

    // Atomically consume matching unused, unexpired nonce with exact message
    const consumedNonce = await AuthNonce.findOneAndUpdate(
      {
        walletAddress: normalizedAddress,
        nonce,
        message,
        chainId: FUJI_CHAIN_ID,
        usedAt: null,
        expiresAt: { $gt: now },
      },
      { $set: { usedAt: now } },
      { new: true }
    );

    if (!consumedNonce) {
      return res.status(401).json({ error: 'Invalid or expired authentication challenge.' });
    }

    let recoveredAddress;
    try {
      recoveredAddress = ethers.verifyMessage(message, signature);
    } catch (_sigErr) {
      return res.status(401).json({ error: 'Invalid signature.' });
    }

    if (recoveredAddress.toLowerCase() !== normalizedAddress) {
      return res.status(401).json({ error: 'Invalid signature.' });
    }

    const existingUser = await User.findOne({ walletAddress: normalizedAddress });
    const onChainFlags = await getOnChainRoleFlags(checksumAddress);
    const { roles, activeRole } = deriveUserRoles({ existingUser, onChainFlags });

    let user = existingUser;
    if (user) {
      user.roles = roles;
      user.activeRole = activeRole;
      await user.save();
    } else {
      user = await User.create({
        walletAddress: normalizedAddress,
        roles,
        activeRole,
        providerApproved: false,
      });
    }

    const rawSessionToken = generateSecureToken(32);
    const sessionIdHash = sha256(rawSessionToken);
    const sessionExpiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await Session.create({
      sessionIdHash,
      walletAddress: normalizedAddress,
      expiresAt: sessionExpiresAt,
      userAgent: req.get('user-agent') || '',
    });

    res.cookie(SESSION_COOKIE_NAME, rawSessionToken, getSessionCookieOptions());

    return res.json({
      user: {
        walletAddress: user.walletAddress,
        roles: user.roles,
        activeRole: user.activeRole,
        providerApproved: user.providerApproved,
      },
      blockchainRoleCheck: onChainFlags.rpcError ? 'unavailable' : 'verified',
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    user: {
      walletAddress: req.user.walletAddress,
      roles: req.user.roles,
      activeRole: req.user.activeRole,
      providerApproved: req.user.providerApproved,
    },
  });
});

router.post('/logout', requireAllowedOrigin, async (req, res) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken && typeof rawToken === 'string') {
      const sessionIdHash = sha256(rawToken);
      await Session.updateOne(
        { sessionIdHash, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    const { maxAge: _omit, ...clearOpts } = getSessionCookieOptions();
    res.clearCookie(SESSION_COOKIE_NAME, clearOpts);

    return res.json({ status: 'logged_out' });
  } catch (_err) {
    return res.status(500).json({ error: 'Logout failed.' });
  }
});

module.exports = router;
