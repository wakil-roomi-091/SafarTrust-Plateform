import {
  acceptDeadlockSettlement,
  castVote,
  openDispute,
  proposeDeadlockSettlement,
  replaceInactiveArbitrators,
} from './escrowContract.js';
import {
  prepareDispute,
  syncDisputeTransaction,
} from './disputesApi.js';

export function canOpenDispute(booking) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  return status === 'Funded' || status === 'InService';
}

export function canReplaceArbitrators(dispute, nowSec = Math.floor(Date.now() / 1000)) {
  if (!dispute || dispute.status !== 'Arbitration' || !dispute.votingDeadline) {
    return false;
  }
  const deadlineSec = Math.floor(new Date(dispute.votingDeadline).getTime() / 1000);
  return Number.isFinite(deadlineSec) && nowSec > deadlineSec;
}

export function isValidDeadlockSplit(touristWei, providerWei, totalWei) {
  try {
    const t = BigInt(touristWei);
    const p = BigInt(providerWei);
    const total = BigInt(totalWei);
    return t >= 0n && p >= 0n && t + p === total;
  } catch {
    return false;
  }
}

export async function retryDisputeSync({
  bookingRef,
  operation,
  txHash,
  rationale = '',
  deps = {},
}) {
  const apiSync = deps.syncDisputeTransaction || syncDisputeTransaction;
  const res = await apiSync(bookingRef, { operation, txHash, rationale });
  return {
    status: 'confirmed',
    dispute: res.dispute,
    bookingRef,
    txHash,
    idempotent: Boolean(res.idempotent),
  };
}

async function runDisputeTxAndSync({
  operation,
  bookingRef,
  promptMessage,
  syncMessage,
  rationale = '',
  executeTx,
  onStepChange,
  deps = {},
}) {
  const apiSync = deps.syncDisputeTransaction || syncDisputeTransaction;

  onStepChange?.({
    step: 'onchain',
    bookingRef,
    message: promptMessage,
  });

  const txResult = await executeTx((txInfo) => {
    onStepChange?.({
      step: 'onchain',
      bookingRef,
      txState: txInfo.state,
      txHash: txInfo.txHash,
    });
  });

  onStepChange?.({
    step: 'syncing',
    bookingRef,
    txHash: txResult.txHash,
    message: syncMessage,
  });

  try {
    const synced = await apiSync(bookingRef, {
      operation,
      txHash: txResult.txHash,
      rationale,
    });
    const finalResult = {
      status: 'confirmed',
      dispute: synced.dispute,
      bookingRef,
      txHash: txResult.txHash,
    };
    onStepChange?.({ step: 'confirmed', ...finalResult });
    return finalResult;
  } catch (syncErr) {
    const failedResult = {
      status: 'sync_failed',
      bookingRef,
      txHash: txResult.txHash,
      operation,
      rationale,
      syncError: syncErr?.message || 'Backend dispute sync failed.',
    };
    onStepChange?.({ step: 'sync_failed', ...failedResult });
    return failedResult;
  }
}

export async function openAndSyncDispute({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  reason,
  explanation,
  evidenceSummary,
  evidenceUrl,
  onStepChange,
  deps = {},
}) {
  const apiPrepare = deps.prepareDispute || prepareDispute;
  const txOpen = deps.openDispute || openDispute;

  onStepChange?.({
    step: 'preparing',
    bookingRef,
    message: 'Preparing dispute reason hash...',
  });

  const prepared = await apiPrepare({
    bookingRef,
    reason,
    explanation,
    evidenceSummary,
    evidenceUrl,
  });

  return runDisputeTxAndSync({
    operation: 'openDispute',
    bookingRef,
    promptMessage: 'Confirm opening dispute in MetaMask...',
    syncMessage: 'Dispute opened on-chain. Syncing arbitrator assignment...',
    executeTx: (onStateChange) =>
      txOpen({
        signer,
        chainId,
        bookingId: onChainBookingId,
        reasonHash: prepared.reasonHash,
        onStateChange,
      }),
    onStepChange,
    deps,
  });
}

export async function castVoteAndSync({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  voteChoice,
  rationale = '',
  onStepChange,
  deps = {},
}) {
  const txVote = deps.castVote || castVote;
  return runDisputeTxAndSync({
    operation: 'castVote',
    bookingRef,
    rationale,
    promptMessage: 'Confirm your arbitrator vote in MetaMask...',
    syncMessage: 'Vote recorded on-chain. Syncing dispute state...',
    executeTx: (onStateChange) =>
      txVote({
        signer,
        chainId,
        bookingId: onChainBookingId,
        voteChoice,
        onStateChange,
      }),
    onStepChange,
    deps,
  });
}

export async function replaceArbitratorsAndSync({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txReplace =
    deps.replaceInactiveArbitrators || replaceInactiveArbitrators;
  return runDisputeTxAndSync({
    operation: 'replaceInactiveArbitrators',
    bookingRef,
    promptMessage: 'Confirm arbitrator replacement round in MetaMask...',
    syncMessage: 'Replacement transaction confirmed. Syncing panel...',
    executeTx: (onStateChange) =>
      txReplace({
        signer,
        chainId,
        bookingId: onChainBookingId,
        onStateChange,
      }),
    onStepChange,
    deps,
  });
}

export async function proposeDeadlockAndSync({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  touristAmountWei,
  providerAmountWei,
  expectedTotalWei,
  onStepChange,
  deps = {},
}) {
  const txPropose =
    deps.proposeDeadlockSettlement || proposeDeadlockSettlement;
  return runDisputeTxAndSync({
    operation: 'proposeDeadlockSettlement',
    bookingRef,
    promptMessage: 'Confirm deadlock split proposal in MetaMask...',
    syncMessage: 'Deadlock proposal confirmed. Syncing with backend...',
    executeTx: (onStateChange) =>
      txPropose({
        signer,
        chainId,
        bookingId: onChainBookingId,
        touristAmountWei,
        providerAmountWei,
        expectedTotalWei,
        onStateChange,
      }),
    onStepChange,
    deps,
  });
}

export async function acceptDeadlockAndSync({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  expectedTouristAmountWei,
  expectedProviderAmountWei,
  onStepChange,
  deps = {},
}) {
  const txAccept =
    deps.acceptDeadlockSettlement || acceptDeadlockSettlement;
  return runDisputeTxAndSync({
    operation: 'acceptDeadlockSettlement',
    bookingRef,
    promptMessage: 'Confirm accepting deadlock settlement in MetaMask...',
    syncMessage: 'Deadlock settlement executed on-chain. Syncing...',
    executeTx: (onStateChange) =>
      txAccept({
        signer,
        chainId,
        bookingId: onChainBookingId,
        expectedTouristAmountWei,
        expectedProviderAmountWei,
        onStateChange,
      }),
    onStepChange,
    deps,
  });
}
