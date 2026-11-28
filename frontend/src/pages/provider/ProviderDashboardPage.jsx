import { useCallback, useEffect, useState } from 'react';
import PortalLayout from '../../components/PortalLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  applyAsProvider,
  fetchMyProviderProfile,
} from '../../services/providersApi.js';
import {
  createService,
  fetchMyServices,
  updateService,
  updateServiceStatus,
} from '../../services/servicesApi.js';
import { fetchMyBookings } from '../../services/bookingsApi.js';
import { fetchProviderReviews } from '../../services/reviewsApi.js';

export const PROVIDER_NAV_ITEMS = [
  { label: 'Overview', path: '/provider/dashboard', icon: 'dashboard' },
  { label: 'Booking Requests', path: '/provider/bookings', icon: 'inbox' },
  { label: 'My Bookings', path: '/provider/bookings', icon: 'receipt_long' },
  {
    label: 'My Services',
    path: '#my-services',
    icon: 'storefront',
    isAnchor: true,
  },
  {
    label: 'Protection Guide',
    path: '#provider-protection',
    icon: 'verified_user',
    isAnchor: true,
  },
];

const CATEGORY_OPTIONS = [
  { value: 'hotel', label: 'Hotel' },
  { value: 'tour_guide', label: 'Tour Guide' },
  { value: 'transport', label: 'Transport' },
];

const CURRENCY_OPTIONS = ['AVAX', 'PKR', 'USD'];

const EMPTY_SERVICE_FORM = {
  title: '',
  description: '',
  category: 'hotel',
  price: '',
  currency: 'AVAX',
  city: '',
  area: '',
  address: '',
  imageUrl: '',
};

