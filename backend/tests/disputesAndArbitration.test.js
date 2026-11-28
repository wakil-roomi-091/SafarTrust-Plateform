require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const { ethers } = require('ethers');
const mongoose = require('mongoose');

const { connectDB } = require('../config/db');
const { createDisputesRouter } = require('../routes/disputes');
const { FUJI_CHAIN_ID, VerificationError, escrowInterface } = require('../services/escrowVerifier');
const { verifyDisputeOperation } = require('../services/disputeVerifier');
const { User } = require('../models/User');
const Session = require('../models/Session');
const { ProviderProfile } = require('../models/ProviderProfile');
const { Service } = require('../models/Service');
const { Booking } = require('../models/Booking');
const { Dispute } = require('../models/Dispute');
const { sha256, generateSecureToken } = require('../utils/authUtils');
const { SESSION_COOKIE_NAME } = require('../middleware/auth');

const DEPLOYED_CONTRACT =
  process.env.CONTRACT_ADDRESS || '0xF073bE1Deb8aE399E641c223DC21f5Ebf1BB3b19';

let server;
let baseUrl;

const createdWallets = [];
const createdServiceIds = [];
const createdBookingRefs = [];
const mockDisputeFixtures = new Map();

function buildLog(eventName, args) {
  const fragment = escrowInterface.getEvent(eventName);
  const encoded = escrowInterface.encodeEventLog(fragment, args);
  return {
    address: DEPLOYED_CONTRACT,
    topics: encoded.topics,
    data: encoded.data,
  };
}

