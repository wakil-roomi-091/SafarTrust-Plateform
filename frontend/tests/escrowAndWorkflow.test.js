import test from 'node:test';
import assert from 'node:assert/strict';
import { ethers } from 'ethers';
import {
  ESCROW_ABI,
  escrowInterface,
  getSignerEscrowContract,
  parseAvaxToWei,
  decodeContractError,
  createBooking,
  pendingWithdrawals,
  addArbitrator,
  removeArbitrator,
  getArbitratorPool,
  getContractOwner,
  checkIsArbitrator,
  MIN_ARBITRATOR_POOL_SIZE,
} from '../src/services/escrowContract.js';
import {
  acceptAndSyncBooking,
  canExpireUnpaid,
  canStartService,
  canTouristCancel,
  confirmCompletionAndSyncBooking,
  createAndSyncBooking,
  retryBookingSync,
  startServiceAndSyncBooking,
} from '../src/services/bookingWorkflow.js';
import { FUJI_CHAIN_ID } from '../src/contracts/config.js';
import { isServiceBookableInMvp } from '../src/services/servicesApi.js';
import { castVote, proposeDeadlockSettlement, submitReview } from '../src/services/escrowContract.js';
import {
  canOpenDispute,
  canReplaceArbitrators,
  isValidDeadlockSplit,
  openAndSyncDispute,
  retryDisputeSync,
} from '../src/services/disputeWorkflow.js';
import {
  isBookingEligibleForReview,
  retryReviewSync,
  submitAndSyncReview,
} from '../src/services/reviewWorkflow.js';

test('ABI verification: required contract functions exist in SafarTrustEscrow ABI', () => {
  const fnNames = new Set(
    ESCROW_ABI.filter((item) => item.type === 'function').map((item) => item.name)
  );
  for (const required of [
    'getBooking',
    'createBooking',
    'acceptBooking',
    'fundBooking',
    'getArbitratorPool',
    'pendingWithdrawals',
    'withdraw',
  ]) {
    assert.ok(fnNames.has(required), `Missing ABI function: ${required}`);
  }
});

test('Disconnected wallet and wrong-chain rejection', async () => {
  await assert.rejects(
    () => getSignerEscrowContract({ signer: null, chainId: FUJI_CHAIN_ID }),
    (err) => err.code === 'WALLET_NOT_CONNECTED'
  );

  const dummySigner = { provider: { getNetwork: async () => ({ chainId: 1n }) } };
  await assert.rejects(
    () => getSignerEscrowContract({ signer: dummySigner, chainId: 1 }),
    (err) => err.code === 'WRONG_NETWORK'
  );
});

test('Invalid amount rejection using parseAvaxToWei', () => {
  assert.equal(parseAvaxToWei('1.5'), ethers.parseEther('1.5').toString());
  for (const bad of ['', '0', '-2', 'abc']) {
    assert.throws(
      () => parseAvaxToWei(bad),
      (err) => err.code === 'INVALID_AMOUNT'
    );
  }
});

test('User-rejected transaction and Solidity custom error revert decoding', async () => {
  const userRejected = decodeContractError({ code: 'ACTION_REJECTED' });
  assert.equal(userRejected.code, 'USER_REJECTED');

  const selector = escrowInterface.getError('PaymentWindowExpired').selector;
  const revertedCustom = decodeContractError({ data: selector });
  assert.equal(revertedCustom.code, 'CONTRACT_REVERTED');
  assert.equal(revertedCustom.customErrorName, 'PaymentWindowExpired');

  const mockRevertingSigner = {
    provider: {
      getNetwork: async () => ({ chainId: BigInt(FUJI_CHAIN_ID) }),
      estimateGas: async () => 100000n,
      getTransactionReceipt: async () => ({ status: 0, logs: [] }),
    },
    getAddress: async () => ethers.Wallet.createRandom().address,
    sendTransaction: async () => ({
      hash: ethers.keccak256(ethers.toUtf8Bytes('revert-tx')),
      wait: async () => ({ status: 0, logs: [] }),
    }),
  };

  await assert.rejects(
    () =>
      createBooking({
        signer: mockRevertingSigner,
        chainId: FUJI_CHAIN_ID,
        provider: ethers.Wallet.createRandom().address,
        amountWei: ethers.parseEther('1.0').toString(),
        serviceStartTime: 2000000000,
        serviceEndTime: 2000003600,
        cancellationCutoffTime: 1999999000,
        termsHash: ethers.keccak256(ethers.toUtf8Bytes('terms')),
      }),
    (err) => err.code === 'CONTRACT_REVERTED'
  );
});

