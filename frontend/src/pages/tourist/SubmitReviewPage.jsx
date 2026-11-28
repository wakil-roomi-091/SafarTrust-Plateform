import { useCallback, useEffect, useMemo, useState } from 'react';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import { fetchMyBookings } from '../../services/bookingsApi.js';
import { getBooking, TX_STATES } from '../../services/escrowContract.js';
import { fetchMyReviews } from '../../services/reviewsApi.js';
import {
  isBookingEligibleForReview,
  retryReviewSync,
  submitAndSyncReview,
} from '../../services/reviewWorkflow.js';

const HIGHLIGHTS = ['Punctual', 'Clear Communication', 'As Described'];

export default function SubmitReviewPage({ currentPath, onNavigate }) {
  const {
    chainId,
    signer,
    isConnected,
    isCorrectNetwork,
    connectWallet,
    switchToFuji,
  } = useWallet();

  const [eligibleBookings, setEligibleBookings] = useState([]);
  const [myReviews, setMyReviews] = useState([]);
  const [selectedBookingRef, setSelectedBookingRef] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [selectedHighlights, setSelectedHighlights] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState(null);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [bkRes, revRes] = await Promise.all([
        fetchMyBookings({ role: 'tourist', limit: 50 }),
        fetchMyReviews(),
      ]);

      const verifiedRefs = new Set(
        (revRes.reviews || [])
          .filter((r) => r.syncStatus === 'verified')
          .map((r) => r.bookingRef)
      );
      setMyReviews(revRes.reviews || []);

      const candidateBookings = (bkRes.bookings || []).filter(
        (b) =>
          b.onChainBookingId &&
          b.verifiedOnChainStatus === 'Released' &&
          !verifiedRefs.has(b.bookingRef)
      );

      // Verify on-chain eligibility (status=Released, dual confirmation, !hasReviewed)
      const checked = await Promise.all(
        candidateBookings.map(async (b) => {
          try {
            const onChain = await getBooking(b.onChainBookingId);
            const merged = {
              ...b,
              verifiedOnChainStatus: onChain.status,
              touristConfirmed: onChain.touristConfirmed,
              providerConfirmed: onChain.providerConfirmed,
              hasReviewed: onChain.hasReviewed,
            };
            return isBookingEligibleForReview(merged) ? merged : null;
          } catch {
            return isBookingEligibleForReview(b) ? b : null;
          }
        })
      );

      const eligible = checked.filter(Boolean);
      setEligibleBookings(eligible);
      setSelectedBookingRef((prev) =>
        prev && eligible.some((b) => b.bookingRef === prev)
          ? prev
          : eligible[0]?.bookingRef || ''
      );
    } catch (err) {
      setLoadError(err?.message || 'Failed to load review eligibility.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedBooking = useMemo(
    () =>
      eligibleBookings.find((b) => b.bookingRef === selectedBookingRef) ||
      eligibleBookings[0] ||
      null,
    [eligibleBookings, selectedBookingRef]
  );

  const toggleHighlight = (label) => {
    setSelectedHighlights((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setWorkflowStatus(null);

    if (!selectedBooking) {
      setFormError('No eligible Released booking is selected.');
      return;
    }
    if (!reviewTitle.trim() || !reviewBody.trim()) {
      setFormError('Please provide both a review title and written review.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitAndSyncReview({
        signer,
        chainId,
        bookingRef: selectedBooking.bookingRef,
        onChainBookingId: selectedBooking.onChainBookingId,
        rating,
        title: reviewTitle,
        comment: reviewBody,
        highlights: selectedHighlights,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') {
        setReviewTitle('');
        setReviewBody('');
        setSelectedHighlights([]);
        await loadData();
      }
    } catch (err) {
      setFormError(err?.message || 'Failed to submit verified review.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetrySync = async () => {
    if (!workflowStatus?.bookingRef || !workflowStatus?.txHash) return;
    setIsRetryingSync(true);
    setFormError('');
    try {
      const result = await retryReviewSync({
        bookingRef: workflowStatus.bookingRef,
        txHash: workflowStatus.txHash,
      });
      setWorkflowStatus(result);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Backend review sync retry failed.');
    } finally {
      setIsRetryingSync(false);
    }
  };

  const statusText = (() => {
    if (!workflowStatus) return '';
    if (workflowStatus.status === 'confirmed') {
      return `Verified review submitted and synced for booking ${workflowStatus.bookingRef}!`;
    }
    if (workflowStatus.status === 'sync_failed') {
      return `Review recorded on-chain (${formatAddress(workflowStatus.txHash)}), but backend sync failed: ${workflowStatus.syncError}`;
    }
    if (workflowStatus.txState === TX_STATES.AWAITING_WALLET) {
      return 'Confirm review submission in MetaMask...';
    }
    if (
      workflowStatus.txState === TX_STATES.SUBMITTED ||
      workflowStatus.txState === TX_STATES.PENDING
    ) {
      return 'Transaction submitted. Waiting for Avalanche Fuji confirmation...';
    }
    return workflowStatus.message || 'Processing...';
  })();

  return (
    <TouristLayout
      currentPath={currentPath}
      onNavigate={onNavigate}
      headerTitle="Submit Review"
    >
      <div className="max-w-4xl w-full mx-auto flex flex-col gap-6">
        <section className="flex flex-col gap-2">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            Share Your Experience
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Submit a verified on-chain review for normally completed and released bookings.
          </p>
        </section>

        {loading ? (
          <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 font-body text-body-sm text-light-on-surface-variant">
            Checking on-chain review eligibility...
          </section>
        ) : loadError ? (
          <section className="rounded-md border border-light-error/30 bg-pure-white p-6 font-body text-body-sm text-light-error">
            {loadError}
          </section>
        ) : eligibleBookings.length === 0 ? (
          <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              No Eligible Bookings Available for Review
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              Reviews are strictly limited to bookings where both tourist and provider confirmed
              completion and funds were released normally. Dispute-resolved, refunded, and
              deadlock-settled bookings are not eligible.
            </p>
          </section>
        ) : (
          <>
            {/* Eligible Booking Summary Card */}
            <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-secondary-40">
                    Eligible Released Booking • Ref {selectedBooking.bookingRef}
                  </span>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    {selectedBooking.service?.title ||
                      selectedBooking.termsSnapshot?.serviceTitle ||
                      'Service Booking'}
                  </h2>
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    {selectedBooking.providerProfile?.businessName ||
                      formatAddress(selectedBooking.providerWallet)}{' '}
                    • {new Date(selectedBooking.serviceStartTime).toLocaleDateString()}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container whitespace-nowrap">
                  Released &amp; Dual-Confirmed
                </span>
              </div>

              {eligibleBookings.length > 1 && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="eligible-review-booking"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Select Eligible Booking
                  </label>
                  <select
                    id="eligible-review-booking"
                    value={selectedBookingRef}
                    onChange={(e) => setSelectedBookingRef(e.target.value)}
                    className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm"
                  >
                    {eligibleBookings.map((b) => (
                      <option key={b.bookingRef} value={b.bookingRef}>
                        {b.bookingRef} — {b.service?.title || 'Service'}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </section>

            {/* Review Form */}
            <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-6">
              <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Rating (1–5)
                  </span>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((value) => {
                      const isSelected = value <= rating;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setRating(value)}
                          className={`h-10 w-10 cursor-pointer rounded border font-label text-label-sm transition-colors duration-state-change ${
                            isSelected
                              ? 'border-light-primary bg-light-primary text-light-on-primary'
                              : 'border-light-outline-variant bg-pure-white text-light-on-surface hover:border-light-primary'
                          }`}
                        >
                          {value}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="review-title"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Review Title
                  </label>
                  <input
                    id="review-title"
                    type="text"
                    required
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Summarize your experience"
                    className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2.5 font-body text-body-sm"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="review-body"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Written Review
                  </label>
                  <textarea
                    id="review-body"
                    rows={4}
                    required
                    value={reviewBody}
                    onChange={(e) => setReviewBody(e.target.value)}
                    placeholder="Share details about punctuality, communication, and service quality."
                    className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2.5 font-body text-body-sm"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Optional Highlights
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {HIGHLIGHTS.map((item) => {
                      const active = selectedHighlights.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleHighlight(item)}
                          className={`cursor-pointer rounded-full border px-3.5 py-1.5 font-label text-label-sm transition-colors duration-state-change ${
                            active
                              ? 'border-light-primary bg-light-primary text-light-on-primary'
                              : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary'
                          }`}
                        >
                          {item}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex items-start gap-3">
                  <span
                    className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    verified_user
                  </span>
                  <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                    The written review is stored off-chain while your rating and integrity hash are
                    recorded on Avalanche Fuji. The blockchain verifies booking eligibility and
                    on-chain rating/hash integrity.
                  </p>
                </div>

                {formError && (
                  <p
                    className="rounded border border-light-error/30 bg-light-surface px-4 py-2.5 font-body text-body-sm text-light-error"
                    role="alert"
                  >
                    {formError}
                  </p>
                )}

                {statusText && (
                  <div
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-4 py-3 flex flex-col gap-2"
                    role="status"
                  >
                    <p className="font-body text-body-sm text-light-on-surface">{statusText}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      {workflowStatus?.txHash && (
                        <a
                          href={`https://testnet.snowtrace.io/tx/${workflowStatus.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-label text-label-sm text-light-primary hover:underline"
                        >
                          View on Snowtrace Fuji
                        </a>
                      )}
                      {workflowStatus?.status === 'sync_failed' && (
                        <button
                          type="button"
                          onClick={handleRetrySync}
                          disabled={isRetryingSync}
                          className="cursor-pointer rounded bg-light-primary px-4 py-2 font-label text-label-sm text-light-on-primary"
                        >
                          {isRetryingSync ? 'Retrying Sync...' : 'Retry Backend Sync'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-3">
                  {!isConnected ? (
                    <button
                      type="button"
                      onClick={connectWallet}
                      className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary"
                    >
                      Connect Wallet
                    </button>
                  ) : !isCorrectNetwork ? (
                    <button
                      type="button"
                      onClick={switchToFuji}
                      className="cursor-pointer rounded border border-soft-gold bg-light-secondary-container px-6 py-3 font-label text-label-lg"
                    >
                      Switch to Avalanche Fuji
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      <span className="font-label text-label-lg">
                        {isSubmitting ? 'Submitting Review...' : 'Submit Verified Review'}
                      </span>
                    </button>
                  )}
                </div>
              </form>
            </section>
          </>
        )}

        {/* Tourist's Submitted Reviews */}
        <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Your Verified Reviews ({myReviews.length})
          </h2>
          {myReviews.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              You have not submitted any verified reviews yet.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {myReviews.map((rev) => (
                <article
                  key={rev.bookingRef}
                  className="rounded border border-light-outline-variant bg-light-surface p-4 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-title text-title-md text-light-on-surface">
                      {rev.title} ({rev.rating}/5)
                    </span>
                    <span className="inline-flex items-center rounded-full bg-light-primary-container px-2.5 py-0.5 font-label text-label-sm text-light-on-primary-container">
                      {rev.syncStatus}
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {rev.comment}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-light-on-surface-variant">
                    <span>Booking {rev.bookingRef}</span>
                    {rev.txHash && (
                      <a
                        href={`https://testnet.snowtrace.io/tx/${rev.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-label text-light-primary hover:underline"
                      >
                        Snowtrace Tx: {formatAddress(rev.txHash)}
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </TouristLayout>
  );
}
