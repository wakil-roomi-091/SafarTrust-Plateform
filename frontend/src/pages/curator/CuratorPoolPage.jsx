import { useCallback, useEffect, useState } from 'react';
import PortalLayout from '../../components/PortalLayout.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import {
  fetchPendingProviderApplications,
  reviewProviderApplication,
} from '../../services/providersApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';
import {
  addArbitrator,
  getArbitratorPool,
  getContractOwner,
  MIN_ARBITRATOR_POOL_SIZE,
  removeArbitrator,
  TX_STATES,
} from '../../services/escrowContract.js';

const CURATOR_NAV_ITEMS = [
  { label: 'Overview', path: '#pool-overview', icon: 'dashboard', isAnchor: true },
  {
    label: 'Pending Providers',
    path: '#pending-providers',
    icon: 'how_to_reg',
    isAnchor: true,
  },
  { label: 'Arbitrator Pool', path: '/curator/arbitrators', icon: 'groups' },
  { label: 'Governance', path: '#governance-note', icon: 'info', isAnchor: true },
];

export default function CuratorPoolPage({ currentPath, onNavigate }) {
  const {
    account,
    chainId,
    signer,
    isConnected,
    isCorrectNetwork,
    connectWallet,
    switchToFuji,
  } = useWallet();

  // Pending provider applications state (Phase 3E)
  const [pendingApps, setPendingApps] = useState([]);
  const [appsLoading, setAppsLoading] = useState(true);
  const [appsError, setAppsError] = useState('');
  const [reviewingWallet, setReviewingWallet] = useState('');
  const [reviewNotice, setReviewNotice] = useState('');

  // On-chain arbitrator pool state (Phase 3H)
  const [pool, setPool] = useState([]);
  const [contractOwner, setContractOwner] = useState('');
  const [poolLoading, setPoolLoading] = useState(true);
  const [poolError, setPoolError] = useState('');

  const [newAddress, setNewAddress] = useState('');
  const [txStatus, setTxStatus] = useState(null);
  const [txError, setTxError] = useState('');
  const [isMutatingPool, setIsMutatingPool] = useState(false);

  const loadPendingApplications = useCallback(async () => {
    setAppsLoading(true);
    setAppsError('');
    try {
      const res = await fetchPendingProviderApplications({ limit: 50 });
      setPendingApps(res.applications || []);
    } catch (err) {
      setAppsError(err?.message || 'Failed to load pending provider applications.');
    } finally {
      setAppsLoading(false);
    }
  }, []);

  const loadOnChainPool = useCallback(async () => {
    setPoolLoading(true);
    setPoolError('');
    try {
      const [ownerAddr, poolAddresses] = await Promise.all([
        getContractOwner(),
        getArbitratorPool(),
      ]);
      setContractOwner(ownerAddr);
      setPool(poolAddresses);
    } catch (err) {
      setPoolError(err?.message || 'Failed to read on-chain arbitrator pool from Fuji.');
    } finally {
      setPoolLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPendingApplications();
    loadOnChainPool();
  }, [loadOnChainPool, loadPendingApplications]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadPendingApplications(), loadOnChainPool()]);
  }, [loadOnChainPool, loadPendingApplications]);

  useAutoRefresh(refreshAll, { intervalMs: 30000 });

  const handleReview = async (walletAddress, decision) => {
    setReviewingWallet(walletAddress);
    setAppsError('');
    setReviewNotice('');
    try {
      await reviewProviderApplication(walletAddress, decision);
      setReviewNotice(
        `Provider ${formatAddress(walletAddress)} has been ${decision}.`
      );
      await loadPendingApplications();
    } catch (err) {
      setAppsError(err?.message || `Failed to ${decision} provider.`);
    } finally {
      setReviewingWallet('');
    }
  };

  const isContractOwner =
    Boolean(account) &&
    Boolean(contractOwner) &&
    account.toLowerCase() === contractOwner.toLowerCase();

  const canRemove = pool.length > MIN_ARBITRATOR_POOL_SIZE;

  const handleAdd = async (e) => {
    e.preventDefault();
    setTxError('');
    setTxStatus(null);
    setIsMutatingPool(true);
    try {
      const res = await addArbitrator({
        signer,
        chainId,
        arbitratorAddress: newAddress.trim(),
        onStateChange: (info) => setTxStatus(info),
      });
      setTxStatus({ state: TX_STATES.CONFIRMED, txHash: res.txHash });
      setNewAddress('');
      await loadOnChainPool();
    } catch (err) {
      setTxError(err?.message || 'Failed to add arbitrator.');
    } finally {
      setIsMutatingPool(false);
    }
  };

  const handleRemove = async (arbitratorAddress) => {
    setTxError('');
    setTxStatus(null);
    setIsMutatingPool(true);
    try {
      const res = await removeArbitrator({
        signer,
        chainId,
        arbitratorAddress,
        currentPoolSize: pool.length,
        onStateChange: (info) => setTxStatus(info),
      });
      setTxStatus({ state: TX_STATES.CONFIRMED, txHash: res.txHash });
      await loadOnChainPool();
    } catch (err) {
      setTxError(err?.message || 'Failed to remove arbitrator.');
    } finally {
      setIsMutatingPool(false);
    }
  };

  const txStatusMessage = (() => {
    if (!txStatus) return '';
    if (txStatus.state === TX_STATES.AWAITING_WALLET) {
      return 'Confirm transaction in MetaMask...';
    }
    if (
      txStatus.state === TX_STATES.SUBMITTED ||
      txStatus.state === TX_STATES.PENDING
    ) {
      return 'Transaction submitted. Waiting for Avalanche Fuji confirmation...';
    }
    if (txStatus.state === TX_STATES.CONFIRMED) {
      return 'Arbitrator pool updated on Avalanche Fuji!';
    }
    return '';
  })();

  return (
    <PortalLayout
      portalLabel="Curator Console"
      footerNote="Operational curator view"
      navItems={CURATOR_NAV_ITEMS}
      headerTitle="Curator Console"
      walletIcon="admin_panel_settings"
      disconnectedLabel="Curator Wallet"
      currentPath={currentPath === '/curator/pool' ? '/curator/arbitrators' : currentPath}
      onNavigate={onNavigate}
    >
      <section id="pool-overview" className="flex flex-col gap-2">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          Curator Console
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Review pending provider applications and manage the on-chain arbitrator pool.
        </p>
      </section>

      {/* Pending Provider Applications (Phase 3E) */}
      <section
        id="pending-providers"
        className="rounded-md border border-light-outline-variant bg-pure-white overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-light-outline-variant flex items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Pending Provider Applications ({pendingApps.length})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Approve or reject provider onboarding requests.
            </p>
          </div>
          <button
            type="button"
            onClick={loadPendingApplications}
            className="cursor-pointer font-label text-label-sm text-light-primary hover:underline"
          >
            Refresh
          </button>
        </div>

        {appsError && (
          <p
            className="mx-6 mt-4 rounded border border-light-error/30 bg-light-surface px-4 py-2.5 font-body text-body-sm text-light-error"
            role="alert"
          >
            {appsError}
          </p>
        )}
        {reviewNotice && (
          <p
            className="mx-6 mt-4 rounded border border-light-outline-variant bg-light-surface-container-low px-4 py-2.5 font-body text-body-sm text-light-on-surface"
            role="status"
          >
            {reviewNotice}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Business Name
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Wallet
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Category
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  City
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Decision
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {appsLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    Loading pending applications...
                  </td>
                </tr>
              ) : pendingApps.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No pending provider applications.
                  </td>
                </tr>
              ) : (
                pendingApps.map((app) => {
                  const busy = reviewingWallet === app.walletAddress;
                  return (
                    <tr key={app.walletAddress}>
                      <td className="px-6 py-4 font-title text-title-md text-light-on-surface">
                        {app.businessName}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {formatAddress(app.walletAddress)}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface">
                        {app.category}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant">
                        {app.location?.city || '—'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReview(app.walletAddress, 'approved')}
                            className="cursor-pointer rounded bg-light-primary px-3 py-1.5 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReview(app.walletAddress, 'rejected')}
                            className="cursor-pointer rounded border border-light-error bg-pure-white px-3 py-1.5 font-label text-label-sm text-light-error hover:bg-light-surface disabled:opacity-60"
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pool Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            On-Chain Pool Size
          </span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
            {poolLoading ? '—' : pool.length}
          </span>
        </div>
        <div className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Minimum Required Pool Size
          </span>
          <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
            {MIN_ARBITRATOR_POOL_SIZE}
          </span>
        </div>
        <div className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Contract Owner (Curator)
          </span>
          <span className="font-title text-title-md text-light-primary tabular-nums truncate">
            {contractOwner ? formatAddress(contractOwner) : '—'}
          </span>
        </div>
      </section>

      {!poolLoading && pool.length < MIN_ARBITRATOR_POOL_SIZE && (
        <section className="rounded-md border border-soft-gold bg-light-secondary-container p-4 text-light-on-secondary-container font-body text-body-sm">
          The on-chain arbitrator pool currently has {pool.length} registered address(es), which is
          below the minimum {MIN_ARBITRATOR_POOL_SIZE} required before removals or full panel
          redundancy. Add genuine arbitrator wallet addresses on Avalanche Fuji.
        </section>
      )}

      {/* Add Arbitrator Form */}
      <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Add Arbitrator (On-Chain)
          </h2>
          {isConnected && !isContractOwner && (
            <span className="font-label text-label-sm text-light-error">
              Connected wallet is not the deployed contract owner
            </span>
          )}
        </div>
        <form
          onSubmit={handleAdd}
          className="flex flex-col sm:flex-row items-stretch sm:items-end gap-4"
        >
          <div className="flex-1 flex flex-col gap-1.5">
            <label
              htmlFor="arb-address"
              className="font-label text-label-sm text-light-on-surface"
            >
              Public Wallet Address
            </label>
            <input
              id="arb-address"
              type="text"
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              placeholder="0x..."
              className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2.5 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
            />
          </div>
          {!isConnected ? (
            <button
              type="button"
              onClick={connectWallet}
              className="cursor-pointer rounded bg-light-primary px-6 py-3 font-label text-label-lg text-light-on-primary shrink-0"
            >
              Connect Wallet
            </button>
          ) : !isCorrectNetwork ? (
            <button
              type="button"
              onClick={switchToFuji}
              className="cursor-pointer rounded border border-soft-gold bg-light-secondary-container px-6 py-3 font-label text-label-lg shrink-0"
            >
              Switch to Fuji
            </button>
          ) : (
            <button
              type="submit"
              disabled={isMutatingPool || !isContractOwner}
              className="inline-flex cursor-pointer items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary hover:bg-primary-20 shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span className="font-label text-label-lg whitespace-nowrap">
                {isMutatingPool ? 'Processing...' : 'Add Arbitrator'}
              </span>
            </button>
          )}
        </form>

        {txError && (
          <p
            className="rounded border border-light-error/30 bg-light-surface px-4 py-2.5 font-body text-body-sm text-light-error"
            role="alert"
          >
            {txError}
          </p>
        )}

        {txStatusMessage && (
          <div
            className="rounded border border-light-outline-variant bg-light-surface-container-low px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
            role="status"
          >
            <span className="font-body text-body-sm text-light-on-surface">
              {txStatusMessage}
            </span>
            {txStatus?.txHash && (
              <a
                href={`https://testnet.snowtrace.io/tx/${txStatus.txHash}`}
                target="_blank"
                rel="noreferrer"
                className="font-label text-label-sm text-light-primary hover:underline"
              >
                View on Snowtrace Fuji
              </a>
            )}
          </div>
        )}
      </section>

      {/* On-Chain Arbitrator Pool Table */}
      <section
        id="pool-table"
        className="rounded-md border border-light-outline-variant bg-pure-white overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            On-Chain Arbitrator Pool ({pool.length})
          </h2>
          <button
            type="button"
            onClick={loadOnChainPool}
            className="cursor-pointer font-label text-label-sm text-light-primary hover:underline"
          >
            Refresh Pool
          </button>
        </div>

        {poolError && (
          <p className="mx-6 mt-4 rounded border border-light-error/30 bg-light-surface px-4 py-2.5 font-body text-body-sm text-light-error">
            {poolError}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Wallet Address
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Pool Status
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {poolLoading ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    Reading arbitrator pool from Avalanche Fuji...
                  </td>
                </tr>
              ) : pool.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No arbitrators are currently registered in the on-chain pool.
                  </td>
                </tr>
              ) : (
                pool.map((arbAddr) => (
                  <tr key={arbAddr}>
                    <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                      {arbAddr}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container">
                        Eligible
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        disabled={isMutatingPool || !isContractOwner || !canRemove}
                        title={
                          !canRemove
                            ? `Removal blocked: minimum pool size of ${MIN_ARBITRATOR_POOL_SIZE} is required`
                            : 'Remove arbitrator from future dispute assignments'
                        }
                        onClick={() => handleRemove(arbAddr)}
                        className="cursor-pointer font-label text-label-sm text-light-error hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-3.5 bg-light-surface-container-low border-t border-light-outline-variant">
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Note: Removing an arbitrator from the eligible pool does not cancel voting rights on a
            dispute panel already assigned to them.
          </p>
        </div>
      </section>

      {/* Governance & Trust Notice */}
      <section
        id="governance-note"
        className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-5 flex items-start gap-3"
      >
        <span
          className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
          aria-hidden="true"
        >
          info
        </span>
        <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
          Arbitrator eligibility is curator-managed by the contract owner, which gives the curator
          centralized influence over pool membership. However, the curator role cannot withdraw
          escrow funds or override arbitration voting outcomes.
        </p>
      </section>
    </PortalLayout>
  );
}
