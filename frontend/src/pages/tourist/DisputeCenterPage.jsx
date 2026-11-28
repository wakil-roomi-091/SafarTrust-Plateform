import { useCallback, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import { fetchMyBookings } from '../../services/bookingsApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';
import {
  fetchDisputes,
  submitDisputeEvidence,
} from '../../services/disputesApi.js';
import {
  acceptDeadlockAndSync,
  canOpenDispute,
  canReplaceArbitrators,
  openAndSyncDispute,
  proposeDeadlockAndSync,
  replaceArbitratorsAndSync,
  retryDisputeSync,
} from '../../services/disputeWorkflow.js';
import { parseAvaxToWei, TX_STATES } from '../../services/escrowContract.js';

const ARBITRATION_RULES = [
  {
    title: '3-Arbitrator Panel:',
    body: 'Three curator-eligible arbitrators are assigned on-chain.',
  },
  {
    title: '2-Vote Majority:',
    body: 'Two matching votes (ReleaseToProvider or RefundToTourist) decide the outcome.',
  },
  {
    title: '7-Day Voting Window:',
    body: 'Each arbitration round has a 7-day voting deadline.',
  },
  {
    title: 'Replacement Rounds:',
    body: 'Up to 3 rounds; inactive arbitrators are excluded from future rounds.',
  },
  {
    title: 'Deadlock Mutual Split:',
    body: 'After 3 rounds without a majority, the dispute becomes Deadlocked and funds can only be settled if both parties agree on an exact split.',
  },
];

export default function DisputeCenterPage({ currentPath, onNavigate }) {
  const { account, chainId, signer, isConnected, isCorrectNetwork, connectWallet, switchToFuji } =
    useWallet();

  const [disputes, setDisputes] = useState([]);
  const [eligibleBookings, setEligibleBookings] = useState([]);
  const [selectedDisputeRef, setSelectedDisputeRef] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Open Dispute Form
  const [selectedBookingRef, setSelectedBookingRef] = useState('');
  const [reason, setReason] = useState('');
  const [explanation, setExplanation] = useState('');
  const [evidenceSummary, setEvidenceSummary] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  // Additional Evidence Form
  const [newEvSummary, setNewEvSummary] = useState('');
  const [newEvUrl, setNewEvUrl] = useState('');

  // Deadlock Split Form
  const [touristSplitAvax, setTouristSplitAvax] = useState('');
  const [providerSplitAvax, setProviderSplitAvax] = useState('');

  const [isActing, setIsActing] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [dispRes, bkRes] = await Promise.all([
        fetchDisputes({ role: 'participant' }),
        fetchMyBookings({ limit: 50 }),
      ]);
      const dispList = dispRes.disputes || [];
      setDisputes(dispList);
      setSelectedDisputeRef((prev) =>
        prev && dispList.some((d) => d.bookingRef === prev)
          ? prev
          : dispList[0]?.bookingRef || ''
      );

      const disputedRefs = new Set(dispList.map((d) => d.bookingRef));
      const eligible = (bkRes.bookings || []).filter(
        (b) => canOpenDispute(b) && !disputedRefs.has(b.bookingRef)
      );
      setEligibleBookings(eligible);
      setSelectedBookingRef((prev) =>
        prev && eligible.some((b) => b.bookingRef === prev)
          ? prev
          : eligible[0]?.bookingRef || ''
      );
    } catch (err) {
      setLoadError(err?.message || 'Failed to load disputes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useAutoRefresh(loadData, { intervalMs: 30000 });

  const selectedDispute = useMemo(
    () => disputes.find((d) => d.bookingRef === selectedDisputeRef) || disputes[0] || null,
    [disputes, selectedDisputeRef]
  );

  const summaryCards = useMemo(() => {
    const count = (statuses) =>
      disputes.filter((d) => statuses.includes(d.status)).length;
    return [
      { label: 'Total Disputes', value: String(disputes.length), highlight: false },
      { label: 'In Arbitration', value: String(count(['Arbitration'])), highlight: true },
      {
        label: 'Resolved',
        value: String(count(['Released', 'Refunded', 'DeadlockSettled'])),
        highlight: false,
      },
      { label: 'Deadlocked', value: String(count(['Deadlocked'])), highlight: false },
    ];
  }, [disputes]);

  const handleOpenDispute = async (e) => {
    e.preventDefault();
    setActionError('');
    setWorkflowStatus(null);
    const booking = eligibleBookings.find((b) => b.bookingRef === selectedBookingRef);
    if (!booking) {
      setActionError('Select an eligible Funded or InService booking.');
      return;
    }
    if (!reason.trim()) {
      setActionError('Please enter a dispute reason.');
      return;
    }
    if (!confirmed) {
      setActionError('Please confirm that the dispute details are accurate.');
      return;
    }

    setIsActing(true);
    try {
      const result = await openAndSyncDispute({
        signer,
        chainId,
        bookingRef: booking.bookingRef,
        onChainBookingId: booking.onChainBookingId,
        reason,
        explanation,
        evidenceSummary,
        evidenceUrl,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') {
        setReason('');
        setExplanation('');
        setEvidenceSummary('');
        setEvidenceUrl('');
        await loadData();
      }
    } catch (err) {
      setActionError(err?.message || 'Failed to open dispute.');
    } finally {
      setIsActing(false);
    }
  };

  const handleSubmitEvidence = async (e) => {
    e.preventDefault();
    if (!selectedDispute) return;
    setActionError('');
    try {
      await submitDisputeEvidence(selectedDispute.bookingRef, {
        summary: newEvSummary,
        url: newEvUrl,
      });
      setNewEvSummary('');
      setNewEvUrl('');
      await loadData();
    } catch (err) {
      setActionError(err?.message || 'Failed to submit evidence.');
    }
  };

  const handleReplaceArbitrators = async () => {
    if (!selectedDispute) return;
    setActionError('');
    setWorkflowStatus(null);
    setIsActing(true);
    try {
      const result = await replaceArbitratorsAndSync({
        signer,
        chainId,
        bookingRef: selectedDispute.bookingRef,
        onChainBookingId: selectedDispute.onChainBookingId,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') await loadData();
    } catch (err) {
      setActionError(err?.message || 'Failed to replace inactive arbitrators.');
    } finally {
      setIsActing(false);
    }
  };

  const handleProposeSplit = async (e) => {
    e.preventDefault();
    if (!selectedDispute?.booking?.amountWei) return;
    setActionError('');
    setWorkflowStatus(null);
    let tWei;
    let pWei;
    try {
      tWei = touristSplitAvax.trim() === '0' ? '0' : parseAvaxToWei(touristSplitAvax);
      pWei = providerSplitAvax.trim() === '0' ? '0' : parseAvaxToWei(providerSplitAvax);
    } catch (err) {
      setActionError(err.message);
      return;
    }

    setIsActing(true);
    try {
      const result = await proposeDeadlockAndSync({
        signer,
        chainId,
        bookingRef: selectedDispute.bookingRef,
        onChainBookingId: selectedDispute.onChainBookingId,
        touristAmountWei: tWei,
        providerAmountWei: pWei,
        expectedTotalWei: selectedDispute.booking.amountWei,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') await loadData();
    } catch (err) {
      setActionError(err?.message || 'Failed to propose deadlock settlement.');
    } finally {
      setIsActing(false);
    }
  };

  const handleAcceptSplit = async () => {
    if (!selectedDispute?.deadlockProposal?.active) return;
    setActionError('');
    setWorkflowStatus(null);
    setIsActing(true);
    try {
      const result = await acceptDeadlockAndSync({
        signer,
        chainId,
        bookingRef: selectedDispute.bookingRef,
        onChainBookingId: selectedDispute.onChainBookingId,
        expectedTouristAmountWei: selectedDispute.deadlockProposal.touristAmountWei,
        expectedProviderAmountWei: selectedDispute.deadlockProposal.providerAmountWei,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') await loadData();
    } catch (err) {
      setActionError(err?.message || 'Failed to accept deadlock settlement.');
    } finally {
      setIsActing(false);
    }
  };

  const handleRetrySync = async () => {
    if (!workflowStatus?.bookingRef || !workflowStatus?.txHash) return;
    setIsRetryingSync(true);
    setActionError('');
    try {
      const result = await retryDisputeSync({
        bookingRef: workflowStatus.bookingRef,
        operation: workflowStatus.operation,
        txHash: workflowStatus.txHash,
      });
      setWorkflowStatus(result);
      await loadData();
    } catch (err) {
      setActionError(err?.message || 'Backend sync retry failed.');
    } finally {
      setIsRetryingSync(false);
    }
  };

  const statusText = (() => {
    if (!workflowStatus) return '';
    if (workflowStatus.status === 'confirmed') {
      return `Confirmed! Dispute status is now ${workflowStatus.dispute?.status}.`;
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

  return (
    <TouristLayout
      currentPath={currentPath}
      onNavigate={onNavigate}
      headerTitle="Dispute Center"
    >
      <section className="flex flex-col gap-2">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          Dispute Center
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Fair resolution through transparent 2-of-3 on-chain arbitration.
        </p>
      </section>

      {/* Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col gap-1"
          >
            <span className="font-label text-label-sm text-light-on-surface-variant">
              {card.label}
            </span>
            <span
              className={`font-headline text-headline-md tabular-nums ${
                card.highlight ? 'text-light-primary' : 'text-light-on-surface'
              }`}
            >
              {card.value}
            </span>
          </div>
        ))}
      </section>

      {actionError && (
        <p
          className="rounded border border-light-error/30 bg-pure-white px-4 py-3 font-body text-body-sm text-light-error"
          role="alert"
        >
          {actionError}
        </p>
      )}

      {statusText && (
        <div
          className="rounded border border-light-outline-variant bg-pure-white px-4 py-3 flex flex-col gap-2"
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

      {/* Disputes Table */}
      <section className="rounded-md border border-light-outline-variant bg-pure-white overflow-hidden">
        <div className="px-6 py-4 border-b border-light-outline-variant">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Your Disputes
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Booking Ref
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Reason
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Round
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Votes (Rel / Ref)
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
                    colSpan={6}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    Loading disputes...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-error"
                  >
                    {loadError}
                  </td>
                </tr>
              ) : disputes.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No disputes opened yet.
                  </td>
                </tr>
              ) : (
                disputes.map((d) => (
                  <tr
                    key={d.bookingRef}
                    className={
                      d.bookingRef === selectedDispute?.bookingRef
                        ? 'bg-light-surface-container-low'
                        : ''
                    }
                  >
                    <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                      {d.bookingRef}
                    </td>
                    <td className="px-6 py-4 font-body text-body-sm text-light-on-surface">
                      {d.reason}
                    </td>
                    <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {d.round > 0 ? `Round ${d.round} of 3` : '—'}
                    </td>
                    <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                      {d.releaseVotes} / {d.refundVotes}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container">
                        {d.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedDisputeRef(d.bookingRef)}
                        className="cursor-pointer font-label text-label-sm text-light-primary hover:underline"
                      >
                        Inspect Case
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Selected Dispute Inspector: Evidence, Arbitrators, Replacement, Deadlock Split */}
      {selectedDispute && (
        <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-4">
            <div>
              <span className="font-label text-label-sm text-secondary-40">
                Booking {selectedDispute.bookingRef} • On-Chain #{selectedDispute.onChainBookingId}
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {selectedDispute.reason}
              </h2>
            </div>
            <span className="inline-flex items-center rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container">
              {selectedDispute.status}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-body text-body-sm">
            <div>
              <span className="text-light-on-surface-variant">Round:</span>{' '}
              <span className="text-light-on-surface">
                {selectedDispute.round > 0 ? `${selectedDispute.round} of 3` : 'Pending Sync'}
              </span>
            </div>
            <div>
              <span className="text-light-on-surface-variant">Voting Deadline:</span>{' '}
              <span className="text-light-on-surface">
                {selectedDispute.votingDeadline
                  ? new Date(selectedDispute.votingDeadline).toLocaleString()
                  : '—'}
              </span>
            </div>
            <div>
              <span className="text-light-on-surface-variant">Votes:</span>{' '}
              <span className="text-light-on-surface">
                Release {selectedDispute.releaseVotes} • Refund {selectedDispute.refundVotes}
              </span>
            </div>
          </div>

          {selectedDispute.assignedArbitrators?.length > 0 && (
            <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2">
              <span className="font-label text-label-sm text-light-on-surface">
                Assigned Arbitrator Panel
              </span>
              <div className="flex flex-wrap gap-2">
                {selectedDispute.assignedArbitrators.map((arb) => (
                  <span
                    key={arb}
                    className="rounded border border-light-outline-variant bg-pure-white px-2.5 py-1 font-body text-xs text-light-on-surface tabular-nums"
                  >
                    {formatAddress(arb)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Replace Inactive Arbitrators */}
          {canReplaceArbitrators(selectedDispute) && (
            <div className="rounded border border-soft-gold bg-light-secondary-container p-4 flex flex-wrap items-center justify-between gap-4">
              <p className="font-body text-body-sm text-light-on-secondary-container">
                The 7-day voting window has closed without a 2-of-3 majority. You may trigger a
                replacement round (or transition to Deadlocked after Round 3).
              </p>
              <button
                type="button"
                disabled={isActing}
                onClick={handleReplaceArbitrators}
                className="cursor-pointer rounded bg-light-primary px-4 py-2 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
              >
                {isActing ? 'Processing...' : 'Replace Inactive Arbitrators'}
              </button>
            </div>
          )}

          {/* Deadlock Mutual Settlement */}
          {selectedDispute.status === 'Deadlocked' && (
            <div className="rounded border border-light-primary bg-light-surface p-5 flex flex-col gap-4">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Deadlock Mutual Settlement
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Arbitration reached maximum rounds without a majority. Funds remain locked in
                  escrow unless both tourist and provider agree on an exact split summing to{' '}
                  <strong>
                    {selectedDispute.booking?.amountWei
                      ? `${ethers.formatEther(selectedDispute.booking.amountWei)} AVAX`
                      : 'the escrow amount'}
                  </strong>
                  . Unilateral settlement is not possible.
                </p>
              </div>

              {selectedDispute.deadlockProposal?.active && (
                <div className="rounded border border-light-outline-variant bg-pure-white p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="font-body text-body-sm">
                    <p className="text-light-on-surface">
                      Active Proposal by {formatAddress(selectedDispute.deadlockProposal.proposer)}:
                    </p>
                    <p className="text-light-on-surface-variant tabular-nums">
                      Tourist:{' '}
                      {ethers.formatEther(selectedDispute.deadlockProposal.touristAmountWei)} AVAX
                      • Provider:{' '}
                      {ethers.formatEther(selectedDispute.deadlockProposal.providerAmountWei)} AVAX
                    </p>
                  </div>
                  {account &&
                  account.toLowerCase() !== selectedDispute.deadlockProposal.proposer ? (
                    <button
                      type="button"
                      disabled={isActing}
                      onClick={handleAcceptSplit}
                      className="cursor-pointer rounded bg-light-primary px-4 py-2 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      Accept Exact Split
                    </button>
                  ) : (
                    <span className="font-label text-label-sm text-secondary-40">
                      Awaiting counterparty acceptance
                    </span>
                  )}
                </div>
              )}

              <form
                onSubmit={handleProposeSplit}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
              >
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface">
                    Tourist Amount (AVAX)
                  </label>
                  <input
                    type="text"
                    required
                    value={touristSplitAvax}
                    onChange={(e) => setTouristSplitAvax(e.target.value)}
                    placeholder="0.0"
                    className="rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm tabular-nums"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="font-label text-label-sm text-light-on-surface">
                    Provider Amount (AVAX)
                  </label>
                  <input
                    type="text"
                    required
                    value={providerSplitAvax}
                    onChange={(e) => setProviderSplitAvax(e.target.value)}
                    placeholder="0.0"
                    className="rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isActing}
                  className="cursor-pointer rounded bg-light-primary px-4 py-2.5 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                >
                  Propose Split
                </button>
              </form>
            </div>
          )}

          {/* Off-Chain Supporting Evidence */}
          <div className="flex flex-col gap-3">
            <h3 className="font-title text-title-md text-light-on-surface">
              Supporting Evidence (Off-Chain)
            </h3>
            {selectedDispute.evidenceItems?.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No additional evidence submitted yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {selectedDispute.evidenceItems.map((item, idx) => (
                  <li
                    key={idx}
                    className="rounded border border-light-outline-variant bg-light-surface p-3 font-body text-body-sm"
                  >
                    <span className="font-label text-label-sm uppercase text-secondary-40">
                      {item.role}:
                    </span>{' '}
                    {item.summary}
                    {item.url && (
                      <>
                        {' — '}
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-light-primary hover:underline"
                        >
                          View Attachment
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {['Draft', 'Arbitration'].includes(selectedDispute.status) && (
              <form
                onSubmit={handleSubmitEvidence}
                className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end pt-2"
              >
                <input
                  type="text"
                  required
                  value={newEvSummary}
                  onChange={(e) => setNewEvSummary(e.target.value)}
                  placeholder="Describe evidence or timeline..."
                  className="md:col-span-1 rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm"
                />
                <input
                  type="url"
                  value={newEvUrl}
                  onChange={(e) => setNewEvUrl(e.target.value)}
                  placeholder="Optional evidence URL (https://...)"
                  className="md:col-span-1 rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded border border-light-primary bg-pure-white px-4 py-2 font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                >
                  Add Evidence
                </button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* Raise Dispute Form & Arbitration Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-5">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Raise a Dispute
          </h2>
          {eligibleBookings.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              You have no Funded or InService bookings eligible for a new dispute.
            </p>
          ) : (
            <form onSubmit={handleOpenDispute} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="eligible-booking"
                  className="font-label text-label-sm text-light-on-surface"
                >
                  Select Eligible Booking
                </label>
                <select
                  id="eligible-booking"
                  value={selectedBookingRef}
                  onChange={(e) => setSelectedBookingRef(e.target.value)}
                  className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2.5 font-body text-body-sm text-light-on-surface"
                >
                  {eligibleBookings.map((b) => (
                    <option key={b.bookingRef} value={b.bookingRef}>
                      {b.bookingRef} — {b.service?.title || 'Service'} (
                      {ethers.formatEther(b.amountWei)} AVAX • {b.verifiedOnChainStatus})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="dispute-reason"
                  className="font-label text-label-sm text-light-on-surface"
                >
                  Dispute Reason
                </label>
                <input
                  id="dispute-reason"
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Service not delivered as agreed"
                  className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2.5 font-body text-body-sm"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="dispute-detail"
                  className="font-label text-label-sm text-light-on-surface"
                >
                  Detailed Explanation
                </label>
                <textarea
                  id="dispute-detail"
                  rows={3}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Describe what differed from the agreed booking terms."
                  className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2.5 font-body text-body-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={evidenceSummary}
                  onChange={(e) => setEvidenceSummary(e.target.value)}
                  placeholder="Initial evidence summary (optional)"
                  className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm"
                />
                <input
                  type="url"
                  value={evidenceUrl}
                  onChange={(e) => setEvidenceUrl(e.target.value)}
                  placeholder="Evidence URL (https://...)"
                  className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm"
                />
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-light-outline text-light-primary"
                />
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  I confirm this dispute is accurate and understand submitting records a reason hash
                  on Avalanche Fuji.
                </span>
              </label>

              {!isConnected ? (
                <button
                  type="button"
                  onClick={connectWallet}
                  className="w-full cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary"
                >
                  Connect Wallet
                </button>
              ) : !isCorrectNetwork ? (
                <button
                  type="button"
                  onClick={switchToFuji}
                  className="w-full cursor-pointer rounded border border-soft-gold bg-light-secondary-container px-6 py-3 font-label text-label-lg"
                >
                  Switch to Avalanche Fuji
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isActing}
                  className="w-full cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                >
                  {isActing ? 'Submitting Dispute...' : 'Submit Dispute'}
                </button>
              )}
            </form>
          )}
        </section>

        <aside className="lg:col-span-5 rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            How Arbitration Works
          </h2>
          <ul className="flex flex-col gap-3 font-body text-body-sm text-light-on-surface-variant">
            {ARBITRATION_RULES.map((rule) => (
              <li key={rule.title}>
                • <strong className="text-light-on-surface">{rule.title}</strong> {rule.body}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </TouristLayout>
  );
}
