require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const { ethers } = require('ethers');
const mongoose = require('mongoose');

const { connectDB } = require('../config/db');
const authRoutes = require('../routes/auth');
const providerRoutes = require('../routes/providers');
const serviceRoutes = require('../routes/services');
const { User } = require('../models/User');
const AuthNonce = require('../models/AuthNonce');
const Session = require('../models/Session');
const { ProviderProfile } = require('../models/ProviderProfile');
const { Service } = require('../models/Service');
const { sha256, generateSecureToken } = require('../utils/authUtils');
const { SESSION_COOKIE_NAME } = require('../middleware/auth');

let server;
let baseUrl;

const createdWallets = [];
const createdServiceIds = [];

async function createIsolatedSessionForWallet(walletAddress, roles = ['tourist']) {
  const normalized = walletAddress.toLowerCase();
  createdWallets.push(normalized);

  await User.findOneAndUpdate(
    { walletAddress: normalized },
    {
      $set: {
        walletAddress: normalized,
        roles,
        activeRole: roles[0],
        providerApproved: roles.includes('provider'),
      },
    },
    { upsert: true, new: true }
  );

  const rawToken = generateSecureToken(32);
  await Session.create({
    sessionIdHash: sha256(rawToken),
    walletAddress: normalized,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    userAgent: 'node-test',
  });

  return `${SESSION_COOKIE_NAME}=${rawToken}`;
}

test.before(async () => {
  await connectDB();

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/providers', providerRoutes);
  app.use('/api/services', serviceRoutes);

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdServiceIds.length > 0) {
    await Service.deleteMany({ _id: { $in: createdServiceIds } });
  }
  if (createdWallets.length > 0) {
    await Promise.all([
      Service.deleteMany({ providerWallet: { $in: createdWallets } }),
      ProviderProfile.deleteMany({ walletAddress: { $in: createdWallets } }),
      Session.deleteMany({ walletAddress: { $in: createdWallets } }),
      AuthNonce.deleteMany({ walletAddress: { $in: createdWallets } }),
      User.deleteMany({ walletAddress: { $in: createdWallets } }),
    ]);
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test('Auth regression: nonce -> verify -> me -> logout works with random wallet', async () => {
  const tempWallet = ethers.Wallet.createRandom();
  createdWallets.push(tempWallet.address.toLowerCase());

  const nonceRes = await fetch(`${baseUrl}/api/auth/nonce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ walletAddress: tempWallet.address, chainId: 43113 }),
  });
  assert.equal(nonceRes.status, 200);
  const { nonce, message } = await nonceRes.json();
  assert.ok(nonce && message);

  const signature = await tempWallet.signMessage(message);
  const verifyRes = await fetch(`${baseUrl}/api/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      walletAddress: tempWallet.address,
      chainId: 43113,
      message,
      nonce,
      signature,
    }),
  });
  assert.equal(verifyRes.status, 200);
  const setCookie = verifyRes.headers.get('set-cookie');
  assert.ok(setCookie && setCookie.includes(SESSION_COOKIE_NAME));
  const cookiePair = setCookie.split(';')[0];

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookiePair },
  });
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.user.walletAddress, tempWallet.address.toLowerCase());

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookiePair },
  });
  assert.equal(logoutRes.status, 200);
});

