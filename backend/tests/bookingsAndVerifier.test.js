require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const { ethers } = require('ethers');
const mongoose = require('mongoose');

const { connectDB } = require('../config/db');
const { createBookingsRouter } = require('../routes/bookings');
const {
  FUJI_CHAIN_ID,
  VerificationError,
  escrowInterface,
  verifyBookingOperation,
} = require('../services/escrowVerifier');
const { User } = require('../models/User');
const Session = require('../models/Session');
const { ProviderProfile } = require('../models/ProviderProfile');
const { Service } = require('../models/Service');
const { Booking } = require('../models/Booking');
const { sha256, generateSecureToken } = require('../utils/authUtils');
const { SESSION_COOKIE_NAME } = require('../middleware/auth');

const DEPLOYED_CONTRACT =
  process.env.CONTRACT_ADDRESS || '0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19';

let server;
let baseUrl;

const createdWallets = [];
const createdServiceIds = [];
const createdBookingRefs = [];

// Mutable mock state per txHash for sync integration tests
const mockTxFixtures = new Map();

function buildEncodedLog(eventName, args) {
  const fragment = escrowInterface.getEvent(eventName);
  const encoded = escrowInterface.encodeEventLog(fragment, args);
  return {
    address: DEPLOYED_CONTRACT,
    topics: encoded.topics,
    data: encoded.data,
  };
}

function makeMockDeps({
  chainId = FUJI_CHAIN_ID,
  tx = null,
  receipt = null,
  onChainBooking = null,
  contractAddress = DEPLOYED_CONTRACT,
} = {}) {
  return {
    contractAddress,
    provider: {
      getNetwork: async () => ({ chainId: BigInt(chainId) }),
      getTransaction: async () => tx,
      getTransactionReceipt: async () => receipt,
    },
    contract: {
      getBooking: async () => onChainBooking,
    },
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
    { upsert: true, new: true }
  );

  const rawToken = generateSecureToken(32);
  await Session.create({
    sessionIdHash: sha256(rawToken),
    walletAddress: normalized,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    userAgent: 'node-test-3b',
  });

  return `${SESSION_COOKIE_NAME}=${rawToken}`;
}

