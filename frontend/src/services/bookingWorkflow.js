import {
  acceptBooking,
  cancelBooking,
  confirmCompletion,
  createBooking,
  declineBooking,
  expireUnpaidBooking,
  fundBooking,
  startService,
} from './escrowContract.js';
import {
  createBookingDraft,
  syncBookingTransaction,
} from './bookingsApi.js';

export function canTouristCancel(booking, nowSec = Math.floor(Date.now() / 1000)) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  if (status === 'Created' || status === 'Accepted') return true;
  if (status === 'Funded') {
    const cutoffSec = Math.floor(new Date(booking.cancellationCutoffTime).getTime() / 1000);
    return Number.isFinite(cutoffSec) && nowSec <= cutoffSec;
  }
  return false;
}

export function canProviderCancel(booking) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  return status === 'Funded';
}

export function canProviderDecline(booking) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  return status === 'Created';
}

export function canExpireUnpaid(booking, nowSec = Math.floor(Date.now() / 1000)) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  if (status !== 'Accepted' || !booking.paymentDeadline) return false;
  const deadlineSec = Math.floor(new Date(booking.paymentDeadline).getTime() / 1000);
  return Number.isFinite(deadlineSec) && nowSec > deadlineSec;
}

export function canStartService(booking, nowSec = Math.floor(Date.now() / 1000)) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  if (status !== 'Funded') return false;
  const startSec = Math.floor(new Date(booking.serviceStartTime).getTime() / 1000);
  const endSec = Math.floor(new Date(booking.serviceEndTime).getTime() / 1000);
  return Number.isFinite(startSec) && Number.isFinite(endSec) && nowSec >= startSec && nowSec <= endSec;
}

async function runOnChainAndSync({
  operation,
  bookingRef,
  onChainBookingId,
  promptMessage,
  syncMessage,
  executeTx,
  onStepChange,
  deps = {},
}) {
  const apiSync = deps.syncBookingTransaction || syncBookingTransaction;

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
    });
    const finalResult = {
      status: 'confirmed',
      booking: synced.booking,
      bookingRef,
      txHash: txResult.txHash,
      onChainBookingId: synced.booking?.onChainBookingId || onChainBookingId,
    };
    onStepChange?.({ step: 'confirmed', ...finalResult });
    return finalResult;
  } catch (syncErr) {
    const failedSyncResult = {
      status: 'sync_failed',
      bookingRef,
      txHash: txResult.txHash,
      onChainBookingId,
      operation,
      syncError: syncErr?.message || 'Backend sync failed.',
    };
    onStepChange?.({ step: 'sync_failed', ...failedSyncResult });
    return failedSyncResult;
  }
}

export async function retryBookingSync({
  bookingRef,
  operation,
  txHash,
  deps = {},
}) {
  const apiSync = deps.syncBookingTransaction || syncBookingTransaction;
  const synced = await apiSync(bookingRef, { operation, txHash });
  return {
    status: 'confirmed',
    booking: synced.booking,
    bookingRef,
    txHash,
    onChainBookingId: synced.booking?.onChainBookingId || null,
    idempotent: Boolean(synced.idempotent),
  };
}

export async function createAndSyncBooking({
  signer,
  chainId,
  bookingPayload,
  onStepChange,
  deps = {},
}) {
  const apiCreateDraft = deps.createBookingDraft || createBookingDraft;
  const txCreateBooking = deps.createBooking || createBooking;
  const apiSync = deps.syncBookingTransaction || syncBookingTransaction;

  onStepChange?.({
    step: 'preparing',
    message: 'Preparing booking agreement with SafarTrust backend...',
  });

  const draft = await apiCreateDraft(bookingPayload);
  const booking = draft.booking;
  const startSec = Math.floor(new Date(booking.serviceStartTime).getTime() / 1000);
  const endSec = Math.floor(new Date(booking.serviceEndTime).getTime() / 1000);
  const cutoffSec = Math.floor(
    new Date(booking.cancellationCutoffTime).getTime() / 1000
  );

  onStepChange?.({
    step: 'onchain',
    bookingRef: draft.bookingRef,
    message: 'Confirm booking transaction in MetaMask...',
  });

  const txResult = await txCreateBooking({
    signer,
    chainId,
    provider: booking.providerWallet,
    amountWei: draft.amountWei,
    serviceStartTime: startSec,
    serviceEndTime: endSec,
    cancellationCutoffTime: cutoffSec,
    termsHash: draft.termsHash,
    onStateChange: (txInfo) => {
      onStepChange?.({
        step: 'onchain',
        bookingRef: draft.bookingRef,
        txState: txInfo.state,
        txHash: txInfo.txHash,
      });
    },
  });

  onStepChange?.({
    step: 'syncing',
    bookingRef: draft.bookingRef,
    txHash: txResult.txHash,
    onChainBookingId: txResult.onChainBookingId,
    message: 'On-chain transaction confirmed. Verifying and syncing with backend...',
  });

  try {
    const synced = await apiSync(draft.bookingRef, {
      operation: 'createBooking',
      txHash: txResult.txHash,
    });
    const finalResult = {
      status: 'confirmed',
      booking: synced.booking,
      bookingRef: draft.bookingRef,
      txHash: txResult.txHash,
      onChainBookingId:
        synced.booking?.onChainBookingId || txResult.onChainBookingId,
    };
    onStepChange?.({ step: 'confirmed', ...finalResult });
    return finalResult;
  } catch (syncErr) {
    const failedSyncResult = {
      status: 'sync_failed',
      bookingRef: draft.bookingRef,
      txHash: txResult.txHash,
      onChainBookingId: txResult.onChainBookingId,
      operation: 'createBooking',
      syncError: syncErr?.message || 'Backend sync failed.',
    };
    onStepChange?.({ step: 'sync_failed', ...failedSyncResult });
    return failedSyncResult;
  }
}

