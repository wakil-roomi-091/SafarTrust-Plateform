import { useCallback, useEffect, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import PendingWithdrawalBanner from '../../components/PendingWithdrawalBanner.jsx';
import { formatAddress } from '../../context/WalletContext.jsx';
import { fetchMyBookings } from '../../services/bookingsApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';

const FILTER_TABS = [
  'All',
  'NotCreated',
  'Created',
  'Accepted',
  'Funded',
  'InService',
  'Released',
  'Cancelled',
  'Expired',
  'Refunded',
];

function BookingStatusPill({ status }) {
  if (status === 'Funded') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-pure-white px-3 py-1 font-label text-label-sm text-light-on-surface whitespace-nowrap">
        Funded
      </span>
    );
  }
  if (status === 'Created' || status === 'Accepted' || status === 'NotCreated') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-light-secondary-container px-3 py-1 font-label text-label-sm text-light-on-secondary-container whitespace-nowrap">
        {status}
      </span>
    );
  }
  if (status === 'Disputed' || status === 'Cancelled' || status === 'Expired') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-light-error px-3 py-1 font-label text-label-sm text-light-on-error whitespace-nowrap">
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-3 py-1 font-label text-label-sm text-light-on-primary-container whitespace-nowrap">
      {status}
    </span>
  );
}

export default function MyBookingsPage({ currentPath, onNavigate }) {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('All');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchMyBookings({ role: 'tourist', limit: 50 });
      setBookings(res.bookings || []);
    } catch (err) {
      setError(err?.message || 'Failed to load your bookings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  useAutoRefresh(loadBookings, { intervalMs: 30000 });

  const summaryCards = useMemo(() => {
    const count = (statuses) =>
      bookings.filter((b) => statuses.includes(b.verifiedOnChainStatus)).length;

    return [
      { label: 'All Bookings', value: String(bookings.length), tone: 'default' },
      {
        label: 'Awaiting Action',
        value: String(count(['NotCreated', 'Created', 'Accepted'])),
        tone: 'default',
      },
      { label: 'Funded', value: String(count(['Funded'])), tone: 'primary' },
      { label: 'In Service', value: String(count(['InService'])), tone: 'primary' },
      {
        label: 'Released',
        value: String(count(['Released'])),
        tone: 'default',
        spanTwoOnMobile: true,
      },
    ];
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    if (activeTab === 'All') return bookings;
    return bookings.filter((b) => b.verifiedOnChainStatus === activeTab);
  }, [activeTab, bookings]);

  return (
    <TouristLayout
      currentPath={currentPath}
      onNavigate={onNavigate}
      headerTitle="My Bookings"
    >
      <section className="flex flex-col gap-2">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          My Bookings
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant">
          Track your on-chain booking agreements and protected AVAX escrow payments.
        </p>
      </section>

      <PendingWithdrawalBanner />

      {/* Summary Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {summaryCards.map((card) => {
          const valueColor =
            card.tone === 'primary'
              ? 'text-light-primary'
              : card.tone === 'error'
                ? 'text-light-error'
                : 'text-light-on-surface';
          return (
            <div
              key={card.label}
              className={`rounded-md border border-light-outline-variant bg-pure-white p-4 flex flex-col gap-1 ${
                card.spanTwoOnMobile ? 'col-span-2 sm:col-span-1' : ''
              }`}
            >
              <span className="font-label text-label-sm text-light-on-surface-variant">
                {card.label}
              </span>
              <span
                className={`font-headline text-headline-md tabular-nums ${valueColor}`}
              >
                {card.value}
              </span>
            </div>
          );
        })}
      </section>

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

      {/* Bookings Table */}
      <section className="rounded-md border border-light-outline-variant bg-pure-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Booking Ref
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Provider
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Service
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Start Date
                </th>
                <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                  Amount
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
                    Loading your bookings...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-error"
                  >
                    {error}
                  </td>
                </tr>
              ) : filteredBookings.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                  >
                    No bookings found in &ldquo;{activeTab}&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredBookings.map((booking) => {
                  const targetPath = `/tourist/booking/${booking.bookingRef}`;
                  return (
                    <tr
                      key={booking.bookingRef}
                      className="hover:bg-light-surface-container-low"
                    >
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                        {booking.bookingRef}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {formatAddress(booking.providerWallet)}
                      </td>
                      <td className="px-6 py-4 font-title text-title-md text-light-on-surface">
                        {booking.service?.title ||
                          booking.termsSnapshot?.serviceTitle ||
                          'Service'}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {new Date(booking.serviceStartTime).toLocaleDateString()}
                      </td>
                      <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                        {ethers.formatEther(booking.amountWei)} AVAX
                      </td>
                      <td className="px-6 py-4">
                        <BookingStatusPill status={booking.verifiedOnChainStatus} />
                      </td>
                      <td className="px-6 py-4 text-right">
                        <a
                          href={targetPath}
                          onClick={(e) => {
                            e.preventDefault();
                            onNavigate(targetPath);
                          }}
                          className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                        >
                          View Booking
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </TouristLayout>
  );
}