test('Backend sync retry does not resubmit the blockchain transaction', async () => {
  let onChainCallCount = 0;
  let syncCallCount = 0;
  const txHash = ethers.keccak256(ethers.toUtf8Bytes('confirmed-tx'));
  const providerWallet = ethers.Wallet.createRandom().address.toLowerCase();

  const mockDeps = {
    createBookingDraft: async () => ({
      bookingRef: 'ST-20261128-ABC123',
      termsHash: ethers.keccak256(ethers.toUtf8Bytes('terms')),
      amountWei: ethers.parseEther('2.5').toString(),
      booking: {
        providerWallet,
        serviceStartTime: new Date(Date.now() + 3600 * 1000).toISOString(),
        serviceEndTime: new Date(Date.now() + 7200 * 1000).toISOString(),
        cancellationCutoffTime: new Date(Date.now() + 1800 * 1000).toISOString(),
      },
    }),
    createBooking: async () => {
      onChainCallCount += 1;
      return {
        txHash,
        receipt: { status: 1 },
        onChainBookingId: '42',
      };
    },
    syncBookingTransaction: async (_ref, payload) => {
      syncCallCount += 1;
      if (syncCallCount === 1) {
        throw new Error('Temporary backend network error');
      }
      return {
        booking: {
          bookingRef: 'ST-20261128-ABC123',
          onChainBookingId: '42',
          createTxHash: payload.txHash,
          verifiedOnChainStatus: 'Created',
        },
        idempotent: false,
      };
    },
  };

  const firstAttempt = await createAndSyncBooking({
    signer: {},
    chainId: FUJI_CHAIN_ID,
    bookingPayload: { serviceId: 'svc-1' },
    deps: mockDeps,
  });

  assert.equal(firstAttempt.status, 'sync_failed');
  assert.equal(firstAttempt.txHash, txHash);
  assert.equal(onChainCallCount, 1);
  assert.equal(syncCallCount, 1);

  const retryAttempt = await retryBookingSync({
    bookingRef: firstAttempt.bookingRef,
    operation: firstAttempt.operation,
    txHash: firstAttempt.txHash,
    deps: mockDeps,
  });

  assert.equal(retryAttempt.status, 'confirmed');
  assert.equal(retryAttempt.onChainBookingId, '42');
  assert.equal(onChainCallCount, 1); // Blockchain tx was NEVER resubmitted
  assert.equal(syncCallCount, 2);
});

