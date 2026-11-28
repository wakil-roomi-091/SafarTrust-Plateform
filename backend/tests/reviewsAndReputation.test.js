require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const { ethers } = require('ethers');
const mongoose = require('mongoose');

const { connectDB } = require('../config/db');
const { createReviewsRouter } = require('../routes/reviews');
const { FUJI_CHAIN_ID, VerificationError, escrowInterface } = require('../services/escrowVerifier');
const { verifyReviewOperation } = require('../services/reviewVerifier');
const { User } = require('../models/User');
const Session = require('../models/Session');
const { ProviderProfile } = require('../models/ProviderProfile');
const { Service } = require('../models/Service');
const { Booking } = require('../models/Booking');
const { Review } = require('../models/Review');
const { sha256, generateSecureToken } = require('../utils/authUtils');
const { SESSION_COOKIE_NAME } = require('../middleware/auth');

const DEPLOYED_CONTRACT =
  process.env.CONTRACT_ADDRESS || '0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19';

let server;
let baseUrl;

const createdWallets = [];
const createdServiceIds = [];
const createdBookingRefs = [];
const mockReviewFixtures = new Map();

function buildReviewLog(bookingId, tourist, provider, rating, reviewHash) {
  const fragment = escrowInterface.getEvent('ReviewSubmitted');
  const encoded = escrowInterface.encodeEventLog(fragment, [
    bookingId,
    tourist,
    provider,
    rating,
    reviewHash,
  ]);
  return {
    address: DEPLOYED_CONTRACT,
    topics: encoded.topics,
    data: encoded.data,
  };
}

async function createSession(walletAddress, roles = ['tourist']) {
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
    { upsert: true, returnDocument: 'after' }
  );

  const rawToken = generateSecureToken(32);
  await Session.create({
    sessionIdHash: sha256(rawToken),
    walletAddress: normalized,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    userAgent: 'node-test-3g',
  });

  return `${SESSION_COOKIE_NAME}=${rawToken}`;
}

test.before(async () => {
  await connectDB();

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.use(
    '/api/reviews',
    createReviewsRouter({
      verifyOperation: async ({ txHash, review }) => {
        const deps = mockReviewFixtures.get(txHash.toLowerCase());
        if (!deps) {
          throw new VerificationError('Mock review fixture missing', {
            statusCode: 409,
            code: 'TX_PENDING',
          });
        }
        return verifyReviewOperation({ txHash, review, deps });
      },
    })
  );

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (createdBookingRefs.length > 0) {
    await Review.deleteMany({ bookingRef: { $in: createdBookingRefs } });
    await Booking.deleteMany({ bookingRef: { $in: createdBookingRefs } });
  }
  if (createdServiceIds.length > 0) {
    await Service.deleteMany({ _id: { $in: createdServiceIds } });
  }
  if (createdWallets.length > 0) {
    await Promise.all([
      ProviderProfile.deleteMany({ walletAddress: { $in: createdWallets } }),
      Session.deleteMany({ walletAddress: { $in: createdWallets } }),
      User.deleteMany({ walletAddress: { $in: createdWallets } }),
    ]);
  }
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.disconnect();
});

