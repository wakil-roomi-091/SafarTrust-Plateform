import { useEffect, useMemo, useState } from 'react';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import { useWallet, formatAddress } from '../../context/WalletContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { fetchPublicServices } from '../../services/bookingsApi.js';
import { parseAvaxToWei, TX_STATES } from '../../services/escrowContract.js';
import {
  createAndSyncBooking,
  retryBookingSync,
} from '../../services/bookingWorkflow.js';

const CATEGORY_META = {
  hotels: {
    backendCategory: 'hotel',
    categoryLabel: 'Hotels',
    fallbackTitle: 'Mountain Lodge & Stays',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrChhUy1sv1tKYXnxNztjmsPMiOMkHTTcFaz-7bbMRe41Vf_mijxeJ_TwMlQHNycJ4mb5bx60cG_WRJFqJR5_YwyI5ZmQPpP-h_OMhm1IwH7ydskEf4h3yZzin_Fnpg4p0-YrUzsDObqqXp0TMzz_cBvil2Gdnk5PSvqN_nx2XXMZFtIGCk8ydyQapxu1r34IJLOM-XiE9lR9cnXyd-8Gyh0UzFMyrFfB9d5eNQFe6pdrB9rqrlB2dTv9nh2c8c',
    alt: 'Boutique stone and cedar mountain lodge overlooking Hunza Valley',
  },
  guides: {
    backendCategory: 'tour_guide',
    categoryLabel: 'Local Tour Guides',
    fallbackTitle: 'Guided Mountain Treks',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrCuPgQRM8F4Z9ilPQpkYrC4g0EYAeNvcTsfC7j64PY57sdfhalAjsq1_hfcccC4pC9yEDYfOYO1hTmpcdvrD5ZxcjM5BMz7OeuXtXY13yMZlMqj3DnwPmlNgoFDz-yhd9SkLc-_6Nf4q8p6x0x-qKY8EUgcyITgRKBLVOMA9PGaj0-w9XXhasX8-evTxA4akAW1gKUcKlJiw_y9HO-ypzfpt8o77pWFXv0Rbqy7bqm_SWUGoF1TysS51nV0qg_gymB1',
    alt: 'Local mountain guide leading travelers in Karakoram',
  },
  transport: {
    backendCategory: 'transport',
    categoryLabel: 'Jeep & Transport',
    fallbackTitle: 'Mountain 4x4 Transport',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAr6hPeCIs5ohxm26gOOTj7-tH75fbDZ8khowS38y-MMJpaLwsq3fwqoixM9-0Kn3wvAxT6ubRZyqu1-2uXLqOtlr-fN-2JE57Qln8uM-EpDtC_VbsCONxpYL9_Li9xH3BHS6nFKdNpTZPNdHvp7_8sYfwInsHUDTXt-iWrDvOMYI9nq72q1gnXyM-zZybM7PlbYpbXAG1ck5FvZTyGHhjv5do41mOFRIpDs7zhtcQ04Wgk2bZUAJQ-EM8d',
    alt: '4x4 Expedition Jeep Operator in Hunza Valley',
  },
};