test('Phase 3D lifecycle helpers: provider accept/start, tourist confirm, cancel & expiry eligibility', async () => {
  const nowSec = 1_800_000_000;
  const startIso = new Date((nowSec - 60) * 1000).toISOString();
  const endIso = new Date((nowSec + 3600) * 1000).toISOString();
  const cutoffIso = new Date((nowSec + 600) * 1000).toISOString();
  const pastCutoffIso = new Date((nowSec - 10) * 1000).toISOString();

  // Cancellation eligibility
  assert.equal(
    canTouristCancel({ onChainBookingId: '1', verifiedOnChainStatus: 'Created' }, nowSec),
    true
  );
  assert.equal(
    canTouristCancel({ onChainBookingId: '1', verifiedOnChainStatus: 'Accepted' }, nowSec),
    true
  );
  assert.equal(
    canTouristCancel(
      { onChainBookingId: '1', verifiedOnChainStatus: 'Funded', cancellationCutoffTime: cutoffIso },
      nowSec
    ),
    true
  );
  assert.equal(
    canTouristCancel(
      { onChainBookingId: '1', verifiedOnChainStatus: 'Funded', cancellationCutoffTime: pastCutoffIso },
      nowSec
    ),
    false
  );
  assert.equal(
    canTouristCancel({ onChainBookingId: '1', verifiedOnChainStatus: 'InService' }, nowSec),
    false
  );

  // Unpaid expiry eligibility
  assert.equal(
    canExpireUnpaid(
      {
        onChainBookingId: '1',
        verifiedOnChainStatus: 'Accepted',
        paymentDeadline: new Date((nowSec + 120) * 1000).toISOString(),
      },
      nowSec
    ),
    false
  );
  assert.equal(
    canExpireUnpaid(
      {
        onChainBookingId: '1',
        verifiedOnChainStatus: 'Accepted',
        paymentDeadline: new Date((nowSec - 1) * 1000).toISOString(),
      },
      nowSec
    ),
    true
  );

  // Start service eligibility
  assert.equal(
    canStartService(
      {
        onChainBookingId: '1',
        verifiedOnChainStatus: 'Funded',
        serviceStartTime: startIso,
        serviceEndTime: endIso,
      },
      nowSec
    ),
    true
  );

  // Provider accept -> startService (with sync retry) -> tourist confirmCompletion
  const acceptTx = ethers.keccak256(ethers.toUtf8Bytes('accept-1'));
  const startTx = ethers.keccak256(ethers.toUtf8Bytes('start-1'));
  const confirmTx = ethers.keccak256(ethers.toUtf8Bytes('confirm-1'));

  const acceptRes = await acceptAndSyncBooking({
    signer: {},
    chainId: FUJI_CHAIN_ID,
    bookingRef: 'ST-TEST-1',
    onChainBookingId: '1',
    deps: {
      acceptBooking: async () => ({ txHash: acceptTx }),
      syncBookingTransaction: async (_ref, payload) => ({
        booking: { onChainBookingId: '1', acceptTxHash: payload.txHash, verifiedOnChainStatus: 'Accepted' },
      }),
    },
  });
  assert.equal(acceptRes.status, 'confirmed');
  assert.equal(acceptRes.booking.verifiedOnChainStatus, 'Accepted');

  let startTxCalls = 0;
  const startSyncFail = await startServiceAndSyncBooking({
    signer: {},
    chainId: FUJI_CHAIN_ID,
    bookingRef: 'ST-TEST-1',
    onChainBookingId: '1',
    deps: {
      startService: async () => {
        startTxCalls += 1;
        return { txHash: startTx };
      },
      syncBookingTransaction: async () => {
        throw new Error('Backend timeout');
      },
    },
  });
  assert.equal(startSyncFail.status, 'sync_failed');
  assert.equal(startTxCalls, 1);

  const startRetry = await retryBookingSync({
    bookingRef: startSyncFail.bookingRef,
    operation: startSyncFail.operation,
    txHash: startSyncFail.txHash,
    deps: {
      syncBookingTransaction: async (_ref, payload) => ({
        booking: { onChainBookingId: '1', startTxHash: payload.txHash, verifiedOnChainStatus: 'InService' },
      }),
    },
  });
  assert.equal(startRetry.status, 'confirmed');
  assert.equal(startTxCalls, 1);

  const confirmRes = await confirmCompletionAndSyncBooking({
    signer: {},
    chainId: FUJI_CHAIN_ID,
    bookingRef: 'ST-TEST-1',
    onChainBookingId: '1',
    deps: {
      confirmCompletion: async () => ({ txHash: confirmTx }),
      syncBookingTransaction: async (_ref, payload) => ({
        booking: { onChainBookingId: '1', touristConfirmTxHash: payload.txHash, verifiedOnChainStatus: 'Released' },
      }),
    },
  });
  assert.equal(confirmRes.status, 'confirmed');
  assert.equal(confirmRes.booking.verifiedOnChainStatus, 'Released');
});

test('Withdrawal helper reads zero and positive pending balances accurately', async () => {
  const wallet = ethers.Wallet.createRandom().address;
  const zeroRes = await pendingWithdrawals(wallet, {
    contract: { pendingWithdrawals: async () => 0n },
  });
  assert.equal(zeroRes.amountWei, '0');
  assert.equal(zeroRes.amountAvax, '0.0');

  const posWei = ethers.parseEther('1.25');
  const posRes = await pendingWithdrawals(wallet, {
    contract: { pendingWithdrawals: async () => posWei },
  });
  assert.equal(posRes.amountWei, posWei.toString());
  assert.equal(posRes.amountAvax, '1.25');
});

