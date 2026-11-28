const crypto = require('crypto');

const ALLOWED_ROLES = ['tourist', 'provider', 'arbitrator', 'curator'];

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function generateSecureToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex');
}

function buildSiweMessage({
  domain,
  address,
  uri,
  chainId,
  nonce,
  issuedAt,
  expirationTime,
}) {
  return [
    `${domain} wants you to sign in with your Ethereum account:`,
    address,
    '',
    'Sign in to SafarTrust on Avalanche Fuji.',
    '',
    `URI: ${uri}`,
    'Version: 1',
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    `Expiration Time: ${expirationTime}`,
  ].join('\n');
}

function deriveUserRoles({ existingUser, onChainFlags }) {
  const roles = ['tourist'];

  if (existingUser && existingUser.providerApproved === true) {
    roles.push('provider');
  }
  if (onChainFlags && onChainFlags.isArbitrator === true) {
    roles.push('arbitrator');
  }
  if (onChainFlags && onChainFlags.isCurator === true) {
    roles.push('curator');
  }

  const existingActive = existingUser?.activeRole;
  const activeRole =
    existingActive && roles.includes(existingActive) ? existingActive : 'tourist';

  return { roles, activeRole };
}

module.exports = {
  ALLOWED_ROLES,
  sha256,
  generateSecureToken,
  buildSiweMessage,
  deriveUserRoles,
};