function toLocalDateInput(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export default function BookingCreationPage({ currentPath, onNavigate }) {
  const categoryKey = currentPath.startsWith('/tourist/book/')
    ? currentPath.replace('/tourist/book/', '')
    : 'transport';
  const meta = CATEGORY_META[categoryKey] || CATEGORY_META.transport;

  const {
    account,
    chainId,
    signer,
    isConnected,
    isCorrectNetwork,
    connectWallet,
    switchToFuji,
  } = useWallet();
  const { isAuthenticated, isSigningIn, signIn } = useAuth();

  const [services, setServices] = useState([]);
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [servicesLoading, setServicesLoading] = useState(true);
  const [servicesError, setServicesError] = useState('');

  const [startDate, setStartDate] = useState(() => toLocalDateInput(3));
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState(() => toLocalDateInput(4));
  const [endTime, setEndTime] = useState('17:00');
  const [cutoffDate, setCutoffDate] = useState(() => toLocalDateInput(2));
  const [cutoffTime, setCutoffTime] = useState('09:00');
  const [avaxAmount, setAvaxAmount] = useState('');
  const [bookingNotes, setBookingNotes] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [workflowStatus, setWorkflowStatus] = useState(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    setServicesLoading(true);
    setServicesError('');
    fetchPublicServices({ category: meta.backendCategory, limit: 50 })
      .then((res) => {
        if (!active) return;
        const avaxOnly = (res.services || []).filter(
          (svc) => svc.currency === 'AVAX'
        );
        setServices(avaxOnly);
        if (avaxOnly.length > 0) {
          setSelectedServiceId(avaxOnly[0]._id);
          setAvaxAmount(String(avaxOnly[0].price));
        } else {
          setSelectedServiceId('');
          setAvaxAmount('');
        }
      })
      .catch((err) => {
        if (!active) return;
        setServicesError(err?.message || 'Failed to load published services.');
      })
      .finally(() => {
        if (active) setServicesLoading(false);
      });

    return () => {
      active = false;
    };
  }, [meta.backendCategory]);

  const selectedService = useMemo(
    () => services.find((s) => s._id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const handleServiceChange = (id) => {
    setSelectedServiceId(id);
    const svc = services.find((s) => s._id === id);
    if (svc) {
      setAvaxAmount(String(svc.price));
    }
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setWorkflowStatus(null);

    if (!selectedService) {
      setFormError('Select an active AVAX-priced service to book.');
      return;
    }
    if (!agreedToTerms) {
      setFormError(
        'Please confirm that you understand funded booking terms are immutable.'
      );
      return;
    }
    if (!isConnected || !signer) {
      setFormError('Connect your MetaMask wallet before submitting a booking.');
      return;
    }
    if (!isCorrectNetwork) {
      setFormError('Switch your MetaMask network to Avalanche Fuji (Chain 43113).');
      return;
    }
    if (!isAuthenticated) {
      setFormError('Sign in with MetaMask before creating a booking.');
      return;
    }
    if (
      account &&
      selectedService.providerWallet &&
      account.toLowerCase() === selectedService.providerWallet.toLowerCase()
    ) {
      setFormError('You cannot book your own service.');
      return;
    }

    let amountWei;
    try {
      amountWei = parseAvaxToWei(avaxAmount);
    } catch (amountErr) {
      setFormError(amountErr.message);
      return;
    }

    const startIso = new Date(`${startDate}T${startTime}:00`).toISOString();
    const endIso = new Date(`${endDate}T${endTime}:00`).toISOString();
    const cutoffIso = new Date(`${cutoffDate}T${cutoffTime}:00`).toISOString();

    setIsSubmitting(true);
    try {
      const result = await createAndSyncBooking({
        signer,
        chainId,
        bookingPayload: {
          serviceId: selectedService._id,
          amountWei,
          serviceStartTime: startIso,
          serviceEndTime: endIso,
          cancellationCutoffTime: cutoffIso,
          notes: bookingNotes,
        },
        onStepChange: (info) => {
          setWorkflowStatus(info);
        },
      });
      setWorkflowStatus(result);
    } catch (err) {
      setFormError(err?.message || 'Booking transaction failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetrySync = async () => {
    if (!workflowStatus?.bookingRef || !workflowStatus?.txHash) return;
    setIsRetryingSync(true);
    setFormError('');
    try {
      const result = await retryBookingSync({
        bookingRef: workflowStatus.bookingRef,
        operation: workflowStatus.operation || 'createBooking',
        txHash: workflowStatus.txHash,
      });
      setWorkflowStatus(result);
    } catch (err) {
      setFormError(err?.message || 'Backend sync retry failed.');
    } finally {
      setIsRetryingSync(false);
    }
  };

  const txStateLabel = (() => {
    if (!workflowStatus) return '';
    if (workflowStatus.status === 'confirmed') {
      return `Booking Confirmed! Ref: ${workflowStatus.bookingRef} • On-Chain ID: #${workflowStatus.onChainBookingId}`;
    }
    if (workflowStatus.status === 'sync_failed') {
      return `On-chain transaction succeeded (${formatAddress(workflowStatus.txHash)}), but backend sync failed: ${workflowStatus.syncError}`;
    }
    if (workflowStatus.txState === TX_STATES.AWAITING_WALLET) {
      return 'Waiting for MetaMask wallet confirmation...';
    }
    if (
      workflowStatus.txState === TX_STATES.SUBMITTED ||
      workflowStatus.txState === TX_STATES.PENDING
    ) {
      return 'Transaction submitted. Waiting for Avalanche Fuji confirmation...';
    }
    return workflowStatus.message || 'Processing booking...';
  })();

  return (
    <TouristLayout
      currentPath="/tourist/explore"
      onNavigate={onNavigate}
      headerTitle="Service Details & Booking Request"
    >
      <a
        href="/tourist/explore"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('/tourist/explore');
        }}
        className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline self-start"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          arrow_back
        </span>
        <span>Back to Explore Services</span>
      </a>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Section: Service Details */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          <div className="aspect-[16/10] overflow-hidden rounded-md border border-light-outline-variant bg-light-surface-container-low">
            <img
              src={selectedService?.images?.[0] || meta.image}
              alt={selectedService?.title || meta.alt}
              className="h-full w-full object-cover"
            />
          </div>

          <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
                {meta.categoryLabel}
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {selectedService?.location?.city || 'Northern Pakistan'}
              </span>
            </div>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              {selectedService?.title || meta.fallbackTitle}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
              {selectedService?.description ||
                'Select an approved AVAX-priced service from the booking panel to review its provider wallet and on-chain escrow terms.'}
            </p>

            <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-2">
              <h2 className="font-title text-title-md text-light-on-surface">
                Important Booking Terms
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                Once funded on Avalanche Fuji, booking terms become immutable. Both tourist and
                provider must submit on-chain completion confirmation before normal escrow release.
              </p>
            </div>

            <div className="pt-4 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Provider Wallet Address
                </span>
                <span className="font-body text-body-sm text-light-on-surface tabular-nums">
                  {selectedService?.providerWallet || 'No approved AVAX provider selected'}
                </span>
              </div>
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {selectedService?.providerProfile?.businessName || 'Availability confirmed upon acceptance'}
              </span>
            </div>
          </section>
        </div>

        {/* Right Section: Create Booking Agreement Form */}
        <aside className="lg:col-span-5">
          <div className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1 border-b border-light-outline-variant pb-4">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Create Booking Agreement
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Propose agreement terms for provider acceptance.
              </p>
            </div>

            {servicesLoading ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Loading approved AVAX services...
              </p>
            ) : servicesError ? (
              <p className="rounded border border-light-error/30 bg-light-surface px-3.5 py-2.5 font-body text-body-sm text-light-error">
                {servicesError}
              </p>
            ) : services.length === 0 ? (
              <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2">
                <span className="font-title text-title-md text-light-on-surface">
                  No Active AVAX Services Published
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  There are currently no approved AVAX-priced services in the {meta.categoryLabel}{' '}
                  category. Approved providers can publish AVAX services via the backend API.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="service-select"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Select Approved Service
                  </label>
                  <select
                    id="service-select"
                    value={selectedServiceId}
                    onChange={(e) => handleServiceChange(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                  >
                    {services.map((svc) => (
                      <option key={svc._id} value={svc._id}>
                        {svc.title} — {svc.price} AVAX ({svc.location?.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="service-date"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Start Date
                    </label>
                    <input
                      id="service-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="start-time"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Start Time
                    </label>
                    <input
                      id="start-time"
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="end-date"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      End Date
                    </label>
                    <input
                      id="end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="end-time"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      End Time
                    </label>
                    <input
                      id="end-time"
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="cutoff-date"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Cancel Cutoff Date
                    </label>
                    <input
                      id="cutoff-date"
                      type="date"
                      value={cutoffDate}
                      onChange={(e) => setCutoffDate(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="cutoff-time"
                      className="font-label text-label-sm text-light-on-surface"
                    >
                      Cutoff Time
                    </label>
                    <input
                      id="cutoff-time"
                      type="time"
                      value={cutoffTime}
                      onChange={(e) => setCutoffTime(e.target.value)}
                      className="w-full rounded border border-light-outline-variant bg-pure-white px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="avax-amount"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Agreed Amount (AVAX)
                  </label>
                  <input
                    id="avax-amount"
                    type="text"
                    value={avaxAmount}
                    onChange={(e) => setAvaxAmount(e.target.value)}
                    className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="booking-notes"
                    className="font-label text-label-sm text-light-on-surface"
                  >
                    Additional Booking Notes
                  </label>
                  <input
                    id="booking-notes"
                    type="text"
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="Optional trip or pickup notes"
                    className="w-full rounded border border-light-outline-variant bg-pure-white px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
                  />
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedToTerms}
                    onChange={(e) => setAgreedToTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-light-outline text-light-primary focus:ring-soft-gold"
                  />
                  <span className="font-body text-body-sm text-light-on-surface-variant">
                    I understand that funded booking terms are immutable and require dual-party
                    confirmation for normal release.
                  </span>
                </label>

                {!isConnected ? (
                  <button
                    type="button"
                    onClick={connectWallet}
                    className="w-full inline-flex cursor-pointer items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change hover:bg-primary-20"
                  >
                    <span className="font-label text-label-lg">
                      Connect Wallet to Continue
                    </span>
                  </button>
                ) : !isCorrectNetwork ? (
                  <button
                    type="button"
                    onClick={switchToFuji}
                    className="w-full inline-flex cursor-pointer items-center justify-center gap-2 rounded border border-soft-gold bg-light-secondary-container px-6 py-3 text-light-on-secondary-container transition-colors duration-state-change hover:bg-secondary-90"
                  >
                    <span className="font-label text-label-lg">
                      Switch to Avalanche Fuji
                    </span>
                  </button>
                ) : !isAuthenticated ? (
                  <button
                    type="button"
                    onClick={signIn}
                    disabled={isSigningIn}
                    className="w-full inline-flex cursor-pointer items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change hover:bg-primary-20 disabled:opacity-60"
                  >
                    <span className="font-label text-label-lg">
                      {isSigningIn ? 'Signing In...' : 'Sign In with MetaMask'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex cursor-pointer items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change hover:bg-primary-20 disabled:opacity-60"
                  >
                    <span className="font-label text-label-lg">
                      {isSubmitting ? 'Submitting Booking...' : 'Create Booking Request'}
                    </span>
                  </button>
                )}

                {formError && (
                  <p
                    className="rounded border border-light-error/30 bg-light-surface px-3.5 py-2.5 font-body text-body-sm text-light-error"
                    role="alert"
                  >
                    {formError}
                  </p>
                )}

                {txStateLabel && (
                  <div
                    className="rounded border border-light-outline-variant bg-light-surface-container-low px-3.5 py-3 flex flex-col gap-2"
                    role="status"
                  >
                    <p className="font-body text-body-sm text-light-on-surface">
                      {txStateLabel}
                    </p>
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
                        className="self-start cursor-pointer rounded bg-light-primary px-4 py-2 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
                      >
                        {isRetryingSync ? 'Retrying Sync...' : 'Retry Backend Sync'}
                      </button>
                    )}
                  </div>
                )}

                <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
                  Your booking is not funded yet. The provider must accept the agreement before you
                  can deposit AVAX into escrow.
                </p>
              </form>
            )}
          </div>
        </aside>
      </div>
    </TouristLayout>
  );
}