test('AVAX booking eligibility helper excludes non-AVAX, inactive, and unapproved services', () => {
  assert.equal(
    isServiceBookableInMvp({
      isActive: true,
      currency: 'AVAX',
      providerProfile: { approvalStatus: 'approved' },
    }),
    true
  );
  assert.equal(
    isServiceBookableInMvp({
      isActive: true,
      currency: 'PKR',
      providerProfile: { approvalStatus: 'approved' },
    }),
    false
  );
  assert.equal(
    isServiceBookableInMvp({
      isActive: false,
      currency: 'AVAX',
      providerProfile: { approvalStatus: 'approved' },
    }),
    false
  );
  assert.equal(
    isServiceBookableInMvp({
      isActive: true,
      currency: 'AVAX',
      providerProfile: { approvalStatus: 'pending' },
    }),
    false
  );
});

test('Phase 3F arbitration & deadlock validation, custom error decoding, and sync retry', async () => {
  // Invalid vote choice rejected (no split vote allowed)
  await assert.rejects(
    () =>
      castVote({
        signer: {},
        chainId: FUJI_CHAIN_ID,
        bookingId: '1',
        voteChoice: 'split',
      }),
    (err) => err.code === 'INVALID_VOTE'
  );

  // Custom errors decoded for InsufficientArbitrators, VotingWindowClosed, AlreadyVoted, CannotAcceptOwnProposal
  for (const errName of [
    'InsufficientArbitrators',
    'VotingWindowClosed',
    'AlreadyVoted',
    'CannotAcceptOwnProposal',
  ]) {
    const sel = escrowInterface.getError(errName).selector;
    const decoded = decodeContractError({ data: sel });
    assert.equal(decoded.code, 'CONTRACT_REVERTED');
    assert.equal(decoded.customErrorName, errName);
  }

  // Deadlock split validation
  const total = ethers.parseEther('4.0').toString();
  assert.equal(
    isValidDeadlockSplit(
      ethers.parseEther('2.5').toString(),
      ethers.parseEther('1.5').toString(),
      total
    ),
    true
  );
  assert.equal(
    isValidDeadlockSplit(
      ethers.parseEther('2.0').toString(),
      ethers.parseEther('1.5').toString(),
      total
    ),
    false
  );

  await assert.rejects(
    () =>
      proposeDeadlockSettlement({
        signer: {},
        chainId: FUJI_CHAIN_ID,
        bookingId: '1',
        touristAmountWei: ethers.parseEther('1.0').toString(),
        providerAmountWei: ethers.parseEther('1.0').toString(),
        expectedTotalWei: total,
      }),
    (err) => err.code === 'INVALID_DEADLOCK_SPLIT'
  );

  // Replacement & dispute eligibility
  assert.equal(canOpenDispute({ onChainBookingId: '1', verifiedOnChainStatus: 'Funded' }), true);
  assert.equal(canOpenDispute({ onChainBookingId: '1', verifiedOnChainStatus: 'Created' }), false);

  const nowSec = 1_800_000_000;
  assert.equal(
    canReplaceArbitrators(
      { status: 'Arbitration', votingDeadline: new Date((nowSec + 60) * 1000).toISOString() },
      nowSec
    ),
    false
  );
  assert.equal(
    canReplaceArbitrators(
      { status: 'Arbitration', votingDeadline: new Date((nowSec - 1) * 1000).toISOString() },
      nowSec
    ),
    true
  );

  // Dispute sync retry without resubmitting on-chain openDispute
  let openTxCount = 0;
  const txHash = ethers.keccak256(ethers.toUtf8Bytes('dispute-tx'));
  const first = await openAndSyncDispute({
    signer: {},
    chainId: FUJI_CHAIN_ID,
    bookingRef: 'ST-DISP-1',
    onChainBookingId: '10',
    reason: 'No show',
    deps: {
      prepareDispute: async () => ({
        reasonHash: ethers.keccak256(ethers.toUtf8Bytes('reason')),
      }),
      openDispute: async () => {
        openTxCount += 1;
        return { txHash };
      },
      syncDisputeTransaction: async () => {
        throw new Error('Temporary sync error');
      },
    },
  });
  assert.equal(first.status, 'sync_failed');
  assert.equal(openTxCount, 1);

  const retried = await retryDisputeSync({
    bookingRef: first.bookingRef,
    operation: first.operation,
    txHash: first.txHash,
    deps: {
      syncDisputeTransaction: async () => ({
        dispute: { bookingRef: 'ST-DISP-1', status: 'Arbitration' },
      }),
    },
  });
  assert.equal(retried.status, 'confirmed');
  assert.equal(openTxCount, 1);
});

