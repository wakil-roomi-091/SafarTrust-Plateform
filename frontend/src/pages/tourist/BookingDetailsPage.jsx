import { useCallback, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import PendingWithdrawalBanner from '../../components/PendingWithdrawalBanner.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import { SAFAR_TRUST_CONTRACT_ADDRESS } from '../../contracts/config.js';
import { fetchBookingByRef } from '../../services/bookingsApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';
import { getBooking, TX_STATES } from '../../services/escrowContract.js';
import {
  cancelAndSyncBooking,
  canExpireUnpaid,
  canTouristCancel,
  confirmCompletionAndSyncBooking,
  expireUnpaidAndSyncBooking,
  fundAndSyncBooking,
  retryBookingSync,
} from '../../services/bookingWorkflow.js';
import { canOpenDispute } from '../../services/disputeWorkflow.js';

function formatCountdown(deadlineIso, nowMs) {
  if (!deadlineIso) return null;
  const diffSec = Math.floor((new Date(deadlineIso).getTime() - nowMs) / 1000);
  if (diffSec <= 0) return 'Expired';
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s remaining`;
}

export default function BookingDetailsPage({ currentPath, onNavigate }) {
  const {
    chainId,
    signer,
    isConnected,
    isCorrectNetwork,
    connectWallet,
    switchToFuji,
  } = useWallet();

  const bookingRef = currentPath.startsWith('/tourist/booking/')
    ? currentPath.replace('/tourist/booking/', '')
    : currentPath.replace('/tourist/bookings/', '');

  const [booking, setBooking] = useState(null);
  const [onChainData, setOnChainData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isActing, setIsActing] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState(null);
  const [actionError, setActionError] = useState('');
  const [copiedField, setCopiedField] = useState('');

  const loadBooking = useCallback(async () => {
    if (!bookingRef) return;
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchBookingByRef(bookingRef);
      const b = res.booking;
      setBooking(b);
      if (b?.onChainBookingId) {
        try {
          const live = await getBooking(b.onChainBookingId);
          setOnChainData(live);
        } catch {
          setOnChainData(null);
        }
      } else {
        setOnChainData(null);
      }
    } catch (err) {
      setLoadError(err?.message || 'Failed to load booking details.');
    } finally {
      setLoading(false);
    }
  }, [bookingRef]);

  useEffect(() => {
    loadBooking();
  }, [loadBooking]);

  useAutoRefresh(loadBooking, { intervalMs: 30000 });

  const effectiveStatus = onChainData?.status || booking?.verifiedOnChainStatus || 'NotCreated';
  const effectiveDeadline = useMemo(() => {
    if (onChainData?.paymentDeadline > 0) {
      return new Date(onChainData.paymentDeadline * 1000).toISOString();
    }
    return booking?.paymentDeadline || null;
  }, [booking?.paymentDeadline, onChainData?.paymentDeadline]);

  useEffect(() => {
    if (effectiveStatus !== 'Accepted' || !effectiveDeadline) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [effectiveDeadline, effectiveStatus]);

  const touristConfirmed = Boolean(
    onChainData?.touristConfirmed ?? booking?.touristConfirmed
  );
  const providerConfirmed = Boolean(
    onChainData?.providerConfirmed ?? booking?.providerConfirmed
  );

  const effectiveBooking = useMemo(() => {
    if (!booking) return null;
    return {
      ...booking,
      verifiedOnChainStatus: effectiveStatus,
      paymentDeadline: effectiveDeadline,
      touristConfirmed,
      providerConfirmed,
    };
  }, [booking, effectiveDeadline, effectiveStatus, providerConfirmed, touristConfirmed]);

  const timelineSteps = useMemo(() => {
    const order = ['NotCreated', 'Created', 'Accepted', 'Funded', 'InService', 'Released'];
    const idx = order.indexOf(effectiveStatus);
    return [
      { label: 'Booking Created', done: idx >= 1 },
      { label: 'Provider Accepted', done: idx >= 2 },
      { label: 'Escrow Funded', done: idx >= 3 },
      { label: 'Service In Progress', done: idx >= 4 },
      { label: 'Tourist Confirm', done: touristConfirmed || idx >= 5 },
      { label: 'Provider Confirm', done: providerConfirmed || idx >= 5 },
      { label: 'Funds Released', done: effectiveStatus === 'Released' },
    ];
  }, [effectiveStatus, providerConfirmed, touristConfirmed]);

  const handleCopy = async (field, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 1500);
    } catch {
      setCopiedField('');
    }
  };

  const runAction = async (fn, extraArgs = {}) => {
    if (!effectiveBooking?.onChainBookingId) return;
    setActionError('');
    setWorkflowStatus(null);
    setIsActing(true);
    try {
      const result = await fn({
        signer,
        chainId,
        bookingRef: effectiveBooking.bookingRef,
        onChainBookingId: effectiveBooking.onChainBookingId,
        ...extraArgs,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') {
        await loadBooking();
      }
    } catch (err) {
      setActionError(err?.message || 'Transaction failed.');
    } finally {
      setIsActing(false);
    }
  };

  const handleRetrySync = async () => {
    if (!workflowStatus?.bookingRef || !workflowStatus?.txHash) return;
    setIsRetryingSync(true);
    setActionError('');
    try {
      const result = await retryBookingSync({
        bookingRef: workflowStatus.bookingRef,
        operation: workflowStatus.operation,
        txHash: workflowStatus.txHash,
      });
      setWorkflowStatus(result);
      await loadBooking();
    } catch (err) {
      setActionError(err?.message || 'Backend sync retry failed.');
    } finally {
      setIsRetryingSync(false);
    }
  };

  const statusText = (() => {
    if (!workflowStatus) return '';
    if (workflowStatus.status === 'confirmed') {
      return `Confirmed! Booking is now ${workflowStatus.booking?.verifiedOnChainStatus}.`;
    }
    if (workflowStatus.status === 'sync_failed') {
      return `On-chain transaction succeeded (${formatAddress(workflowStatus.txHash)}), but backend sync failed: ${workflowStatus.syncError}`;
    }
    if (workflowStatus.txState === TX_STATES.AWAITING_WALLET) {
      return 'Confirm transaction in MetaMask...';
    }
    if (
      workflowStatus.txState === TX_STATES.SUBMITTED ||
      workflowStatus.txState === TX_STATES.PENDING
    ) {
      return 'Transaction submitted. Waiting for Avalanche Fuji confirmation...';
    }
    return workflowStatus.message || 'Processing...';
  })();

  const nowSec = Math.floor(nowMs / 1000);
  const countdownText =
    effectiveStatus === 'Accepted' ? formatCountdown(effectiveDeadline, nowMs) : null;
  const canFundNow =
    effectiveStatus === 'Accepted' && !canExpireUnpaid(effectiveBooking, nowSec);

  return (
    <TouristLayout
      currentPath="/tourist/bookings"
      onNavigate={onNavigate}
      headerTitle="Booking Details"
    >
      <a
        href="/tourist/bookings"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/tourist/bookings');
        }}
        className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline self-start"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          arrow_back
        </span>
        <span>Back to My Bookings</span>
      </a>

      <PendingWithdrawalBanner />

      {loading ? (
        <section className="rounded-md border border-light-outline-variant bg-pure-white p-8 font-body text-body-md text-light-on-surface-variant">
          Loading booking details...
        </section>
      ) : loadError || !effectiveBooking ? (
        <section className="rounded-md border border-light-error/30 bg-pure-white p-8 font-body text-body-md text-light-error">
          {loadError || 'Booking not found.'}
        </section>
      ) : (
        <>
          {/* Top Booking Summary Header */}
          <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-label text-label-sm text-secondary-40 tabular-nums">
                  Ref: {effectiveBooking.bookingRef}
                  {effectiveBooking.onChainBookingId
                    ? ` • On-Chain #${effectiveBooking.onChainBookingId}`
                    : ''}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container whitespace-nowrap">
                  {effectiveStatus}
                </span>
              </div>
              <h1 className="font-headline text-headline-md text-light-on-surface">
                {effectiveBooking.service?.title ||
                  effectiveBooking.termsSnapshot?.serviceTitle ||
                  'Service Booking'}
              </h1>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {effectiveBooking.providerProfile?.businessName || 'Approved Provider'} •{' '}
                {new Date(effectiveBooking.serviceStartTime).toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col md:items-end gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Escrow Amount
              </span>
              <span className="font-headline text-headline-md text-light-primary tabular-nums">
                {ethers.formatEther(effectiveBooking.amountWei)} AVAX
              </span>
            </div>
          </section>

          {/* 7-Step Escrow Lifecycle Timeline */}
          <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Escrow Lifecycle
              </h2>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                Verified status: {effectiveStatus}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {timelineSteps.map((step) => (
                <div
                  key={step.label}
                  className={`rounded p-3 flex flex-col gap-1 ${
                    step.done
                      ? 'border border-light-primary bg-light-surface-container-low'
                      : 'border border-light-outline-variant bg-pure-white'
                  }`}
                >
                  <span
                    className={`font-label text-label-sm ${
                      step.done ? 'text-light-primary' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {step.done ? 'Completed' : 'Pending'}
                  </span>
                  <span
                    className={`font-title text-title-md ${
                      step.done ? 'text-light-on-surface' : 'text-light-on-surface-variant'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* State-Aware Action Area */}
          <section className="rounded-md border border-light-primary bg-pure-white p-6 flex flex-col gap-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex flex-col gap-1.5 max-w-xl">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Booking Actions
                </h2>
                {effectiveStatus === 'Accepted' && countdownText && (
                  <p className="font-label text-label-md text-secondary-40">
                    15-Minute Payment Window: {countdownText}
                  </p>
                )}
                <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                  Provider Confirmation: {providerConfirmed ? 'Confirmed' : 'Pending'} • Tourist
                  Confirmation: {touristConfirmed ? 'Confirmed' : 'Pending'}
                </p>
              </div>

              {!isConnected ? (
                <button
                  type="button"
                  onClick={connectWallet}
                  className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20"
                >
                  Connect Wallet
                </button>
              ) : !isCorrectNetwork ? (
                <button
                  type="button"
                  onClick={switchToFuji}
                  className="cursor-pointer rounded border border-soft-gold bg-light-secondary-container px-6 py-3 font-label text-label-lg text-light-on-secondary-container hover:bg-secondary-90"
                >
                  Switch to Avalanche Fuji
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {canTouristCancel(effectiveBooking, nowSec) && (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={() => runAction(cancelAndSyncBooking)}
                      className="cursor-pointer rounded border border-light-error bg-pure-white px-5 py-2.5 font-label text-label-lg text-light-error hover:bg-light-surface disabled:opacity-60"
                    >
                      Cancel Booking
                    </button>
                  )}

                  {canFundNow && (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={() =>
                        runAction(fundAndSyncBooking, {
                          amountWei: effectiveBooking.amountWei,
                        })
                      }
                      className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      {isActing
                        ? 'Processing...'
                        : `Fund ${ethers.formatEther(effectiveBooking.amountWei)} AVAX`}
                    </button>
                  )}

                  {canExpireUnpaid(effectiveBooking, nowSec) && (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={() => runAction(expireUnpaidAndSyncBooking)}
                      className="cursor-pointer rounded border border-soft-gold bg-light-secondary-container px-5 py-2.5 font-label text-label-lg text-light-on-secondary-container hover:bg-secondary-90 disabled:opacity-60"
                    >
                      Expire Unpaid Booking
                    </button>
                  )}

                  {effectiveStatus === 'InService' && (
                    <button
                      type="button"
                      disabled={isActing || touristConfirmed}
                      onClick={() => runAction(confirmCompletionAndSyncBooking)}
                      className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {touristConfirmed
                        ? 'Completion Confirmed'
                        : isActing
                          ? 'Processing...'
                          : 'Confirm Completion'}
                    </button>
                  )}

                  {canOpenDispute(effectiveBooking) && (
                    <a
                      href="/tourist/disputes"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/tourist/disputes');
                      }}
                      className="inline-flex items-center justify-center rounded border border-light-primary bg-pure-white px-5 py-2.5 font-label text-label-lg text-light-primary hover:bg-light-surface-container-low"
                    >
                      Raise Dispute
                    </a>
                  )}
                </div>
              )}
            </div>

            {actionError && (
              <p
                className="rounded border border-light-error/30 bg-light-surface px-4 py-2.5 font-body text-body-sm text-light-error"
                role="alert"
              >
                {actionError}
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
                      className="cursor-pointer rounded bg-light-primary px-4 py-2 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      {isRetryingSync ? 'Retrying Sync...' : 'Retry Backend Sync'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Booking & Blockchain Info Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-3">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Booking Agreement
              </h2>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Service Start</span>
                <span className="text-light-on-surface tabular-nums">
                  {new Date(effectiveBooking.serviceStartTime).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Service End</span>
                <span className="text-light-on-surface tabular-nums">
                  {new Date(effectiveBooking.serviceEndTime).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Cancellation Cutoff</span>
                <span className="text-light-on-surface tabular-nums">
                  {new Date(effectiveBooking.cancellationCutoffTime).toLocaleString()}
                </span>
              </div>
            </section>

            <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-3">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Parties &amp; Payment
              </h2>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Tourist Wallet</span>
                <span className="text-light-on-surface tabular-nums">
                  {formatAddress(effectiveBooking.touristWallet)}
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Provider Wallet</span>
                <span className="text-light-on-surface tabular-nums">
                  {formatAddress(effectiveBooking.providerWallet)}
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Escrow Amount</span>
                <span className="text-light-primary tabular-nums">
                  {ethers.formatEther(effectiveBooking.amountWei)} AVAX
                </span>
              </div>
            </section>

            <section className="md:col-span-2 rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Blockchain Transaction Details
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3.5 flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Escrow Contract Address
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface tabular-nums truncate">
                      {formatAddress(SAFAR_TRUST_CONTRACT_ADDRESS)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('contract', SAFAR_TRUST_CONTRACT_ADDRESS)}
                    aria-label="Copy contract address"
                    className="cursor-pointer text-light-primary shrink-0"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      {copiedField === 'contract' ? 'check' : 'content_copy'}
                    </span>
                  </button>
                </div>

                {[
                  ['Create Tx', effectiveBooking.createTxHash],
                  ['Accept Tx', effectiveBooking.acceptTxHash],
                  ['Fund Tx', effectiveBooking.fundTxHash],
                  ['Start Service Tx', effectiveBooking.startTxHash],
                  ['Tourist Confirm Tx', effectiveBooking.touristConfirmTxHash],
                  ['Provider Confirm Tx', effectiveBooking.providerConfirmTxHash],
                  ['Cancel / Expire Tx', effectiveBooking.cancelTxHash || effectiveBooking.expireTxHash],
                ]
                  .filter(([, hash]) => Boolean(hash))
                  .map(([label, hash]) => (
                    <div
                      key={label}
                      className="rounded border border-light-outline-variant bg-light-surface-container-low p-3.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-label text-label-sm text-light-on-surface-variant">
                          {label}
                        </span>
                        <a
                          href={`https://testnet.snowtrace.io/tx/${hash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-body text-body-sm text-light-primary hover:underline tabular-nums truncate"
                        >
                          {formatAddress(hash)}
                        </a>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(label, hash)}
                        aria-label={`Copy ${label}`}
                        className="cursor-pointer text-light-primary shrink-0"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          {copiedField === label ? 'check' : 'content_copy'}
                        </span>
                      </button>
                    </div>
                  ))}
              </div>
            </section>
          </div>
        </>
      )}
    </TouristLayout>
  );
}
