const { User } = require('../models/User');
const Session = require('../models/Session');
const { sha256 } = require('../utils/authUtils');

const SESSION_COOKIE_NAME = 'safartrust_session';

function getAllowedOrigins() {
  const raw = process.env.FRONTEND_ORIGIN || 'http://localhost:5174';
  return raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function getAllowedOrigin() {
  return getAllowedOrigins()[0] || 'http://localhost:5174';
}

function isOriginAllowed(origin) {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  return getAllowedOrigins().includes(normalized);
}

function requireAllowedOrigin(req, res, next) {
  const allowedOrigins = getAllowedOrigins();
  const origin = req.get('origin');
  const referer = req.get('referer');

  if (origin && !isOriginAllowed(origin)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  if (
    !origin &&
    referer &&
    !allowedOrigins.some((allowed) => referer.startsWith(allowed))
  ) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  return next();
}

async function requireAuth(req, res, next) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const sessionIdHash = sha256(rawToken);
    const now = new Date();
    const session = await Session.findOne({ sessionIdHash });

    if (!session || session.revokedAt !== null || session.expiresAt <= now) {
      return res.status(401).json({ error: 'Invalid or expired session.' });
    }

    const user = await User.findOne({ walletAddress: session.walletAddress });
    if (!user) {
      return res.status(401).json({ error: 'User not found.' });
    }

    req.user = user;
    req.session = session;
    req.sessionIdHash = sessionIdHash;
    return next();
  } catch (_err) {
    return res.status(500).json({ error: 'Authentication check failed.' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const hasRole =
      Array.isArray(req.user.roles) &&
      req.user.roles.some((role) => allowedRoles.includes(role));

    if (!hasRole) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    return next();
  };
}

module.exports = {
  SESSION_COOKIE_NAME,
  getAllowedOrigin,
  getAllowedOrigins,
  isOriginAllowed,
  requireAllowedOrigin,
  requireAuth,
  requireRole,
};
