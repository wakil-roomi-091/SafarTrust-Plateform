import { useCallback, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import PortalLayout from '../../components/PortalLayout.jsx';
import { fetchDisputes } from '../../services/disputesApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';

export const ARBITRATOR_NAV_ITEMS = [
  { label: 'Overview', path: '/arbitrator/dashboard', icon: 'dashboard' },
  {
    label: 'Assigned Disputes',
    path: '/arbitrator/disputes',
    matchPrefix: '/arbitrator/disputes',
    icon: 'gavel',
  },
  {
    label: 'Panel Rules',
    path: '#voting-history',
    icon: 'info',
    isAnchor: true,
  },
];

export default function ArbitratorDashboardPage({ currentPath, onNavigate }) {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadCases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchDisputes({ role: 'arbitrator' });
      setCases(res.disputes || []);
    } catch (err) {
      setError(err?.message || 'Failed to load assigned disputes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  useAutoRefresh(loadCases, { intervalMs: 30000 });

  const summaryCards = useMemo(() => {
    const active = cases.filter((c) => c.status === 'Arbitration').length;
    const resolved = cases.filter((c) =>
      ['Released', 'Refunded', 'DeadlockSettled'].includes(c.status)
    ).length;
    const deadlocked = cases.filter((c) => c.status === 'Deadlocked').length;
    return [
      { label: 'Assigned Cases', value: String(cases.length), highlight: false },
      { label: 'Active Arbitration', value: String(active), highlight: true },
      { label: 'Resolved Cases', value: String(resolved), highlight: false },
      { label: 'Deadlocked', value: String(deadlocked), highlight: false },
    ];
  }, [cases]);

  return (
    <PortalLayout
      portalLabel="Arbitrator Portal"
      footerNote="Curator-assigned pool"
      navItems={ARBITRATOR_NAV_ITEMS}
      headerTitle="Arbitration Dashboard"
      currentPath={currentPath}
      onNavigate={onNavigate}
    >
      <section className="flex flex-col gap-2">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          Arbitration Dashboard
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Review disputes assigned to your wallet and cast fair on-chain votes.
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

      {/* Assigned Cases */}
      <section className="flex flex-col gap-4">
        <h2 className="font-headline text-headline-sm text-light-on-surface">
          Assigned Cases
        </h2>
        {loading ? (
          <div className="rounded-md border border-light-outline-variant bg-pure-white p-6 font-body text-body-sm text-light-on-surface-variant">
            Loading assigned cases...
          </div>
        ) : error ? (
          <div className="rounded-md border border-light-error/30 bg-pure-white p-6 font-body text-body-sm text-light-error">
            {error}
          </div>
        ) : cases.length === 0 ? (
          <div className="rounded-md border border-light-outline-variant bg-pure-white p-6 font-body text-body-sm text-light-on-surface-variant">
            No disputes are currently assigned to your wallet.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {cases.map((c) => {
              const target = `/arbitrator/disputes/${c.bookingRef}`;
              return (
                <article
                  key={c.bookingRef}
                  className="rounded-md border border-light-primary bg-pure-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-6"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-label text-label-sm text-secondary-40 tabular-nums">
                        Booking {c.bookingRef} • On-Chain #{c.onChainBookingId}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-light-secondary-container px-2.5 py-0.5 font-label text-label-sm text-light-on-secondary-container">
                        {c.status}
                      </span>
                    </div>
                    <h3 className="font-title text-title-lg text-light-on-surface">
                      {c.reason}
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-1 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      <span>
                        Escrow:{' '}
                        {c.booking?.amountWei
                          ? `${ethers.formatEther(c.booking.amountWei)} AVAX`
                          : '—'}
                      </span>
                      <span>Round: {c.round} of 3</span>
                      <span>
                        Votes: Release {c.releaseVotes} • Refund {c.refundVotes}
                      </span>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <a
                      href={target}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(target);
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary hover:bg-primary-20"
                    >
                      <span className="font-label text-label-lg whitespace-nowrap">
                        View Case
                      </span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Panel Rule Callout */}
      <section
        id="voting-history"
        className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-5 flex items-start gap-3"
      >
        <span
          className="material-symbols-outlined text-[20px] text-light-primary shrink-0 mt-0.5"
          aria-hidden="true"
        >
          info
        </span>
        <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
          Each dispute is assigned to three arbitrators. A 2-of-3 majority
          (ReleaseToProvider or RefundToTourist) decides the outcome within the 7-day voting
          window.
        </p>
      </section>
    </PortalLayout>
  );
}