test('Provider & Service lifecycle, RBAC, validation, and public filtering', async () => {
  const providerWallet = ethers.Wallet.createRandom().address;
  const otherProviderWallet = ethers.Wallet.createRandom().address;
  const curatorWallet = ethers.Wallet.createRandom().address;
  const spoofedWallet = ethers.Wallet.createRandom().address;

  const providerCookie = await createIsolatedSessionForWallet(providerWallet, ['tourist']);
  const otherProviderCookie = await createIsolatedSessionForWallet(otherProviderWallet, [
    'tourist',
    'provider',
  ]);
  const curatorCookie = await createIsolatedSessionForWallet(curatorWallet, [
    'tourist',
    'curator',
  ]);

  // Create approved profile for otherProviderWallet so we can test cross-provider ownership
  const otherProfile = await ProviderProfile.create({
    walletAddress: otherProviderWallet.toLowerCase(),
    businessName: 'Other Mountain Tours',
    category: 'tour_guide',
    approvalStatus: 'approved',
  });

  // 1. Provider application requires authentication
  const unauthApply = await fetch(`${baseUrl}/api/providers/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ businessName: 'Test Lodge', category: 'hotel' }),
  });
  assert.equal(unauthApply.status, 401);

  // 2. Application wallet is taken from authenticated user, starts as pending
  const applyRes = await fetch(`${baseUrl}/api/providers/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({
      walletAddress: spoofedWallet,
      approvalStatus: 'approved',
      businessName: 'Hunza Valley Lodge',
      description: 'Mountain stay in Karimabad.',
      category: 'hotel',
      location: { city: 'Hunza', area: 'Karimabad' },
      contact: { email: 'lodge@example.com' },
    }),
  });
  assert.equal(applyRes.status, 201);
  const { provider: createdProfile } = await applyRes.json();
  assert.equal(createdProfile.walletAddress, providerWallet.toLowerCase());
  assert.equal(createdProfile.approvalStatus, 'pending');

  // Duplicate pending application is rejected
  const dupApplyRes = await fetch(`${baseUrl}/api/providers/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({ businessName: 'Hunza Valley Lodge', category: 'hotel' }),
  });
  assert.equal(dupApplyRes.status, 409);

  // 3. Pending provider is excluded from public endpoints
  const publicListBefore = await fetch(`${baseUrl}/api/providers?category=hotel`);
  assert.equal(publicListBefore.status, 200);
  const listBeforeJson = await publicListBefore.json();
  assert.equal(
    listBeforeJson.providers.some((p) => p.walletAddress === providerWallet.toLowerCase()),
    false
  );

  const publicSingleBefore = await fetch(`${baseUrl}/api/providers/${providerWallet}`);
  assert.equal(publicSingleBefore.status, 404);

  // 4. Provider cannot approve themselves; ordinary user cannot approve
  const selfApproveRes = await fetch(`${baseUrl}/api/providers/${providerWallet}/review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({ decision: 'approved' }),
  });
  assert.equal(selfApproveRes.status, 403);

  // Curator cannot approve their own application either
  await ProviderProfile.create({
    walletAddress: curatorWallet.toLowerCase(),
    businessName: 'Curator Self Biz',
    category: 'transport',
    approvalStatus: 'pending',
  });
  const curatorSelfRes = await fetch(`${baseUrl}/api/providers/${curatorWallet}/review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: curatorCookie },
    body: JSON.stringify({ decision: 'approved' }),
  });
  assert.equal(curatorSelfRes.status, 403);

  // 5. Pending provider cannot publish services
  const unapprovedServiceRes = await fetch(`${baseUrl}/api/services`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({
      title: 'Mountain Suite',
      description: 'Scenic mountain suite with breakfast.',
      category: 'hotel',
      price: 120,
      currency: 'USD',
      location: { city: 'Hunza' },
    }),
  });
  assert.equal(unapprovedServiceRes.status, 403);

  // 6. Only curator can approve; User.providerApproved & roles update consistently
  const approveRes = await fetch(`${baseUrl}/api/providers/${providerWallet}/review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: curatorCookie },
    body: JSON.stringify({ decision: 'approved' }),
  });
  assert.equal(approveRes.status, 200);
  const approveJson = await approveRes.json();
  assert.equal(approveJson.provider.approvalStatus, 'approved');

  const updatedUser = await User.findOne({ walletAddress: providerWallet.toLowerCase() });
  assert.equal(updatedUser.providerApproved, true);
  assert.ok(updatedUser.roles.includes('provider'));

  // 7. Public provider endpoint now includes approved provider
  const publicSingleAfter = await fetch(`${baseUrl}/api/providers/${providerWallet}`);
  assert.equal(publicSingleAfter.status, 200);

  // 8. Invalid inputs are rejected
  const invalidWalletRes = await fetch(`${baseUrl}/api/providers/not-a-wallet`);
  assert.equal(invalidWalletRes.status, 400);

  const invalidServiceIdRes = await fetch(`${baseUrl}/api/services/not-an-object-id`);
  assert.equal(invalidServiceIdRes.status, 400);

  const invalidCategoryRes = await fetch(`${baseUrl}/api/services`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({
      title: 'Bad Category',
      description: 'Valid description length here.',
      category: 'airline',
      price: 10,
      currency: 'AVAX',
      location: { city: 'Hunza' },
    }),
  });
  assert.equal(invalidCategoryRes.status, 400);

  const invalidPriceRes = await fetch(`${baseUrl}/api/services`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({
      title: 'Zero Price',
      description: 'Valid description length here.',
      category: 'hotel',
      price: -5,
      currency: 'AVAX',
      location: { city: 'Hunza' },
    }),
  });
  assert.equal(invalidPriceRes.status, 400);

  // 9. Approved provider can publish a valid service
  const createServiceRes = await fetch(`${baseUrl}/api/services`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({
      providerWallet: spoofedWallet,
      title: 'Rakaposhi View Suite',
      description: 'Private stone suite overlooking Rakaposhi peak.',
      category: 'hotel',
      price: 145,
      currency: 'USD',
      location: { city: 'Hunza', area: 'Karimabad' },
      images: ['https://example.com/suite.jpg'],
    }),
  });
  assert.equal(createServiceRes.status, 201);
  const { service: createdService } = await createServiceRes.json();
  createdServiceIds.push(createdService._id);
  assert.equal(createdService.providerWallet, providerWallet.toLowerCase());
  assert.equal(createdService.currency, 'USD');

  // 10. Another provider cannot edit or deactivate this service
  const otherEditRes = await fetch(`${baseUrl}/api/services/${createdService._id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: otherProviderCookie },
    body: JSON.stringify({ title: 'Hijacked Title' }),
  });
  assert.equal(otherEditRes.status, 403);

  const otherStatusRes = await fetch(`${baseUrl}/api/services/${createdService._id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: otherProviderCookie },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(otherStatusRes.status, 403);

  // 11. Owning provider can deactivate service; inactive service is excluded from public listings
  const deactivateRes = await fetch(`${baseUrl}/api/services/${createdService._id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deactivateRes.status, 200);

  const publicServiceAfterDeactivate = await fetch(
    `${baseUrl}/api/services/${createdService._id}`
  );
  assert.equal(publicServiceAfterDeactivate.status, 404);

  // 12. Provider's own /mine endpoint still includes their inactive service
  const mineRes = await fetch(`${baseUrl}/api/services/mine`, {
    headers: { Cookie: providerCookie },
  });
  assert.equal(mineRes.status, 200);
  const mineJson = await mineRes.json();
  assert.ok(mineJson.services.some((s) => s._id === createdService._id && s.isActive === false));

  // 13. Curator /pending endpoint requires curator role and lists pending apps only
  const unauthPending = await fetch(`${baseUrl}/api/providers/pending`, {
    headers: { Cookie: providerCookie },
  });
  assert.equal(unauthPending.status, 403);

  const curatorPending = await fetch(`${baseUrl}/api/providers/pending`, {
    headers: { Cookie: curatorCookie },
  });
  assert.equal(curatorPending.status, 200);
  const pendingJson = await curatorPending.json();
  assert.ok(
    pendingJson.applications.some((a) => a.walletAddress === curatorWallet.toLowerCase())
  );

  // Ensure unused variable lint-free reference
  assert.ok(otherProfile._id);
});