export default function ProviderDashboardPage({ currentPath, onNavigate }) {
  const { hasRole, refreshAuth } = useAuth();

  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');

  // Onboarding application form state
  const [businessName, setBusinessName] = useState('');
  const [appCategory, setAppCategory] = useState('hotel');
  const [appDescription, setAppDescription] = useState('');
  const [appCity, setAppCity] = useState('');
  const [appArea, setAppArea] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appPhone, setAppPhone] = useState('');
  const [applying, setApplying] = useState(false);
  const [applyNotice, setApplyNotice] = useState('');

  // Approved provider state
  const [services, setServices] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [verifiedReviews, setVerifiedReviews] = useState({
    averageRating: 0,
    totalReviews: 0,
    reviews: [],
  });
  const [serviceForm, setServiceForm] = useState(EMPTY_SERVICE_FORM);
  const [editingServiceId, setEditingServiceId] = useState('');
  const [savingService, setSavingService] = useState(false);
  const [serviceNotice, setServiceNotice] = useState('');
  const [serviceError, setServiceError] = useState('');

  const loadDashboardData = useCallback(async () => {
    setProfileLoading(true);
    setProfileError('');
    try {
      const res = await fetchMyProviderProfile();
      const nextProfile = res.profile || null;
      setProfile(nextProfile);

      if (nextProfile) {
        setBusinessName(nextProfile.businessName || '');
        setAppCategory(nextProfile.category || 'hotel');
        setAppDescription(nextProfile.description || '');
        setAppCity(nextProfile.location?.city || '');
        setAppArea(nextProfile.location?.area || '');
        setAppEmail(nextProfile.contact?.email || '');
        setAppPhone(nextProfile.contact?.phone || '');
      }

      if (nextProfile?.approvalStatus === 'approved') {
        if (!hasRole('provider')) {
          await refreshAuth();
        }
        const [svcRes, bkRes, revRes] = await Promise.all([
          fetchMyServices({ limit: 50 }).catch(() => ({ services: [] })),
          fetchMyBookings({ role: 'provider', limit: 50 }).catch(() => ({
            bookings: [],
          })),
          fetchProviderReviews(nextProfile.walletAddress).catch(() => ({
            averageRating: 0,
            totalReviews: 0,
            reviews: [],
          })),
        ]);
        setServices(svcRes.services || []);
        setBookings(bkRes.bookings || []);
        setVerifiedReviews(revRes);
      }
    } catch (err) {
      setProfileError(err?.message || 'Failed to load provider profile.');
    } finally {
      setProfileLoading(false);
    }
  }, [hasRole, refreshAuth]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    setApplying(true);
    setApplyNotice('');
    setProfileError('');
    try {
      const res = await applyAsProvider({
        businessName,
        category: appCategory,
        description: appDescription,
        location: { city: appCity, area: appArea },
        contact: { email: appEmail, phone: appPhone },
      });
      setProfile(res.provider);
      setApplyNotice('Provider application submitted and is pending curator review.');
    } catch (err) {
      setProfileError(err?.message || 'Failed to submit application.');
    } finally {
      setApplying(false);
    }
  };

  const handleServiceSubmit = async (e) => {
    e.preventDefault();
    setSavingService(true);
    setServiceError('');
    setServiceNotice('');

    const payload = {
      title: serviceForm.title,
      description: serviceForm.description,
      category: serviceForm.category,
      price: Number(serviceForm.price),
      currency: serviceForm.currency,
      location: {
        city: serviceForm.city,
        area: serviceForm.area,
        address: serviceForm.address,
      },
      images: serviceForm.imageUrl.trim() ? [serviceForm.imageUrl.trim()] : [],
    };

    try {
      if (editingServiceId) {
        await updateService(editingServiceId, payload);
        setServiceNotice('Service updated successfully.');
      } else {
        await createService(payload);
        setServiceNotice('Service published successfully.');
      }
      setServiceForm(EMPTY_SERVICE_FORM);
      setEditingServiceId('');
      await loadDashboardData();
    } catch (err) {
      setServiceError(err?.message || 'Failed to save service.');
    } finally {
      setSavingService(false);
    }
  };

  const handleStartEdit = (svc) => {
    setEditingServiceId(svc._id);
    setServiceForm({
      title: svc.title || '',
      description: svc.description || '',
      category: svc.category || 'hotel',
      price: String(svc.price ?? ''),
      currency: svc.currency || 'AVAX',
      city: svc.location?.city || '',
      area: svc.location?.area || '',
      address: svc.location?.address || '',
      imageUrl: svc.images?.[0] || '',
    });
    setServiceNotice('');
    setServiceError('');
  };

  const handleToggleStatus = async (svc) => {
    setServiceError('');
    setServiceNotice('');
    try {
      await updateServiceStatus(svc._id, !svc.isActive);
      setServiceNotice(
        `Service "${svc.title}" is now ${!svc.isActive ? 'Active' : 'Inactive'}.`
      );
      await loadDashboardData();
    } catch (err) {
      setServiceError(err?.message || 'Failed to update service status.');
    }
  };

  const isApproved = profile?.approvalStatus === 'approved';
  const isPending = profile?.approvalStatus === 'pending';
  const isRejected = profile?.approvalStatus === 'rejected';

  const summaryCards = [
    {
      label: 'Published Services',
      value: String(services.filter((s) => s.isActive).length),
      highlight: true,
    },
    { label: 'Total Services', value: String(services.length), highlight: false },
    {
      label: 'Pending Requests',
      value: String(
        bookings.filter((b) => b.verifiedOnChainStatus === 'Created').length
      ),
      highlight: false,
    },
    {
      label: 'Released Bookings',
      value: String(
        bookings.filter((b) => b.verifiedOnChainStatus === 'Released').length
      ),
      highlight: false,
    },
  ];

  return (
    <PortalLayout
      portalLabel="Provider Portal"
      navItems={PROVIDER_NAV_ITEMS}
      headerTitle="Provider Overview"
      currentPath={currentPath}
      onNavigate={onNavigate}
    >
      {/* Welcome Section */}
      <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-2">
        <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
          Service Provider Portal
        </span>
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          Manage your services with confidence.
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant max-w-2xl">
          Apply with your authenticated wallet, publish AVAX-eligible services once approved, and
          manage escrow bookings.
        </p>
      </section>

      {profileLoading ? (
        <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 font-body text-body-sm text-light-on-surface-variant">
          Loading provider profile...
        </section>
      ) : (
        <>
          {/* Onboarding / Approval Status Banner */}
          {(!isApproved || profile) && (
            <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    {profile ? profile.businessName : 'Provider Onboarding Application'}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {isApproved
                      ? `Approved provider in ${profile.location?.city || 'SafarTrust'} (${profile.category}).`
                      : isPending
                        ? 'Your application is pending curator approval. You will be able to publish services once approved.'
                        : isRejected
                          ? 'Your previous application was rejected. Update your business details below to reapply.'
                          : 'Submit your business details to apply for an approved SafarTrust provider profile.'}
                  </p>
                </div>
                {profile && (
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 font-label text-label-sm uppercase ${
                      isApproved
                        ? 'bg-light-primary-container text-light-on-primary-container'
                        : isRejected
                          ? 'bg-light-error text-light-on-error'
                          : 'bg-light-secondary-container text-light-on-secondary-container'
                    }`}
                  >
                    {profile.approvalStatus}
                  </span>
                )}
              </div>

              {profileError && (
                <p
                  className="rounded border border-light-error/30 bg-light-surface px-3.5 py-2.5 font-body text-body-sm text-light-error"
                  role="alert"
                >
                  {profileError}
                </p>
              )}

              {applyNotice && (
                <p
                  className="rounded border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 font-body text-body-sm text-light-on-surface"
                  role="status"
                >
                  {applyNotice}
                </p>
              )}

              {/* Show existing profile details when pending */}
              {isPending && (
                <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 font-body text-body-sm">
                  <div>
                    <span className="text-light-on-surface-variant">Category:</span>{' '}
                    <span className="text-light-on-surface">{profile.category}</span>
                  </div>
                  <div>
                    <span className="text-light-on-surface-variant">City:</span>{' '}
                    <span className="text-light-on-surface">
                      {profile.location?.city || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-light-on-surface-variant">Submitted:</span>{' '}
                    <span className="text-light-on-surface">
                      {new Date(profile.submittedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              )}

              {/* Application / Reapplication form when not approved & not pending */}
              {(!profile || isRejected) && (
                <form onSubmit={handleApplySubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="provider-business-name"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Business Name
                    </label>
                    <input
                      id="provider-business-name"
                      type="text"
                      required
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g., Hunza Valley Lodge"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="provider-category"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Category
                    </label>
                    <select
                      id="provider-category"
                      value={appCategory}
                      onChange={(e) => setAppCategory(e.target.value)}
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="provider-city"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      City
                    </label>
                    <input
                      id="provider-city"
                      type="text"
                      value={appCity}
                      onChange={(e) => setAppCity(e.target.value)}
                      placeholder="e.g., Hunza"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="provider-area"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Area
                    </label>
                    <input
                      id="provider-area"
                      type="text"
                      value={appArea}
                      onChange={(e) => setAppArea(e.target.value)}
                      placeholder="e.g., Karimabad"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="provider-email"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Contact Email (Optional)
                    </label>
                    <input
                      id="provider-email"
                      type="email"
                      value={appEmail}
                      onChange={(e) => setAppEmail(e.target.value)}
                      placeholder="contact@example.com"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="provider-phone"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Contact Phone (Optional)
                    </label>
                    <input
                      id="provider-phone"
                      type="text"
                      value={appPhone}
                      onChange={(e) => setAppPhone(e.target.value)}
                      placeholder="+92..."
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="md:col-span-2 flex flex-col gap-1">
                    <label
                      htmlFor="provider-desc"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Business Description
                    </label>
                    <textarea
                      id="provider-desc"
                      rows={2}
                      value={appDescription}
                      onChange={(e) => setAppDescription(e.target.value)}
                      placeholder="Describe your hospitality, guide, or transport services."
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={applying}
                      className="cursor-pointer rounded bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      {applying
                        ? 'Submitting...'
                        : isRejected
                          ? 'Reapply as Provider'
                          : 'Submit Application'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* Approved Provider Sections */}
          {isApproved && (
            <>
              {/* Summary Cards */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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

              {/* My Services Management */}
              <section
                id="my-services"
                className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant pb-4">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      {editingServiceId ? 'Edit Service' : 'Publish & Manage Services'}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Only active AVAX-priced services are eligible for on-chain booking in this MVP.
                    </p>
                  </div>
                  {editingServiceId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingServiceId('');
                        setServiceForm(EMPTY_SERVICE_FORM);
                      }}
                      className="cursor-pointer font-label text-label-sm text-light-primary hover:underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <form
                  onSubmit={handleServiceSubmit}
                  className="grid grid-cols-1 md:grid-cols-2 gap-4"
                >
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="svc-title"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Service Title
                    </label>
                    <input
                      id="svc-title"
                      type="text"
                      required
                      value={serviceForm.title}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, title: e.target.value }))
                      }
                      placeholder="e.g., Rakaposhi View Suite"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="svc-category"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Category
                    </label>
                    <select
                      id="svc-category"
                      value={serviceForm.category}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, category: e.target.value }))
                      }
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="svc-price"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Price
                    </label>
                    <input
                      id="svc-price"
                      type="number"
                      step="any"
                      min="0.0001"
                      required
                      value={serviceForm.price}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, price: e.target.value }))
                      }
                      placeholder="2.5"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="svc-currency"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Currency
                    </label>
                    <select
                      id="svc-currency"
                      value={serviceForm.currency}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, currency: e.target.value }))
                      }
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    >
                      {CURRENCY_OPTIONS.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="svc-city"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      City
                    </label>
                    <input
                      id="svc-city"
                      type="text"
                      required
                      value={serviceForm.city}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, city: e.target.value }))
                      }
                      placeholder="Hunza"
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="svc-image"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Image URL (Optional)
                    </label>
                    <input
                      id="svc-image"
                      type="url"
                      value={serviceForm.imageUrl}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, imageUrl: e.target.value }))
                      }
                      placeholder="https://..."
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="md:col-span-2 flex flex-col gap-1">
                    <label
                      htmlFor="svc-desc"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Service Description (min 10 characters)
                    </label>
                    <textarea
                      id="svc-desc"
                      rows={2}
                      required
                      value={serviceForm.description}
                      onChange={(e) =>
                        setServiceForm((p) => ({ ...p, description: e.target.value }))
                      }
                      placeholder="Describe what is included, duration, and pickup details."
                      className="rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>

                  {serviceError && (
                    <p
                      className="md:col-span-2 rounded border border-light-error/30 bg-light-surface px-3.5 py-2.5 font-body text-body-sm text-light-error"
                      role="alert"
                    >
                      {serviceError}
                    </p>
                  )}
                  {serviceNotice && (
                    <p
                      className="md:col-span-2 rounded border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 font-body text-body-sm text-light-on-surface"
                      role="status"
                    >
                      {serviceNotice}
                    </p>
                  )}

                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingService}
                      className="cursor-pointer rounded bg-light-primary px-6 py-2.5 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                    >
                      {savingService
                        ? 'Saving...'
                        : editingServiceId
                          ? 'Update Service'
                          : 'Publish Service'}
                    </button>
                  </div>
                </form>

                {/* Provider's Own Services List */}
                <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-3">
                  <h3 className="font-title text-title-md text-light-on-surface">
                    Your Services ({services.length})
                  </h3>
                  {services.length === 0 ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      You have not published any services yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {services.map((svc) => (
                        <article
                          key={svc._id}
                          className="rounded border border-light-outline-variant bg-light-surface p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-label text-label-sm uppercase text-secondary-40">
                                {svc.category} • {svc.location?.city}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-sm ${
                                  svc.isActive
                                    ? 'bg-light-primary-container text-light-on-primary-container'
                                    : 'bg-light-secondary-container text-light-on-secondary-container'
                                }`}
                              >
                                {svc.isActive ? 'Active' : 'Inactive'}
                              </span>
                            </div>
                            <h4 className="font-title text-title-md text-light-on-surface">
                              {svc.title}
                            </h4>
                            <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                              {svc.description}
                            </p>
                          </div>
                          <div className="pt-2 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                            <span className="font-title text-title-md text-light-primary tabular-nums">
                              {svc.price} {svc.currency}
                            </span>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => handleStartEdit(svc)}
                                className="cursor-pointer font-label text-label-sm text-light-primary hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(svc)}
                                className="cursor-pointer font-label text-label-sm text-light-on-surface-variant hover:text-light-primary"
                              >
                                {svc.isActive ? 'Deactivate' : 'Activate'}
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          {/* Verified Booking Reviews */}
          {isApproved && (
            <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Verified Reviews ({verifiedReviews.totalReviews})
                </h2>
                <span className="font-label text-label-md text-light-primary">
                  {verifiedReviews.totalReviews > 0
                    ? `Average Rating: ★ ${verifiedReviews.averageRating} / 5`
                    : 'No verified reviews yet'}
                </span>
              </div>
              {verifiedReviews.reviews?.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {verifiedReviews.reviews.map((rev) => (
                    <article
                      key={rev.bookingRef}
                      className="rounded border border-light-outline-variant bg-light-surface p-4 flex flex-col gap-1"
                    >
                      <span className="font-title text-title-md text-light-on-surface">
                        {rev.title} ({rev.rating}/5)
                      </span>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {rev.comment}
                      </p>
                      <span className="font-body text-xs text-light-on-surface-variant">
                        Booking {rev.bookingRef}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* How Provider Protection Works */}
          <section
            id="provider-protection"
            className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-3"
          >
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              How Provider Protection Works
            </h2>
            <ol className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant">
              <li>1. Apply with your wallet and get approved by a curator.</li>
              <li>2. Publish AVAX-priced services for tourists to book on-chain.</li>
              <li>3. Accept booking requests before tourists deposit AVAX into escrow.</li>
              <li>4. Start service and confirm completion via MetaMask.</li>
              <li>5. Receive funds once both parties confirm completion or arbitration settles.</li>
            </ol>
          </section>
        </>
      )}
    </PortalLayout>
  );
}