export async function acceptAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txAcceptBooking = deps.acceptBooking || acceptBooking;
  const apiSync = deps.syncBookingTransaction || syncBookingTransaction;

  onStepChange?.({
    step: 'onchain',
    bookingRef,
    message: 'Confirm booking acceptance in MetaMask...',
  });

  const txResult = await txAcceptBooking({
    signer,
    chainId,
    bookingId: onChainBookingId,
    onStateChange: (txInfo) => {
      onStepChange?.({
        step: 'onchain',
        bookingRef,
        txState: txInfo.state,
        txHash: txInfo.txHash,
      });
    },
  });

  onStepChange?.({
    step: 'syncing',
    bookingRef,
    txHash: txResult.txHash,
    message: 'Acceptance confirmed on-chain. Syncing with backend...',
  });

  try {
    const synced = await apiSync(bookingRef, {
      operation: 'acceptBooking',
      txHash: txResult.txHash,
    });
    const finalResult = {
      status: 'confirmed',
      booking: synced.booking,
      bookingRef,
      txHash: txResult.txHash,
      onChainBookingId: synced.booking?.onChainBookingId || onChainBookingId,
    };
    onStepChange?.({ step: 'confirmed', ...finalResult });
    return finalResult;
  } catch (syncErr) {
    const failedSyncResult = {
      status: 'sync_failed',
      bookingRef,
      txHash: txResult.txHash,
      onChainBookingId,
      operation: 'acceptBooking',
      syncError: syncErr?.message || 'Backend sync failed.',
    };
    onStepChange?.({ step: 'sync_failed', ...failedSyncResult });
    return failedSyncResult;
  }
}

export async function fundAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  amountWei,
  onStepChange,
  deps = {},
}) {
  const txFundBooking = deps.fundBooking || fundBooking;
  return runOnChainAndSync({
    operation: 'fundBooking',
    bookingRef,
    onChainBookingId,
    promptMessage: 'Confirm AVAX escrow deposit in MetaMask...',
    syncMessage: 'Escrow deposit confirmed on-chain. Syncing with backend...',
    executeTx: (onStateChange) =>
      txFundBooking({
        signer,
        chainId,
        bookingId: onChainBookingId,
        amountWei,
        onStateChange,
      }),
    onStepChange,
    deps,
  });
}

export async function startServiceAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txFn = deps.startService || startService;
  return runOnChainAndSync({
    operation: 'startService',
    bookingRef,
    onChainBookingId,
    promptMessage: 'Confirm starting service in MetaMask...',
    syncMessage: 'Service start confirmed on-chain. Syncing with backend...',
    executeTx: (onStateChange) =>
      txFn({ signer, chainId, bookingId: onChainBookingId, onStateChange }),
    onStepChange,
    deps,
  });
}

export async function confirmCompletionAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txFn = deps.confirmCompletion || confirmCompletion;
  return runOnChainAndSync({
    operation: 'confirmCompletion',
    bookingRef,
    onChainBookingId,
    promptMessage: 'Confirm service completion in MetaMask...',
    syncMessage: 'Completion confirmed on-chain. Syncing with backend...',
    executeTx: (onStateChange) =>
      txFn({ signer, chainId, bookingId: onChainBookingId, onStateChange }),
    onStepChange,
    deps,
  });
}

export async function cancelAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txFn = deps.cancelBooking || cancelBooking;
  return runOnChainAndSync({
    operation: 'cancelBooking',
    bookingRef,
    onChainBookingId,
    promptMessage: 'Confirm booking cancellation in MetaMask...',
    syncMessage: 'Cancellation confirmed on-chain. Syncing with backend...',
    executeTx: (onStateChange) =>
      txFn({ signer, chainId, bookingId: onChainBookingId, onStateChange }),
    onStepChange,
    deps,
  });
}

export async function declineAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txFn = deps.declineBooking || declineBooking;
  return runOnChainAndSync({
    operation: 'declineBooking',
    bookingRef,
    onChainBookingId,
    promptMessage: 'Confirm declining booking in MetaMask...',
    syncMessage: 'Decline confirmed on-chain. Syncing with backend...',
    executeTx: (onStateChange) =>
      txFn({ signer, chainId, bookingId: onChainBookingId, onStateChange }),
    onStepChange,
    deps,
  });
}

export async function expireUnpaidAndSyncBooking({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  onStepChange,
  deps = {},
}) {
  const txFn = deps.expireUnpaidBooking || expireUnpaidBooking;
  return runOnChainAndSync({
    operation: 'expireUnpaidBooking',
    bookingRef,
    onChainBookingId,
    promptMessage: 'Confirm expiring unpaid booking in MetaMask...',
    syncMessage: 'Expiry confirmed on-chain. Syncing with backend...',
    executeTx: (onStateChange) =>
      txFn({ signer, chainId, bookingId: onChainBookingId, onStateChange }),
    onStepChange,
    deps,
  });
}