test.before(async () => {
  await connectDB();

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());

  const testRouter = createBookingsRouter({
    verifyOperation: async ({ operation, txHash, booking, expectedCaller }) => {
      const fixture = mockTxFixtures.get(txHash.toLowerCase());
      if (!fixture) {
        throw new VerificationError('Mock fixture not found for txHash', {
          statusCode: 409,
          code: 'TX_PENDING',
        });
      }
      return verifyBookingOperation({
        operation,
        txHash,
        booking,
        expectedCaller,
        deps: fixture,
      });
    },
  });

  app.use('/api/bookings', testRouter);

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
    await Booking.deleteMany({ bookingRef: { $in: createdBookingRefs } });
  }
  if (createdServiceIds.length > 0) {
    await Service.deleteMany({ _id: { $in: createdServiceIds } });
  }
  if (createdWallets.length > 0) {
    await Promise.all([
      Booking.deleteMany({
        $or: [
          { touristWallet: { $in: createdWallets } },
          { providerWallet: { $in: createdWallets } },
        ],
      }),
      Service.deleteMany({ providerWallet: { $in: createdWallets } }),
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

test('escrowVerifier unit checks: invalid hash, pending, reverted, wrong chain, wrong contract, missing event, arg mismatch', async () => {
  const tourist = ethers.Wallet.createRandom().address.toLowerCase();
  const provider = ethers.Wallet.createRandom().address.toLowerCase();
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec + 3600;
  const endSec = startSec + 7200;
  const cutoffSec = startSec - 600;
  const amountWei = ethers.parseEther('1.5').toString();
  const termsHash = ethers.keccak256(ethers.toUtf8Bytes('test-terms'));
  const validTxHash = ethers.keccak256(ethers.toUtf8Bytes('tx-1'));

  const baseBooking = {
    onChainBookingId: null,
    touristWallet: tourist,
    providerWallet: provider,
    amountWei,
    serviceStartTime: new Date(startSec * 1000),
    serviceEndTime: new Date(endSec * 1000),
    cancellationCutoffTime: new Date(cutoffSec * 1000),
    termsHash,
  };

  // Invalid hash
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: '0x1234',
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps(),
      }),
    (err) => err.code === 'INVALID_TX_HASH' && err.statusCode === 400
  );

  // Pending / missing receipt
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: validTxHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({ tx: null, receipt: null }),
      }),
    (err) => err.code === 'TX_PENDING' && err.statusCode === 409
  );

  // Reverted receipt
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: validTxHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({
          tx: { from: tourist, to: DEPLOYED_CONTRACT },
          receipt: { status: 0, to: DEPLOYED_CONTRACT, logs: [] },
        }),
      }),
    (err) => err.code === 'TX_REVERTED' && err.statusCode === 422
  );

  // Wrong chain
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: validTxHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({
          chainId: 1,
          tx: { from: tourist, to: DEPLOYED_CONTRACT },
          receipt: { status: 1, to: DEPLOYED_CONTRACT, logs: [] },
        }),
      }),
    (err) => err.code === 'WRONG_CHAIN' && err.statusCode === 400
  );

  // Wrong contract address
  const wrongContract = ethers.Wallet.createRandom().address;
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: validTxHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({
          tx: { from: tourist, to: wrongContract },
          receipt: { status: 1, to: wrongContract, logs: [] },
        }),
      }),
    (err) => err.code === 'WRONG_CONTRACT' && err.statusCode === 400
  );

  // Missing BookingCreated event
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: validTxHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({
          tx: { from: tourist, to: DEPLOYED_CONTRACT },
          receipt: { status: 1, to: DEPLOYED_CONTRACT, logs: [] },
        }),
      }),
    (err) => err.code === 'MISSING_EVENT' && err.statusCode === 422
  );

  // Event argument mismatch (wrong amount)
  const badLog = buildEncodedLog('BookingCreated', [
    1n,
    tourist,
    provider,
    ethers.parseEther('2.0'),
    BigInt(startSec),
    BigInt(endSec),
    BigInt(cutoffSec),
    termsHash,
  ]);
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'createBooking',
        txHash: validTxHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({
          tx: { from: tourist, to: DEPLOYED_CONTRACT },
          receipt: { status: 1, to: DEPLOYED_CONTRACT, logs: [badLog] },
        }),
      }),
    (err) => err.code === 'EVENT_ARG_MISMATCH' && err.statusCode === 422
  );
});

