import { useCallback, useEffect, useState } from 'react';
import { ethers } from 'ethers';
import PortalLayout from '../../components/PortalLayout.jsx';
import { ARBITRATOR_NAV_ITEMS } from './ArbitratorDashboardPage.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import { fetchDisputeByRef } from '../../services/disputesApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';
import {
  getDispute,
  hasArbitratorVoted,
  TX_STATES,
} from '../../services/escrowContract.js';
import {
  castVoteAndSync,
  retryDisputeSync,
} from '../../services/disputeWorkflow.js';

const VOTE_OPTIONS = [
  {
    value: 'ReleaseToProvider',
    label: 'Release to Provider',
    description: 'Release full escrowed AVAX to the service provider.',
  },
  {
    value: 'RefundToTourist',
    label: 'Refund to Tourist',
    description: 'Refund full escrowed AVAX back to the tourist.',
  },
];

export default function ArbitratorCasePage({ currentPath, onNavigate }) {
  const { account, chainId, signer, isConnected, isCorrectNetwork, connectWallet, switchToFuji } =
    useWallet();

  const bookingRef = currentPath.startsWith('/arbitrator/disputes/')
    ? currentPath.replace('/arbitrator/disputes/', '')
    : currentPath.startsWith('/arbitrator/cases/')
      ? currentPath.replace('/arbitrator/cases/', '')
      : '';

  const [dispute, setDispute] = useState(null);
  const [onChainDispute, setOnChainDispute] = useState(null);
  const [alreadyVoted, setAlreadyVoted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedVote, setSelectedVote] = useState('');
  const [rationale, setRationale] = useState('');
  const [isActing, setIsActing] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState(null);
  const [actionError, setActionError] = useState('');

  const loadCase = useCallback(async () => {
    if (!bookingRef) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetchDisputeByRef(bookingRef);
      const d = res.dispute;
      setDispute(d);
      if (d?.onChainBookingId) {
        try {
          const live = await getDispute(d.onChainBookingId);
          setOnChainDispute(live);
          if (account && live.round > 0) {
            const voted = await hasArbitratorVoted(
              d.onChainBookingId,
              live.round,
              account
            );
            setAlreadyVoted(voted);
          }
        } catch {
          setOnChainDispute(null);
        }
      }
    } catch (err) {
      setLoadError(err?.message || 'Failed to load dispute case.');
    } finally {
      setLoading(false);
    }
  }, [account, bookingRef]);

  useEffect(() => {
    loadCase();
  }, [loadCase]);

  useAutoRefresh(loadCase, { intervalMs: 30000 });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!dispute) return;
    setActionError('');
    setWorkflowStatus(null);
    if (!selectedVote) {
      setActionError('Please select Release to Provider or Refund to Tourist.');
      return;
    }

    setIsActing(true);
    try {
      const result = await castVoteAndSync({
        signer,
        chainId,
        bookingRef: dispute.bookingRef,
        onChainBookingId: dispute.onChainBookingId,
        voteChoice: selectedVote,
        rationale,
        onStepChange: (info) => setWorkflowStatus(info),
      });
      setWorkflowStatus(result);
      if (result.status === 'confirmed') {
        await loadCase();
      }
    } catch (err) {
      setActionError(err?.message || 'Vote submission failed.');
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
        rationale: workflowStatus.rationale,
      });
      setWorkflowStatus(result);
      await loadCase();
    } catch (err) {
      setActionError(err?.message || 'Backend sync retry failed.');
    } finally {
      setIsRetryingSync(false);
    }
  };

  const round = onChainDispute?.round ?? dispute?.round ?? 0;
  const releaseVotes = onChainDispute?.releaseVotes ?? dispute?.releaseVotes ?? 0;
  const refundVotes = onChainDispute?.refundVotes ?? dispute?.refundVotes ?? 0;
  const deadlineMs = onChainDispute?.votingDeadline
    ? onChainDispute.votingDeadline * 1000
    : dispute?.votingDeadline
      ? new Date(dispute.votingDeadline).getTime()
      : 0;
  const isPastDeadline = deadlineMs > 0 && Date.now() > deadlineMs;
  const canVote =
    dispute?.status === 'Arbitration' && !alreadyVoted && !isPastDeadline;

  const statusText = (() => {
    if (!workflowStatus) return '';
    if (workflowStatus.status === 'confirmed') {
      return `Vote confirmed! Dispute status: ${workflowStatus.dispute?.status}.`;
    }
    if (workflowStatus.status === 'sync_failed') {
      return `Vote recorded on-chain (${formatAddress(workflowStatus.txHash)}), but backend sync failed: ${workflowStatus.syncError}`;
    }
    if (workflowStatus.txState === TX_STATES.AWAITING_WALLET) {
      return 'Confirm vote transaction in MetaMask...';
    }
    if (
      workflowStatus.txState === TX_STATES.SUBMITTED ||
      workflowStatus.txState === TX_STATES.PENDING
    ) {
      return 'Vote submitted. Waiting for Avalanche Fuji confirmation...';
    }
    return workflowStatus.message || 'Processing...';
  })();

  return (
    <PortalLayout
      portalLabel="Arbitrator Portal"
      footerNote="Curator-assigned pool"
      navItems={ARBITRATOR_NAV_ITEMS}
      headerTitle={bookingRef ? `Case ${bookingRef}` : 'Arbitration Case'}
      currentPath="/arbitrator/disputes"
      onNavigate={onNavigate}
    >
      <a
        href="/arbitrator/dashboard"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/arbitrator/dashboard');
        }}
        className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline self-start"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          arrow_back
        </span>
        <span>Back to Arbitration Dashboard</span>
      </a>

      {loading ? (
        <section className="rounded-md border border-light-outline-variant bg-pure-white p-8 font-body text-body-md text-light-on-surface-variant">
          Loading case details...
        </section>
      ) : loadError || !dispute ? (
        <section className="rounded-md border border-light-error/30 bg-pure-white p-8 font-body text-body-md text-light-error">
          {loadError || 'Select an assigned dispute from the Arbitration Dashboard.'}
        </section>
      ) : (
        <>
          {/* Case Overview */}
          <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant pb-4">
              <div className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-secondary-40 tabular-nums">
                  Booking {dispute.bookingRef} • On-Chain #{dispute.onChainBookingId} •{' '}
                  {dispute.status}
                </span>
                <h1 className="font-headline text-headline-md text-light-on-surface">
                  {dispute.reason}
                </h1>
              </div>
              <span className="font-headline text-headline-md text-light-primary tabular-nums">
                {dispute.booking?.amountWei
                  ? `${ethers.formatEther(dispute.booking.amountWei)} AVAX`
                  : '—'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 font-body text-body-sm">
              <div>
                <span className="text-light-on-surface-variant">Tourist:</span>{' '}
                <span className="text-light-on-surface tabular-nums">
                  {formatAddress(dispute.touristWallet)}
                </span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">Provider:</span>{' '}
                <span className="text-light-on-surface tabular-nums">
                  {formatAddress(dispute.providerWallet)}
                </span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">Round:</span>{' '}
                <span className="text-light-on-surface tabular-nums">
                  Round {round} of 3
                </span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">Voting Deadline:</span>{' '}
                <span className="text-light-on-surface tabular-nums">
                  {deadlineMs > 0 ? new Date(deadlineMs).toLocaleString() : '—'}
                </span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">Release Votes:</span>{' '}
                <span className="text-light-on-surface tabular-nums">{releaseVotes} / 2</span>
              </div>
              <div>
                <span className="text-light-on-surface-variant">Refund Votes:</span>{' '}
                <span className="text-light-on-surface tabular-nums">{refundVotes} / 2</span>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Evidence & Explanations */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-2">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Dispute Explanation
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                  {dispute.explanation || 'No additional narrative provided.'}
                </p>
                <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-1 mt-2">
                  <span className="font-label text-label-sm text-light-on-surface">
                    On-Chain Reason Hash
                  </span>
                  <span className="font-body text-xs text-light-on-surface-variant tabular-nums truncate">
                    {dispute.reasonHash}
                  </span>
                </div>
              </section>

              <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Supporting Evidence
                  </h2>
                  <span className="font-label text-label-sm text-secondary-40">
                    Off-Chain Content
                  </span>
                </div>
                {dispute.evidenceItems?.length === 0 ? (
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    No evidence attachments submitted.
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {dispute.evidenceItems.map((ev, idx) => (
                      <li
                        key={idx}
                        className="rounded border border-light-outline-variant bg-light-surface p-3 font-body text-body-sm"
                      >
                        <strong className="uppercase">{ev.role}:</strong> {ev.summary}
                        {ev.url && (
                          <>
                            {' — '}
                            <a
                              href={ev.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-light-primary hover:underline"
                            >
                              Open Link
                            </a>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Right: Voting Panel */}
            <aside className="lg:col-span-5 rounded-md border border-light-primary bg-pure-white p-6 flex flex-col gap-5">
              <div className="flex flex-col gap-1 border-b border-light-outline-variant pb-4">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Arbitrator Vote
                </h2>
                <span className="font-body text-body-sm text-light-on-surface-variant">
                  {alreadyVoted
                    ? 'You have already voted in this round.'
                    : isPastDeadline
                      ? 'Voting window has closed for this round.'
                      : dispute.status !== 'Arbitration'
                        ? `Dispute is ${dispute.status}.`
                        : 'Select Release to Provider or Refund to Tourist.'}
                </span>
              </div>

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2.5">
                  {VOTE_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className="rounded border border-light-outline-variant bg-light-surface p-3.5 flex items-start gap-3 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="vote"
                        value={option.value}
                        disabled={!canVote}
                        checked={selectedVote === option.value}
                        onChange={(e) => setSelectedVote(e.target.value)}
                        className="mt-1 h-4 w-4 text-light-primary border-light-outline"
                      />
                      <div className="flex flex-col">
                        <span className="font-title text-title-md text-light-on-surface">
                          {option.label}
                        </span>
                        <span className="font-body text-xs text-light-on-surface-variant">
                          {option.description}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="vote-rationale"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Decision Rationale (Off-Chain)
                  </label>
                  <textarea
                    id="vote-rationale"
                    rows={3}
                    disabled={!canVote}
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    placeholder="Summarize reasoning based on the agreement and evidence."
                    className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm"
                  />
                </div>

                {actionError && (
                  <p
                    className="rounded border border-light-error/30 bg-light-surface px-3.5 py-2.5 font-body text-body-sm text-light-error"
                    role="alert"
                  >
                    {actionError}
                  </p>
                )}

                {statusText && (
                  <div
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 flex flex-col gap-2"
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
                    disabled={!canVote || isActing}
                    className="w-full cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isActing ? 'Submitting Vote...' : 'Submit Vote'}
                  </button>
                )}
              </form>
            </aside>
          </div>
        </>
      )}
    </PortalLayout>
  );
}
