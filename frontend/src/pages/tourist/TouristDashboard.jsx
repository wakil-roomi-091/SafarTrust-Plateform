import { useCallback, useState, useEffect } from 'react';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import WelcomeBanner from '../../components/tourist/WelcomeBanner.jsx';
import BookingSummaryCards from '../../components/tourist/BookingSummaryCards.jsx';
import RecentBookings from '../../components/tourist/RecentBookings.jsx';
import ProtectionGuide from '../../components/tourist/ProtectionGuide.jsx';
import WalletStatusCard from '../../components/tourist/WalletStatusCard.jsx';
import PendingWithdrawalBanner from '../../components/PendingWithdrawalBanner.jsx';
import { fetchMyBookings } from '../../services/bookingsApi.js';
import { fetchDisputes } from '../../services/disputesApi.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';

export default function TouristDashboard({ currentPath, onNavigate }) {
  const [bookings, setBookings] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setError('');
    try {
      const [bkRes, dispRes] = await Promise.all([
        fetchMyBookings({ role: 'tourist', limit: 50 }),
        fetchDisputes({ role: 'participant' }),
      ]);
      setBookings(bkRes.bookings || []);
      setDisputes(dispRes.disputes || []);
    } catch (err) {
      setError(err?.message || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useAutoRefresh(loadDashboard, { intervalMs: 30000 });

  return (
    <TouristLayout currentPath={currentPath} onNavigate={onNavigate}>
      <WelcomeBanner onNavigate={onNavigate} />
      <PendingWithdrawalBanner />
      <BookingSummaryCards
        bookings={bookings}
        disputes={disputes}
        loading={loading}
      />
      <RecentBookings
        bookings={bookings}
        loading={loading}
        error={error}
        onNavigate={onNavigate}
      />
      <div
        id="protection-guide"
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
      >
        <ProtectionGuide />
        <WalletStatusCard />
      </div>
    </TouristLayout>
  );
}