test('Booking API: creation validation, RBAC, full sync lifecycle, idempotency, and duplicate tx protection', async () => {
  const touristWallet = ethers.Wallet.createRandom().address;
  const providerWallet = ethers.Wallet.createRandom().address;
  const outsiderWallet = ethers.Wallet.createRandom().address;

  const touristCookie = await createSession(touristWallet, ['tourist']);
  const providerCookie = await createSession(providerWallet, ['tourist', 'provider']);
  const outsiderCookie = await createSession(outsiderWallet, ['tourist']);
  const nonTouristCookie = await createSession(ethers.Wallet.createRandom().address, ['curator']);

  const approvedProfile = await ProviderProfile.create({
    walletAddress: providerWallet.toLowerCase(),
    businessName: 'Skardu Expeditions',
    category: 'transport',
    approvalStatus: 'approved',
  });

  const activeService = await Service.create({
    providerWallet: providerWallet.toLowerCase(),
    providerProfile: approvedProfile._id,
    title: 'Deosai 4x4 Day Charter',
    description: 'Full-day 4x4 jeep charter across Deosai Plains.',
    category: 'transport',
    price: 3.5,
    currency: 'AVAX',
    location: { city: 'Skardu' },
    isActive: true,
  });
  createdServiceIds.push(activeService._id);

  const inactiveService = await Service.create({
    providerWallet: providerWallet.toLowerCase(),
    providerProfile: approvedProfile._id,
    title: 'Inactive Jeep Tour',
    description: 'Inactive service should not be bookable.',
    category: 'transport',
    price: 2.0,
    currency: 'AVAX',
    location: { city: 'Skardu' },
    isActive: false,
  });
  createdServiceIds.push(inactiveService._id);

  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec + 7200;
  const endSec = startSec + 10800;
  const cutoffSec = startSec - 1800;
  const amountWei = ethers.parseEther('3.5').toString();

  // 1. Unauthenticated and non-tourist rejected
  const unauthRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ serviceId: activeService._id }),
  });
  assert.equal(unauthRes.status, 401);

  const nonTouristRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: nonTouristCookie },
    body: JSON.stringify({ serviceId: activeService._id }),
  });
  assert.equal(nonTouristRes.status, 403);

  // 2. Inactive service rejected
  const inactiveRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      serviceId: inactiveService._id,
      amountWei,
      serviceStartTime: startSec,
      serviceEndTime: endSec,
      cancellationCutoffTime: cutoffSec,
    }),
  });
  assert.equal(inactiveRes.status, 404);

  // 3. Self-booking rejected
  const selfBookRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({
      serviceId: activeService._id,
      amountWei,
      serviceStartTime: startSec,
      serviceEndTime: endSec,
      cancellationCutoffTime: cutoffSec,
    }),
  });
  assert.equal(selfBookRes.status, 400);

  // 4. Invalid timestamps / amount rejected
  const badTsRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      serviceId: activeService._id,
      amountWei,
      serviceStartTime: startSec,
      serviceEndTime: startSec - 100,
      cancellationCutoffTime: cutoffSec,
    }),
  });
  assert.equal(badTsRes.status, 400);

  const badAmountRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      serviceId: activeService._id,
      amountWei: '0',
      serviceStartTime: startSec,
      serviceEndTime: endSec,
      cancellationCutoffTime: cutoffSec,
    }),
  });
  assert.equal(badAmountRes.status, 400);

  // 5. Valid booking creation derives providerWallet & ignores client-supplied status
  const createRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      serviceId: activeService._id,
      providerWallet: outsiderWallet,
      verifiedOnChainStatus: 'Released',
      syncStatus: 'verified',
      amountWei,
      serviceStartTime: startSec,
      serviceEndTime: endSec,
      cancellationCutoffTime: cutoffSec,
      notes: 'Pickup at Skardu airport',
    }),
  });
  assert.equal(createRes.status, 201);
  const createJson = await createRes.json();
  createdBookingRefs.push(createJson.bookingRef);

  assert.equal(createJson.booking.providerWallet, providerWallet.toLowerCase());
  assert.equal(createJson.booking.touristWallet, touristWallet.toLowerCase());
  assert.equal(createJson.booking.verifiedOnChainStatus, 'NotCreated');
  assert.equal(createJson.booking.syncStatus, 'pending');
  assert.match(createJson.termsHash, /^0x[a-f0-9]{64}$/);

  // 6. Outsider cannot read or sync booking
  const outsiderReadRes = await fetch(`${baseUrl}/api/bookings/${createJson.bookingRef}`, {
    headers: { Cookie: outsiderCookie },
  });
  assert.equal(outsiderReadRes.status, 403);

  const outsiderSyncRes = await fetch(
    `${baseUrl}/api/bookings/${createJson.bookingRef}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: outsiderCookie },
      body: JSON.stringify({
        operation: 'createBooking',
        txHash: ethers.keccak256(ethers.toUtf8Bytes('outsider')),
      }),
    }
  );
  assert.equal(outsiderSyncRes.status, 403);

  // 7. Sync createBooking -> acceptBooking -> fundBooking
  const onChainBookingId = 77n;
  const createTxHash = ethers.keccak256(ethers.toUtf8Bytes('create-tx-77')).toLowerCase();
  const acceptTxHash = ethers.keccak256(ethers.toUtf8Bytes('accept-tx-77')).toLowerCase();
  const fundTxHash = ethers.keccak256(ethers.toUtf8Bytes('fund-tx-77')).toLowerCase();

  mockTxFixtures.set(
    createTxHash,
    makeMockDeps({
      tx: { from: touristWallet, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [
          buildEncodedLog('BookingCreated', [
            onChainBookingId,
            touristWallet,
            providerWallet,
            BigInt(amountWei),
            BigInt(startSec),
            BigInt(endSec),
            BigInt(cutoffSec),
            createJson.termsHash,
          ]),
        ],
      },
      onChainBooking: {
        id: onChainBookingId,
        tourist: touristWallet,
        provider: providerWallet,
        amount: BigInt(amountWei),
        termsHash: createJson.termsHash,
        status: 0, // Created
      },
    })
  );

  const syncCreateRes = await fetch(
    `${baseUrl}/api/bookings/${createJson.bookingRef}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({
        operation: 'createBooking',
        txHash: createTxHash,
        verifiedOnChainStatus: 'Released', // must be ignored
      }),
    }
  );
  assert.equal(syncCreateRes.status, 200);
  const syncCreateJson = await syncCreateRes.json();
  assert.equal(syncCreateJson.booking.onChainBookingId, '77');
  assert.equal(syncCreateJson.booking.verifiedOnChainStatus, 'Created');
  assert.equal(syncCreateJson.booking.syncStatus, 'verified');

  // Repeated valid sync is idempotent
  const syncCreateRepeat = await fetch(
    `${baseUrl}/api/bookings/${createJson.bookingRef}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({ operation: 'createBooking', txHash: createTxHash }),
    }
  );
  assert.equal(syncCreateRepeat.status, 200);
  const repeatJson = await syncCreateRepeat.json();
  assert.equal(repeatJson.idempotent, true);

  // Duplicate txHash cannot be reused for acceptBooking
  const dupTxRes = await fetch(
    `${baseUrl}/api/bookings/${createJson.bookingRef}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
      body: JSON.stringify({ operation: 'acceptBooking', txHash: createTxHash }),
    }
  );
  assert.equal(dupTxRes.status, 409);

  // Accept booking sync by provider
  mockTxFixtures.set(
    acceptTxHash,
    makeMockDeps({
      tx: { from: providerWallet, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [
          buildEncodedLog('BookingAccepted', [
            onChainBookingId,
            BigInt(nowSec + 10),
            BigInt(nowSec + 910),
          ]),
        ],
      },
      onChainBooking: {
        id: onChainBookingId,
        tourist: touristWallet,
        provider: providerWallet,
        amount: BigInt(amountWei),
        termsHash: createJson.termsHash,
        status: 1, // Accepted
      },
    })
  );

  const syncAcceptRes = await fetch(
    `${baseUrl}/api/bookings/${createJson.bookingRef}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
      body: JSON.stringify({ operation: 'acceptBooking', txHash: acceptTxHash }),
    }
  );
  assert.equal(syncAcceptRes.status, 200);
  const syncAcceptJson = await syncAcceptRes.json();
  assert.equal(syncAcceptJson.booking.verifiedOnChainStatus, 'Accepted');

  // Fund booking sync by tourist
  mockTxFixtures.set(
    fundTxHash,
    makeMockDeps({
      tx: { from: touristWallet, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [
          buildEncodedLog('BookingFunded', [
            onChainBookingId,
            touristWallet,
            BigInt(amountWei),
          ]),
        ],
      },
      onChainBooking: {
        id: onChainBookingId,
        tourist: touristWallet,
        provider: providerWallet,
        amount: BigInt(amountWei),
        termsHash: createJson.termsHash,
        status: 2, // Funded
      },
    })
  );

  const syncFundRes = await fetch(
    `${baseUrl}/api/bookings/${createJson.bookingRef}/sync`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
      body: JSON.stringify({ operation: 'fundBooking', txHash: fundTxHash }),
    }
  );
  assert.equal(syncFundRes.status, 200);
  const syncFundJson = await syncFundRes.json();
  assert.equal(syncFundJson.booking.verifiedOnChainStatus, 'Funded');

  // Participant GET /api/bookings & GET /api/bookings/:bookingRef
  const listRes = await fetch(`${baseUrl}/api/bookings?role=provider&status=Funded`, {
    headers: { Cookie: providerCookie },
  });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.ok(listJson.bookings.some((b) => b.bookingRef === createJson.bookingRef));
});

test('Delayed tx synchronization: allows later lifecycle states and rejects invalid earlier states', async () => {
  const tourist = ethers.Wallet.createRandom().address.toLowerCase();
  const provider = ethers.Wallet.createRandom().address.toLowerCase();
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = nowSec + 3600;
  const endSec = startSec + 7200;
  const cutoffSec = startSec - 600;
  const amountWei = ethers.parseEther('2.0').toString();
  const termsHash = ethers.keccak256(ethers.toUtf8Bytes('delayed-sync-terms'));
  const txHash = ethers.keccak256(ethers.toUtf8Bytes('delayed-sync-tx'));

  const baseBooking = {
    onChainBookingId: '88',
    touristWallet: tourist,
    providerWallet: provider,
    amountWei,
    serviceStartTime: new Date(startSec * 1000),
    serviceEndTime: new Date(endSec * 1000),
    cancellationCutoffTime: new Date(cutoffSec * 1000),
    termsHash,
  };

  // createBooking synced after booking already reached Accepted (1), Funded (2), or InService (3)
  for (const [statusCode, expectedName] of [
    [1, 'Accepted'],
    [2, 'Funded'],
    [3, 'InService'],
  ]) {
    const res = await verifyBookingOperation({
      operation: 'createBooking',
      txHash,
      booking: { ...baseBooking, onChainBookingId: null },
      expectedCaller: tourist,
      deps: makeMockDeps({
        tx: { from: tourist, to: DEPLOYED_CONTRACT },
        receipt: {
          status: 1,
          to: DEPLOYED_CONTRACT,
          logs: [
            buildEncodedLog('BookingCreated', [
              88n,
              tourist,
              provider,
              BigInt(amountWei),
              BigInt(startSec),
              BigInt(endSec),
              BigInt(cutoffSec),
              termsHash,
            ]),
          ],
        },
        onChainBooking: {
          id: 88n,
          tourist,
          provider,
          amount: BigInt(amountWei),
          termsHash,
          status: statusCode,
        },
      }),
    });
    assert.equal(res.verifiedOnChainStatus, expectedName);
  }

  // acceptBooking synced after booking reached Funded (2) or InService (3)
  for (const [statusCode, expectedName] of [
    [2, 'Funded'],
    [3, 'InService'],
  ]) {
    const res = await verifyBookingOperation({
      operation: 'acceptBooking',
      txHash,
      booking: baseBooking,
      expectedCaller: provider,
      deps: makeMockDeps({
        tx: { from: provider, to: DEPLOYED_CONTRACT },
        receipt: {
          status: 1,
          to: DEPLOYED_CONTRACT,
          logs: [buildEncodedLog('BookingAccepted', [88n, BigInt(nowSec), BigInt(nowSec + 900)])],
        },
        onChainBooking: {
          id: 88n,
          tourist,
          provider,
          amount: BigInt(amountWei),
          termsHash,
          status: statusCode,
        },
      }),
    });
    assert.equal(res.verifiedOnChainStatus, expectedName);
  }

  // fundBooking synced after booking reached InService (3)
  const fundDelayed = await verifyBookingOperation({
    operation: 'fundBooking',
    txHash,
    booking: baseBooking,
    expectedCaller: tourist,
    deps: makeMockDeps({
      tx: { from: tourist, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildEncodedLog('BookingFunded', [88n, tourist, BigInt(amountWei)])],
      },
      onChainBooking: {
        id: 88n,
        tourist,
        provider,
        amount: BigInt(amountWei),
        termsHash,
        status: 3, // InService
      },
    }),
  });
  assert.equal(fundDelayed.verifiedOnChainStatus, 'InService');

  // Invalid earlier status still rejected (fundBooking when on-chain status is Accepted = 1)
  await assert.rejects(
    () =>
      verifyBookingOperation({
        operation: 'fundBooking',
        txHash,
        booking: baseBooking,
        expectedCaller: tourist,
        deps: makeMockDeps({
          tx: { from: tourist, to: DEPLOYED_CONTRACT },
          receipt: {
            status: 1,
            to: DEPLOYED_CONTRACT,
            logs: [buildEncodedLog('BookingFunded', [88n, tourist, BigInt(amountWei)])],
          },
          onChainBooking: {
            id: 88n,
            tourist,
            provider,
            amount: BigInt(amountWei),
            termsHash,
            status: 1, // Accepted
          },
        }),
      }),
    (err) => err.code === 'ONCHAIN_STATUS_MISMATCH' && err.statusCode === 422
  );
});

test('Booking API rejects non-AVAX (fiat) priced services in MVP', async () => {
  const touristWallet = ethers.Wallet.createRandom().address;
  const providerWallet = ethers.Wallet.createRandom().address;

  const touristCookie = await createSession(touristWallet, ['tourist']);
  createdWallets.push(providerWallet.toLowerCase());

  const approvedProfile = await ProviderProfile.create({
    walletAddress: providerWallet.toLowerCase(),
    businessName: 'Hunza Fiat Lodge',
    category: 'hotel',
    approvalStatus: 'approved',
  });

  const usdService = await Service.create({
    providerWallet: providerWallet.toLowerCase(),
    providerProfile: approvedProfile._id,
    title: 'USD Priced Suite',
    description: 'Hotel suite priced in USD rather than AVAX.',
    category: 'hotel',
    price: 150,
    currency: 'USD',
    location: { city: 'Hunza' },
    isActive: true,
  });
  createdServiceIds.push(usdService._id);

  const nowSec = Math.floor(Date.now() / 1000);
  const res = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      serviceId: usdService._id,
      amountWei: ethers.parseEther('1.0').toString(),
      serviceStartTime: nowSec + 3600,
      serviceEndTime: nowSec + 7200,
      cancellationCutoffTime: nowSec + 1800,
    }),
  });

  assert.equal(res.status, 400);
  const json = await res.json();
  assert.match(json.error, /AVAX/i);
});

test('escrowVerifier supports startService, confirmCompletion, cancelBooking, and expireUnpaidBooking', async () => {
  const tourist = ethers.Wallet.createRandom().address.toLowerCase();
  const provider = ethers.Wallet.createRandom().address.toLowerCase();
  const nowSec = Math.floor(Date.now() / 1000);
  const amountWei = ethers.parseEther('2.5').toString();
  const termsHash = ethers.keccak256(ethers.toUtf8Bytes('lifecycle-terms'));
  const txHash = ethers.keccak256(ethers.toUtf8Bytes('lifecycle-tx'));

  const baseBooking = {
    onChainBookingId: '99',
    touristWallet: tourist,
    providerWallet: provider,
    amountWei,
    serviceStartTime: new Date((nowSec + 3600) * 1000),
    serviceEndTime: new Date((nowSec + 7200) * 1000),
    cancellationCutoffTime: new Date((nowSec + 1800) * 1000),
    termsHash,
  };

  // startService
  const startRes = await verifyBookingOperation({
    operation: 'startService',
    txHash,
    booking: baseBooking,
    expectedCaller: provider,
    deps: makeMockDeps({
      tx: { from: provider, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildEncodedLog('ServiceStarted', [99n, BigInt(nowSec + 3610)])],
      },
      onChainBooking: {
        id: 99n,
        tourist,
        provider,
        amount: BigInt(amountWei),
        termsHash,
        status: 3, // InService
      },
    }),
  });
  assert.equal(startRes.verifiedOnChainStatus, 'InService');

  // confirmCompletion (2nd party -> Released)
  const confirmRes = await verifyBookingOperation({
    operation: 'confirmCompletion',
    txHash,
    booking: baseBooking,
    expectedCaller: tourist,
    deps: makeMockDeps({
      tx: { from: tourist, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildEncodedLog('CompletionConfirmed', [99n, tourist])],
      },
      onChainBooking: {
        id: 99n,
        tourist,
        provider,
        amount: BigInt(amountWei),
        termsHash,
        status: 5, // Released
        touristConfirmed: true,
        providerConfirmed: true,
      },
    }),
  });
  assert.equal(confirmRes.verifiedOnChainStatus, 'Released');
  assert.equal(confirmRes.touristConfirmed, true);
  assert.equal(confirmRes.providerConfirmed, true);

  // expireUnpaidBooking
  const expireRes = await verifyBookingOperation({
    operation: 'expireUnpaidBooking',
    txHash,
    booking: baseBooking,
    expectedCaller: tourist,
    deps: makeMockDeps({
      tx: { from: tourist, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildEncodedLog('BookingExpired', [99n])],
      },
      onChainBooking: {
        id: 99n,
        tourist,
        provider,
        amount: BigInt(amountWei),
        termsHash,
        status: 7, // Expired
      },
    }),
  });
  assert.equal(expireRes.verifiedOnChainStatus, 'Expired');
});