function makeDeps({
  tx,
  receipt,
  onChainBooking,
  onChainDispute,
  onChainProposal = null,
}) {
  return {
    contractAddress: DEPLOYED_CONTRACT,
    provider: {
      getNetwork: async () => ({ chainId: BigInt(FUJI_CHAIN_ID) }),
      getTransaction: async () => tx,
      getTransactionReceipt: async () => receipt,
    },
    contract: {
      getBooking: async () => onChainBooking,
      getDispute: async () => onChainDispute,
      deadlockProposals: async () => onChainProposal,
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
    { upsert: true, returnDocument: 'after' }
  );

  const rawToken = generateSecureToken(32);
  await Session.create({
    sessionIdHash: sha256(rawToken),
    walletAddress: normalized,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    userAgent: 'node-test-3f',
  });

  return `${SESSION_COOKIE_NAME}=${rawToken}`;
}

test.before(async () => {
  await connectDB();

  const app = express();
  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());
  app.use(
    '/api/disputes',
    createDisputesRouter({
      verifyOperation: async ({ operation, txHash, dispute, booking, expectedCaller }) => {
        const deps = mockDisputeFixtures.get(`${operation}:${txHash.toLowerCase()}`);
        if (!deps) {
          throw new VerificationError('Mock dispute fixture missing', {
            statusCode: 409,
            code: 'TX_PENDING',
          });
        }
        return verifyDisputeOperation({
          operation,
          txHash,
          dispute,
          booking,
          expectedCaller,
          deps,
        });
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
    await Dispute.deleteMany({ bookingRef: { $in: createdBookingRefs } });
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

test('Dispute, arbitration, evidence access, replacement round, and deadlock settlement lifecycle', async () => {
  const tourist = ethers.Wallet.createRandom().address.toLowerCase();
  const provider = ethers.Wallet.createRandom().address.toLowerCase();
  const outsider = ethers.Wallet.createRandom().address.toLowerCase();
  const arb1 = ethers.Wallet.createRandom().address.toLowerCase();
  const arb2 = ethers.Wallet.createRandom().address.toLowerCase();
  const arb3 = ethers.Wallet.createRandom().address.toLowerCase();
  const unassignedArb = ethers.Wallet.createRandom().address.toLowerCase();

  const touristCookie = await createSession(tourist, ['tourist']);
  const providerCookie = await createSession(provider, ['tourist', 'provider']);
  const outsiderCookie = await createSession(outsider, ['tourist']);
  const arb1Cookie = await createSession(arb1, ['tourist', 'arbitrator']);
  const arb2Cookie = await createSession(arb2, ['tourist', 'arbitrator']);
  const unassignedArbCookie = await createSession(unassignedArb, ['tourist', 'arbitrator']);

  const profile = await ProviderProfile.create({
    walletAddress: provider,
    businessName: 'Passu Peaks Tours',
    category: 'tour_guide',
    approvalStatus: 'approved',
  });
  const service = await Service.create({
    providerWallet: provider,
    providerProfile: profile._id,
    title: 'Passu Glacier Trek',
    description: 'Guided glacier ridge trek.',
    category: 'tour_guide',
    price: 4.0,
    currency: 'AVAX',
    location: { city: 'Hunza' },
    isActive: true,
  });
  createdServiceIds.push(service._id);

  const bookingRef = `ST-3F-${Date.now()}`;
  createdBookingRefs.push(bookingRef);
  const onChainBookingId = '501';
  const amountWei = ethers.parseEther('4.0').toString();
  const termsHash = ethers.keccak256(ethers.toUtf8Bytes('3f-terms'));
  const nowSec = Math.floor(Date.now() / 1000);

  await Booking.create({
    bookingRef,
    onChainBookingId,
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
    termsSnapshot: { bookingRef },
    verifiedOnChainStatus: 'Funded',
    syncStatus: 'verified',
  });

  // 1. Outsider cannot open dispute
  const outsiderOpen = await fetch(`${baseUrl}/api/disputes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: outsiderCookie },
    body: JSON.stringify({ bookingRef, reason: 'Unauthorized attempt' }),
  });
  assert.equal(outsiderOpen.status, 403);

  // 2. Tourist prepares dispute & reasonHash
  const prepRes = await fetch(`${baseUrl}/api/disputes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({
      bookingRef,
      reason: 'Guide did not arrive',
      explanation: 'Waited 2 hours at Baltit Fort.',
      evidenceSummary: 'Timestamped photo at meeting point',
      evidenceUrl: 'https://example.com/photo.jpg',
    }),
  });
  assert.equal(prepRes.status, 201);
  const { reasonHash } = await prepRes.json();
  assert.match(reasonHash, /^0x[a-f0-9]{64}$/);

  // 3. Sync openDispute
  const openTx = ethers.keccak256(ethers.toUtf8Bytes('open-501')).toLowerCase();
  const deadline1 = BigInt(nowSec + 7 * 86400);
  mockDisputeFixtures.set(
    `openDispute:${openTx}`,
    makeDeps({
      tx: { from: tourist, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [
          buildLog('DisputeOpened', [501n, tourist, reasonHash]),
          buildLog('ArbitratorsAssigned', [501n, 1, [arb1, arb2, arb3], deadline1]),
        ],
      },
      onChainBooking: { status: 9 }, // Arbitration
      onChainDispute: {
        round: 1,
        votingDeadline: deadline1,
        arbitrators: [arb1, arb2, arb3],
        releaseVotes: 0,
        refundVotes: 0,
      },
    })
  );

  const syncOpenRes = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({ operation: 'openDispute', txHash: openTx }),
  });
  assert.equal(syncOpenRes.status, 200);
  const openJson = await syncOpenRes.json();
  assert.equal(openJson.dispute.status, 'Arbitration');
  assert.equal(openJson.dispute.round, 1);

  // 4. Evidence & case access restrictions
  const outsiderView = await fetch(`${baseUrl}/api/disputes/${bookingRef}`, {
    headers: { Cookie: outsiderCookie },
  });
  assert.equal(outsiderView.status, 403);

  const unassignedView = await fetch(`${baseUrl}/api/disputes/${bookingRef}`, {
    headers: { Cookie: unassignedArbCookie },
  });
  assert.equal(unassignedView.status, 403);

  const arbListRes = await fetch(`${baseUrl}/api/disputes?role=arbitrator`, {
    headers: { Cookie: arb1Cookie },
  });
  assert.equal(arbListRes.status, 200);
  const arbListJson = await arbListRes.json();
  assert.ok(arbListJson.disputes.some((d) => d.bookingRef === bookingRef));

  const unassignedListRes = await fetch(`${baseUrl}/api/disputes?role=arbitrator`, {
    headers: { Cookie: unassignedArbCookie },
  });
  const unassignedListJson = await unassignedListRes.json();
  assert.equal(unassignedListJson.disputes.length, 0);

  // 5. Unassigned arbitrator & booking participant cannot sync castVote
  const voteTx1 = ethers.keccak256(ethers.toUtf8Bytes('vote-501-1')).toLowerCase();
  const unassignedVote = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: unassignedArbCookie },
    body: JSON.stringify({ operation: 'castVote', txHash: voteTx1 }),
  });
  assert.equal(unassignedVote.status, 403);

  const selfVote = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({ operation: 'castVote', txHash: voteTx1 }),
  });
  assert.equal(selfVote.status, 403);

  // 6. Assigned arbitrator casts RefundToTourist (2)
  mockDisputeFixtures.set(
    `castVote:${voteTx1}`,
    makeDeps({
      tx: { from: arb1, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildLog('VoteCast', [501n, 1, arb1, 2])],
      },
      onChainBooking: { status: 9 }, // Arbitration
      onChainDispute: {
        round: 1,
        votingDeadline: deadline1,
        arbitrators: [arb1, arb2, arb3],
        releaseVotes: 0,
        refundVotes: 1,
      },
    })
  );
  const voteRes1 = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: arb1Cookie },
    body: JSON.stringify({
      operation: 'castVote',
      txHash: voteTx1,
      rationale: 'Tourist evidence confirmed guide absence.',
    }),
  });
  assert.equal(voteRes1.status, 200);
  const voteJson1 = await voteRes1.json();
  assert.equal(voteJson1.dispute.refundVotes, 1);

  // Duplicate vote sync is idempotent for arb1; reusing txHash by arb2 is rejected (409)
  const dupVoteArb2 = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: arb2Cookie },
    body: JSON.stringify({ operation: 'castVote', txHash: voteTx1 }),
  });
  assert.equal(dupVoteArb2.status, 409);

  // 7. Replacement round -> Deadlocked after Round 3
  const replaceTx = ethers.keccak256(ethers.toUtf8Bytes('replace-501')).toLowerCase();
  mockDisputeFixtures.set(
    `replaceInactiveArbitrators:${replaceTx}`,
    makeDeps({
      tx: { from: tourist, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildLog('DisputeDeadlocked', [501n, 3])],
      },
      onChainBooking: { status: 11 }, // Deadlocked
      onChainDispute: {
        round: 3,
        votingDeadline: deadline1,
        arbitrators: [arb1, arb2, arb3],
        releaseVotes: 0,
        refundVotes: 1,
      },
    })
  );
  const replaceRes = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({ operation: 'replaceInactiveArbitrators', txHash: replaceTx }),
  });
  assert.equal(replaceRes.status, 200);
  assert.equal((await replaceRes.json()).dispute.status, 'Deadlocked');

  // 8. Deadlock proposal + mutual acceptance
  const tSplit = ethers.parseEther('2.5');
  const pSplit = ethers.parseEther('1.5');
  const proposeTx = ethers.keccak256(ethers.toUtf8Bytes('propose-501')).toLowerCase();
  mockDisputeFixtures.set(
    `proposeDeadlockSettlement:${proposeTx}`,
    makeDeps({
      tx: { from: tourist, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildLog('DeadlockSettlementProposed', [501n, tourist, tSplit, pSplit])],
      },
      onChainBooking: { status: 11 },
      onChainDispute: {
        round: 3,
        votingDeadline: deadline1,
        arbitrators: [arb1, arb2, arb3],
        releaseVotes: 0,
        refundVotes: 1,
      },
      onChainProposal: {
        proposer: tourist,
        touristAmount: tSplit,
        providerAmount: pSplit,
        active: true,
      },
    })
  );
  const propRes = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: touristCookie },
    body: JSON.stringify({ operation: 'proposeDeadlockSettlement', txHash: proposeTx }),
  });
  assert.equal(propRes.status, 200);
  assert.equal((await propRes.json()).dispute.deadlockProposal.active, true);

  const acceptTx = ethers.keccak256(ethers.toUtf8Bytes('accept-501')).toLowerCase();
  mockDisputeFixtures.set(
    `acceptDeadlockSettlement:${acceptTx}`,
    makeDeps({
      tx: { from: provider, to: DEPLOYED_CONTRACT },
      receipt: {
        status: 1,
        to: DEPLOYED_CONTRACT,
        logs: [buildLog('DeadlockSettlementAccepted', [501n, tSplit, pSplit])],
      },
      onChainBooking: { status: 12 }, // DeadlockSettled
      onChainDispute: {
        round: 3,
        votingDeadline: deadline1,
        arbitrators: [arb1, arb2, arb3],
        releaseVotes: 0,
        refundVotes: 1,
      },
      onChainProposal: {
        proposer: tourist,
        touristAmount: tSplit,
        providerAmount: pSplit,
        active: false,
      },
    })
  );
  const acceptRes = await fetch(`${baseUrl}/api/disputes/${bookingRef}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: providerCookie },
    body: JSON.stringify({ operation: 'acceptDeadlockSettlement', txHash: acceptTx }),
  });
  assert.equal(acceptRes.status, 200);
  assert.equal((await acceptRes.json()).dispute.status, 'DeadlockSettled');
});