test('Phase 3G verified reviews: eligibility, rating validation, error decoding, and sync retry', async () => {
  assert.equal(
    isBookingEligibleForReview({
      onChainBookingId: '1',
      verifiedOnChainStatus: 'Released',
      touristConfirmed: true,
      providerConfirmed: true,
      hasReviewed: false,
    }),
    true
  );
  // Dispute-resolved Released (missing dual confirmations) is ineligible
  assert.equal(
    isBookingEligibleForReview({
      onChainBookingId: '1',
      verifiedOnChainStatus: 'Released',
      touristConfirmed: false,
      providerConfirmed: false,
      hasReviewed: false,
    }),
    false
  );
  // Already reviewed is ineligible
  assert.equal(
    isBookingEligibleForReview({
      onChainBookingId: '1',
      verifiedOnChainStatus: 'Released',
      touristConfirmed: true,
      providerConfirmed: true,
      hasReviewed: true,
    }),
    false
  );

  for (const badRating of [0, 6, 4.5]) {
    await assert.rejects(
      () =>
        submitReview({
          signer: {},
          chainId: FUJI_CHAIN_ID,
          bookingId: '1',
          rating: badRating,
          reviewHash: ethers.keccak256(ethers.toUtf8Bytes('rev')),
        }),
      (err) => err.code === 'INVALID_RATING'
    );
  }

  for (const errName of ['NotEligibleForReview', 'AlreadyReviewed', 'InvalidRating']) {
    const sel = escrowInterface.getError(errName).selector;
    const decoded = decodeContractError({ data: sel });
    assert.equal(decoded.code, 'CONTRACT_REVERTED');
    assert.equal(decoded.customErrorName, errName);
  }

  let reviewTxCount = 0;
  const txHash = ethers.keccak256(ethers.toUtf8Bytes('review-tx'));
  const first = await submitAndSyncReview({
    signer: {},
    chainId: FUJI_CHAIN_ID,
    bookingRef: 'ST-REV-1',
    onChainBookingId: '12',
    rating: 5,
    title: 'Great trip',
    comment: 'Punctual and professional.',
    deps: {
      prepareReview: async () => ({
        reviewHash: ethers.keccak256(ethers.toUtf8Bytes('rev-hash')),
      }),
      submitReview: async () => {
        reviewTxCount += 1;
        return { txHash };
      },
      syncReviewTransaction: async () => {
        throw new Error('Sync timeout');
      },
    },
  });
  assert.equal(first.status, 'sync_failed');
  assert.equal(reviewTxCount, 1);

  const retried = await retryReviewSync({
    bookingRef: first.bookingRef,
    txHash: first.txHash,
    deps: {
      syncReviewTransaction: async () => ({
        review: { bookingRef: 'ST-REV-1', syncStatus: 'verified' },
      }),
    },
  });
  assert.equal(retried.status, 'confirmed');
  assert.equal(reviewTxCount, 1);
});

