import { useCallback, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import PortalLayout from '../../components/PortalLayout.jsx';
import PendingWithdrawalBanner from '../../components/PendingWithdrawalBanner.jsx';
import { PROVIDER_NAV_ITEMS } from './ProviderDashboardPage.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import { fetchMyBookings } from '../../services/bookingsApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';
import {
  acceptAndSyncBooking,
  cancelAndSyncBooking,
  canProviderCancel,
  canProviderDecline,
  canStartService,
  confirmCompletionAndSyncBooking,
  declineAndSyncBooking,
  retryBookingSync,
  startServiceAndSyncBooking,
} from '../../services/bookingWorkflow.js';
import { TX_STATES } from '../../services/escrowContract.js';

const FILTER_TABS = [
  'All Requests',
  'Created',
  'Accepted',
  'Funded',
  'InService',
  'Released',
  'Cancelled',
];

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function ProviderBookingsPage({ currentPath, onNavigate }) {
  const { chainId, signer, isConnected, isCorrectNetwork, connectWallet, switchToFuji } =
    useWallet();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [activeTab, setActiveTab] = useState('All Requests');
  const [selectedRef, setSelectedRef] = useState('');

  const [isActing, setIsActing] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchMyBookings({ role: 'provider', limit: 50 });
      const list = res.bookings || [];
      setBookings(list);
      setSelectedRef((prev) =>
        prev && list.some((b) => b.bookingRef === prev)
          ? prev
          : list[0]?.bookingRef || ''
      );
    } catch (err) {
      setLoadError(err?.message || 'Failed to load provider bookings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  useAutoRefresh(loadBookings, { intervalMs: 30000 });

  const filtered = useMemo(() => {
    if (activeTab === 'All Requests') return bookings;
    return bookings.filter((b) => b.verifiedOnChainStatus === activeTab);
  }, [activeTab, bookings]);

  const selectedBooking = useMemo(
    () => bookings.find((b) => b.bookingRef === selectedRef) || filtered[0] || null,
    [bookings, filtered, selectedRef]
  );

  const runAction = async (fn) => {
    if (!selectedBooking?.onChainBookingId) return;
    setActionError('');
    setWorkflowStatus(null);
    setIsActing(true);
    try {
      const result = await fn({
        signer,
        chainId,
        bookingRef: selectedBooking.bookingRef,
        onChainBookingId: selectedBooking.onChainBookingId,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') {
        await loadBookings();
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
      await loadBookings();
    } catch (err) {
      setActionError(err?.message || 'Backend sync retry failed.');
    } finally {
      setIsRetryingSync(false);
    }
  };

  const statusText = (() => {
    if (!workflowStatus) return '';
    if (workflowStatus.status === 'confirmed') {
      return `Confirmed! Booking ${workflowStatus.bookingRef} is now ${workflowStatus.booking?.verifiedOnChainStatus}.`;
    }
    if (workflowStatus.status === 'sync_failed') {
      return `Transaction succeeded (${formatAddress(workflowStatus.txHash)}), but backend sync failed: ${workflowStatus.syncError}`;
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

  return (
    <PortalLayout
      portalLabel="Provider Portal"
      navItems={PROVIDER_NAV_ITEMS}
      headerTitle="Booking Requests & Details"
      currentPath={currentPath}
      onNavigate={onNavigate}
    >
      <section className="flex flex-col gap-2">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          Booking Management
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Review incoming agreements, accept requests, start service, and confirm completion.
        </p>
      </section>

      <PendingWithdrawalBanner />

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-light-outline-variant pb-4">
        {FILTER_TABS.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                isActive
                  ? 'bg-light-primary text-light-on-primary'
                  : 'border border-light-outline-variant bg-pure-white text-light-on-surface-variant hover:border-light-primary'
              }`}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Requests Table */}
      <section className="rounded-md border border-light-outline-variant bg-pure-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Booking Ref
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Tourist Wallet
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Service
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Service Start
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Agreed Amount
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Status
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    Loading provider bookings...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-error"
                  >
                    {loadError}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No bookings found in &ldquo;{activeTab}&rdquo;.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const isSelected = item.bookingRef === selectedBooking?.bookingRef;
                  return (
                    <tr
                      key={item.bookingRef}
                      className={isSelected ? 'bg-light-surface-container-low' : ''}
                    >
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                        {item.bookingRef}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {formatAddress(item.touristWallet)}
                      </td>
                      <td className="px-6 py-4 font-title text-title-md text-light-on-surface">
                        {item.service?.title || item.termsSnapshot?.serviceTitle || 'Service'}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {formatDate(item.serviceStartTime)}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                        {ethers.formatEther(item.amountWei)} AVAX
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container whitespace-nowrap">
                          {item.verifiedOnChainStatus}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {isSelected ? (
                          <span className="font-label text-label-sm text-light-primary">
                            Selected Below
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRef(item.bookingRef);
                              setActionError('');
                              setWorkflowStatus(null);
                            }}
                            className="cursor-pointer font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                          >
                            View Booking
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Booking Detail View */}
      {selectedBooking && (
        <section
          id="detail-panel"
          className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant pb-5">
            <div className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-secondary-40 tabular-nums">
                Booking Ref {selectedBooking.bookingRef}
                {selectedBooking.onChainBookingId
                  ? ` • On-Chain #${selectedBooking.onChainBookingId}`
                  : ' • Not yet synced on-chain'}
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {selectedBooking.service?.title ||
                  selectedBooking.termsSnapshot?.serviceTitle ||
                  'Service Booking'}
              </h2>
            </div>
            <span className="inline-flex items-center rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container whitespace-nowrap">
              {selectedBooking.verifiedOnChainStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex flex-col gap-3">
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Tourist Wallet</span>
                <span className="text-light-on-surface tabular-nums">
                  {selectedBooking.touristWallet}
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Service Window</span>
                <span className="text-light-on-surface tabular-nums">
                  {formatDate(selectedBooking.serviceStartTime)} –{' '}
                  {formatDate(selectedBooking.serviceEndTime)}
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Agreed AVAX Amount</span>
                <span className="text-light-primary tabular-nums">
                  {ethers.formatEther(selectedBooking.amountWei)} AVAX
                </span>
              </div>
              <div className="flex justify-between font-body text-body-sm">
                <span className="text-light-on-surface-variant">Completion Status</span>
                <span className="text-light-on-surface">
                  Tourist: {selectedBooking.touristConfirmed ? 'Confirmed' : 'Pending'} • Provider:{' '}
                  {selectedBooking.providerConfirmed ? 'Confirmed' : 'Pending'}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="font-label text-label-sm text-light-on-surface">
                Booking Notes &amp; Terms Hash
              </span>
              <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                {selectedBooking.termsSnapshot?.notes || 'No additional notes provided.'}
              </p>
              <span className="font-body text-xs text-light-on-surface-variant tabular-nums truncate">
                Terms Hash: {selectedBooking.termsHash}
              </span>
            </div>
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

          <div className="pt-4 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-4">
            <a
              href="/provider/dashboard"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/provider/dashboard');
              }}
              className="inline-flex items-center justify-center gap-2 rounded border border-light-primary bg-pure-white px-5 py-2.5 text-light-primary hover:bg-light-surface-container-low"
            >
              <span className="font-label text-label-lg">Back to Dashboard</span>
            </a>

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
              <div className="flex flex-wrap items-center gap-3">
                {canProviderDecline(selectedBooking) && (
                  <button
                    type="button"
                    disabled={isActing}
                    onClick={() => runAction(declineAndSyncBooking)}
                    className="cursor-pointer rounded border border-light-error bg-pure-white px-5 py-2.5 font-label text-label-lg text-light-error hover:bg-light-surface disabled:opacity-60"
                  >
                    Decline
                  </button>
                )}

                {selectedBooking.verifiedOnChainStatus === 'Created' &&
                  selectedBooking.onChainBookingId && (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={() => runAction(acceptAndSyncBooking)}
                      className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      {isActing ? 'Processing...' : 'Accept Booking'}
                    </button>
                  )}

                {canProviderCancel(selectedBooking) && (
                  <button
                    type="button"
                    disabled={isActing}
                    onClick={() => runAction(cancelAndSyncBooking)}
                    className="cursor-pointer rounded border border-light-error bg-pure-white px-5 py-2.5 font-label text-label-lg text-light-error hover:bg-light-surface disabled:opacity-60"
                  >
                    Cancel &amp; Refund
                  </button>
                )}

                {selectedBooking.verifiedOnChainStatus === 'Funded' && (
                  <button
                    type="button"
                    disabled={isActing || !canStartService(selectedBooking)}
                    title={
                      canStartService(selectedBooking)
                        ? 'Mark service as started on-chain'
                        : 'Available once serviceStartTime is reached'
                    }
                    onClick={() => runAction(startServiceAndSyncBooking)}
                    className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isActing ? 'Processing...' : 'Start Service'}
                  </button>
                )}

                {selectedBooking.verifiedOnChainStatus === 'InService' && (
                  <button
                    type="button"
                    disabled={isActing || selectedBooking.providerConfirmed}
                    onClick={() => runAction(confirmCompletionAndSyncBooking)}
                    className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {selectedBooking.providerConfirmed
                      ? 'Completion Confirmed'
                      : isActing
                        ? 'Processing...'
                        : 'Confirm Completion'}
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </PortalLayout>
  );
}
