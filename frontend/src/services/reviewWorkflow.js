import { submitReview } from './escrowContract.js';
import { prepareReview, syncReviewTransaction } from './reviewsApi.js';

export function isBookingEligibleForReview(booking) {
  if (!booking?.onChainBookingId) return false;
  const status = booking.verifiedOnChainStatus || booking.status;
  return (
    status === 'Released' &&
    booking.touristConfirmed === true &&
    booking.providerConfirmed === true &&
    booking.hasReviewed !== true
  );
}

export async function retryReviewSync({ bookingRef, txHash, deps = {} }) {
  const apiSync = deps.syncReviewTransaction || syncReviewTransaction;
  const res = await apiSync(bookingRef, { txHash });
  return {
    status: 'confirmed',
    review: res.review,
    bookingRef,
    txHash,
    idempotent: Boolean(res.idempotent),
  };
}

export async function submitAndSyncReview({
  signer,
  chainId,
  bookingRef,
  onChainBookingId,
  rating,
  title,
  comment,
  highlights = [],
  onStepChange,
  deps = {},
}) {
  const apiPrepare = deps.prepareReview || prepareReview;
  const txSubmitReview = deps.submitReview || submitReview;
  const apiSync = deps.syncReviewTransaction || syncReviewTransaction;

  onStepChange?.({
    step: 'preparing',
    bookingRef,
    message: 'Preparing verified review hash...',
  });

  const prepared = await apiPrepare({
    bookingRef,
    rating,
    title,
    comment,
    highlights,
  });

  onStepChange?.({
    step: 'onchain',
    bookingRef,
    message: 'Confirm submitting review in MetaMask...',
  });

  const txResult = await txSubmitReview({
    signer,
    chainId,
    bookingId: onChainBookingId,
    rating,
    reviewHash: prepared.reviewHash,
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
    message: 'Review recorded on-chain. Syncing with backend...',
  });

  try {
    const synced = await apiSync(bookingRef, { txHash: txResult.txHash });
    const finalResult = {
      status: 'confirmed',
      review: synced.review,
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
      syncError: syncErr?.message || 'Backend review sync failed.',
    };
    onStepChange?.({ step: 'sync_failed', ...failedResult });
    return failedResult;
  }
}