test('Phase 3H curator arbitrator pool: reading, validation, owner auth, min pool size, and wrong network', async () => {
  const ownerWallet = ethers.Wallet.createRandom().address;
  const nonOwnerWallet = ethers.Wallet.createRandom().address;
  const arbCandidate = ethers.Wallet.createRandom().address;
  const fiveArbs = Array.from({ length: 5 }, () => ethers.Wallet.createRandom().address);

  // Pool reading
  const mockReadContract = {
    owner: async () => ownerWallet,
    getArbitratorPool: async () => fiveArbs,
    isArbitrator: async (addr) => fiveArbs.includes(addr),
  };
  assert.equal(await getContractOwner({ contract: mockReadContract }), ethers.getAddress(ownerWallet));
  assert.equal((await getArbitratorPool({ contract: mockReadContract })).length, 5);
  assert.equal(await checkIsArbitrator(fiveArbs[0], { contract: mockReadContract }), true);
  assert.equal(await checkIsArbitrator(nonOwnerWallet, { contract: mockReadContract }), false);

  // Invalid address rejection
  await assert.rejects(
    () => addArbitrator({ signer: {}, chainId: FUJI_CHAIN_ID, arbitratorAddress: 'not-an-address' }),
    (err) => err.code === 'INVALID_ADDRESS'
  );
  await assert.rejects(
    () => checkIsArbitrator('0x123'),
    (err) => err.code === 'INVALID_ADDRESS'
  );

  // Wrong-network rejection
  await assert.rejects(
    () =>
      addArbitrator({
        signer: { provider: { getNetwork: async () => ({ chainId: 1n }) } },
        chainId: 1,
        arbitratorAddress: arbCandidate,
      }),
    (err) => err.code === 'WRONG_NETWORK'
  );

  // Non-owner rejected
  const nonOwnerSigner = {
    provider: { getNetwork: async () => ({ chainId: BigInt(FUJI_CHAIN_ID) }) },
    getAddress: async () => nonOwnerWallet,
  };
  await assert.rejects(
    () =>
      addArbitrator({
        signer: nonOwnerSigner,
        chainId: FUJI_CHAIN_ID,
        arbitratorAddress: arbCandidate,
        contractOverride: { owner: async () => ownerWallet },
      }),
    (err) => err.code === 'NOT_CONTRACT_OWNER'
  );

  // Minimum pool size enforced on removal
  const ownerSigner = {
    provider: { getNetwork: async () => ({ chainId: BigInt(FUJI_CHAIN_ID) }) },
    getAddress: async () => ownerWallet,
  };
  await assert.rejects(
    () =>
      removeArbitrator({
        signer: ownerSigner,
        chainId: FUJI_CHAIN_ID,
        arbitratorAddress: fiveArbs[0],
        currentPoolSize: MIN_ARBITRATOR_POOL_SIZE,
      }),
    (err) => err.code === 'MIN_POOL_SIZE_REACHED'
  );

  // Add & remove succeed for owner when pool > 5
  const addTxHash = ethers.keccak256(ethers.toUtf8Bytes('add-arb'));
  const removeTxHash = ethers.keccak256(ethers.toUtf8Bytes('rem-arb'));
  const sixArbs = [...fiveArbs, arbCandidate];

  const addRes = await addArbitrator({
    signer: ownerSigner,
    chainId: FUJI_CHAIN_ID,
    arbitratorAddress: arbCandidate,
    contractOverride: {
      owner: async () => ownerWallet,
      addArbitrator: async () => ({
        hash: addTxHash,
        wait: async () => ({ status: 1, logs: [] }),
      }),
    },
  });
  assert.equal(addRes.txHash, addTxHash);

  const remRes = await removeArbitrator({
    signer: ownerSigner,
    chainId: FUJI_CHAIN_ID,
    arbitratorAddress: arbCandidate,
    currentPoolSize: sixArbs.length,
    contractOverride: {
      owner: async () => ownerWallet,
      getArbitratorPool: async () => sixArbs,
      removeArbitrator: async () => ({
        hash: removeTxHash,
        wait: async () => ({ status: 1, logs: [] }),
      }),
    },
  });
  assert.equal(remRes.txHash, removeTxHash);

  // Custom errors decoded
  for (const errName of ['ArbitratorAlreadyExists', 'ArbitratorNotFound', 'MinArbitratorPoolReached']) {
    const sel = escrowInterface.getError(errName).selector;
    const decoded = decodeContractError({ data: sel });
    assert.equal(decoded.code, 'CONTRACT_REVERTED');
    assert.equal(decoded.customErrorName, errName);
  }
});