test('Verified reviews: eligibility, rating boundaries, authorization, verification, duplicate prevention, and public retrieval', async () => {
  const tourist = ethers.Wallet.createRandom().address.toLowerCase();
  const otherTourist = ethers.Wallet.createRandom().address.toLowerCase();
  const provider = ethers.Wallet.createRandom().address.toLowerCase();

  const touristCookie = await createSession(tourist, ['tourist']);
  const otherTouristCookie = await createSession(otherTourist, ['tourist']);

  const profile = await ProviderProfile.create({
    walletAddress: provider,
    businessName: 'Baltit Heritage Inn',
    category: 'hotel',
    approvalStatus: 'approved',
  });
  const service = await Service.create({
    providerWallet: provider,
    providerProfile: profile._id,
    title: 'Heritage Suite',
    description: 'Traditional stone suite in Baltit.',
    category: 'hotel',
    price: 3.0,
    currency: 'AVAX',
    location: { city: 'Hunza' },
    isActive: true,
  });
  createdServiceIds.push(service._id);

  const nowSec = Math.floor(Date.now() / 1000);
  const amountWei = ethers.parseEther('3.0').toString();
  const termsHash = ethers.keccak256(ethers.toUtf8Bytes('3g-terms'));

  const eligibleRef1 = `ST-3G-1-${Date.now()}`;
  const eligibleRef5 = `ST-3G-5-${Date.now()}`;
  const disputeReleasedRef = `ST-3G-DISP-${Date.now()}`;
  const deadlockRef = `ST-3G-DEAD-${Date.now()}`;
  createdBookingRefs.push(eligibleRef1, eligibleRef5, disputeReleasedRef, deadlockRef);

  await Booking.insertMany([
    {
      bookingRef: eligibleRef1,
      onChainBookingId: '601',
      touristWallet: tourist,
      providerWallet: provider,
      service: service._id,
      providerProfile: profile._id,
      amountWei,
      currency: 'AVAX',
      serviceStartTime: new Date((nowSec + 3600) * 1000),
      serviceEndTime: new Date((nowSec + 7200) * 1000),
      cancellationCutoffTime: new Date((nowSec + 1800) * 1000),
      termsHash,
      termsSnapshot: { bookingRef: eligibleRef1 },
      verifiedOnChainStatus: 'Released',
      touristConfirmed: true,
      providerConfirmed: true,
      syncStatus: 'verified',
    },
    {
      bookingRef: eligibleRef5,
      onChainBookingId: '602',
      touristWallet: tourist,
      providerWallet: provider,
      service: service._id,
      providerProfile: profile._id,
      amountWei,
      currency: 'AVAX',
      serviceStartTime: new Date((nowSec + 3600) * 1000),
      serviceEndTime: new Date((nowSec + 7200) * 1000),
      cancellationCutoffTime: new Date((nowSec + 1800) * 1000),
      termsHash,
      termsSnapshot: { bookingRef: eligibleRef5 },
      verifiedOnChainStatus: 'Released',
      touristConfirmed: true,
      providerConfirmed: true,
      syncStatus: 'verified',
    },
    {
      bookingRef: disputeReleasedRef,
      onChainBookingId: '603',
      touristWallet: tourist,
      providerWallet: provider,
      service: service._id,
      providerProfile: profile._id,
      amountWei,
      currency: 'AVAX',
      serviceStartTime: new Date((nowSec + 3600) * 1000),
      serviceEndTime: new Date((nowSec + 7200) * 1000),
      cancellationCutoffTime: new Date((nowSec + 1800) * 1000),
      termsHash,
      termsSnapshot: { bookingRef: disputeReleasedRef },
      verifiedOnChainStatus: 'Released',
      touristConfirmed: false,
      providerConfirmed: false, // Dispute-resolved Released -> NOT eligible
      syncStatus: 'verified',
    },
    {
      bookingRef: deadlockRef,
      onChainBookingId: '604',
      touristWallet: tourist,
      providerWallet: provider,
      service: service._id,
      providerProfile: profile._id,
      amountWei,
      currency: 'AVAX',
      serviceStartTime: new Date((nowSec + 3600) * 1000),
      serviceEndTime: new Date((nowSec + 7200) * 1000),
      cancellationCutoffTime: new Date((nowSec + 1800) * 1000),
      termsHash,
      termsSnapshot: { bookingRef: deadlockRef },
      verifiedOnChainStatus: 'DeadlockSettled',
      touristConfirmed: false,
      providerConfirmed: false,
      syncStatus: 'verified',
    },
  ]);

  // 1. Ineligible bookings rejected (dispute-released & deadlock-settled)
  for (const badRef of [disputeReleasedRef, deadlockRef]) {
    const res = await fetch(`${baseUrl}/api/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({
        bookingRef: badRef,
        rating: 5,
        title: 'Should fail',
        comment: 'Not eligible for review.',
      }),
    });
    assert.equal(res.status, 409);
  }

  // 2. Unauthorized tourist rejected
  const unauthRes = await fetch(`${baseUrl}/api/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: otherTouristCookie },
    body: JSON.stringify({
      bookingRef: eligibleRef1,
      rating: 5,
      title: 'Wrong user',
      comment: 'Not my booking.',
    }),
  });
  assert.equal(unauthRes.status, 403);

  // 3. Invalid ratings rejected (0, 6, 3.5)
  for (const badRating of [0, 6, 3.5]) {
    const res = await fetch(`${baseUrl}/api/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({
        bookingRef: eligibleRef1,
        rating: badRating,
        title: 'Invalid rating',
        comment: 'Rating out of bounds.',
      }),
    });
    assert.equal(res.status, 400);
  }

  // 4. Rating boundaries 1 and 5 accepted & verified on-chain
  for (const [ref, idBig, ratingVal] of [
    [eligibleRef1, 601n, 1],
    [eligibleRef5, 602n, 5],
  ]) {
    const prep = await fetch(`${baseUrl}/api/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({
        bookingRef: ref,
        rating: ratingVal,
        title: `Rating ${ratingVal}`,
        comment: `Detailed review with rating ${ratingVal}.`,
        highlights: ['Punctual'],
      }),
    });
    assert.equal(prep.status, 201);
    const { reviewHash } = await prep.json();

    const txHash = ethers
      .keccak256(ethers.toUtf8Bytes(`review-tx-${ref}`))
      .toLowerCase();

    mockReviewFixtures.set(txHash, {
      contractAddress: DEPLOYED_CONTRACT,
      provider: {
        getNetwork: async () => ({ chainId: BigInt(FUJI_CHAIN_ID) }),
        getTransaction: async () => ({ from: tourist, to: DEPLOYED_CONTRACT }),
        getTransactionReceipt: async () => ({
          status: 1,
          to: DEPLOYED_CONTRACT,
          logs: [buildReviewLog(idBig, tourist, provider, ratingVal, reviewHash)],
        }),
      },
      contract: {
        getBooking: async () => ({
          status: 5, // Released
          providerConfirmed: true,
          touristConfirmed: true,
          hasReviewed: true,
        }),
        reviews: async () => ({
          tourist,
          provider,
          rating: ratingVal,
          reviewHash,
          createdAt: BigInt(nowSec),
        }),
      },
    });

    const syncRes = await fetch(`${baseUrl}/api/reviews/${ref}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({ txHash }),
    });
    assert.equal(syncRes.status, 200);
    assert.equal((await syncRes.json()).review.syncStatus, 'verified');
  }

  // 5. Duplicate review rejected after verification
  const dupReviewRes = await fetch(`${baseUrl}/api/reviews`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      bookingRef: eligibleRef1,
      rating: 4,
      title: 'Duplicate',
      comment: 'Should not allow second review.',
    }),
  });
  assert.equal(dupReviewRes.status, 409);

  // 6. Public provider review retrieval aggregates verified reviews (1 and 5 -> avg 3)
  const pubRes = await fetch(`${baseUrl}/api/reviews/provider/${provider}`);
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.equal(pubJson.totalReviews, 2);
  assert.equal(pubJson.averageRating, 3);
});
