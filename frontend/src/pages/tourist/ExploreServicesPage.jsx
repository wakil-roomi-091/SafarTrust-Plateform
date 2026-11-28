import { useEffect, useMemo, useState } from 'react';
import TouristLayout from '../../components/tourist/TouristLayout.jsx';
import {
  fetchPublicServices,
  isServiceBookableInMvp,
} from '../../services/servicesApi.js';
import { fetchProviderReviews } from '../../services/reviewsApi.js';

const CATEGORY_ROUTE_MAP = {
  hotel: '/tourist/book/hotels',
  tour_guide: '/tourist/book/guides',
  transport: '/tourist/book/transport',
};

const SERVICE_CATEGORIES = [
  {
    id: 'hotels',
    title: 'Hotels',
    description:
      'Hotel and accommodation services across Hunza, Skardu, and Swat with protected booking agreements.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrChhUy1sv1tKYXnxNztjmsPMiOMkHTTcFaz-7bbMRe41Vf_mijxeJ_TwMlQHNycJ4mb5bx60cG_WRJFqJR5_YwyI5ZmQPpP-h_OMhm1IwH7ydskEf4h3yZzin_Fnpg4p0-YrUzsDObqqXp0TMzz_cBvil2Gdnk5PSvqN_nx2XXMZFtIGCk8ydyQapxu1r34IJLOM-XiE9lR9cnXyd-8Gyh0UzFMyrFfB9d5eNQFe6pdrB9rqrlB2dTv9nh2c8c',
    alt: 'Boutique mountain lodge in Hunza Valley, Northern Pakistan',
  },
  {
    id: 'guides',
    title: 'Local Tour Guides',
    description:
      'Local experts and guided experiences for treks, cultural heritage walks, and regional expeditions.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrCuPgQRM8F4Z9ilPQpkYrC4g0EYAeNvcTsfC7j64PY57sdfhalAjsq1_hfcccC4pC9yEDYfOYO1hTmpcdvrD5ZxcjM5BMz7OeuXtXY13yMZlMqj3DnwPmlNgoFDz-yhd9SkLc-_6Nf4q8p6x0x-qKY8EUgcyITgRKBLVOMA9PGaj0-w9XXhasX8-evTxA4akAW1gKUcKlJiw_y9HO-ypzfpt8o77pWFXv0Rbqy7bqm_SWUGoF1TysS51nV0qg_gymB1',
    alt: 'Local mountain guide leading travelers in Karakoram',
  },
  {
    id: 'transport',
    title: 'Jeep & Transport',
    description:
      'Local transport, 4x4 jeep rentals, and mountain routes operated by regional drivers.',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAr6hPeCIs5ohxm26gOOTj7-tH75fbDZ8khowS38y-MMJpaLwsq3fwqoixM9-0Kn3wvAxT6ubRZyqu1-2uXLqOtlr-fN-2JE57Qln8uM-EpDtC_VbsCONxpYL9_Li9xH3BHS6nFKdNpTZPNdHvp7_8sYfwInsHUDTXt-iWrDvOMYI9nq72q1gnXyM-zZybM7PlbYpbXAG1ck5FvZTyGHhjv5do41mOFRIpDs7zhtcQ04Wgk2bZUAJQ-EM8d',
    alt: '4x4 expedition jeep near Passu Cones in Northern Pakistan',
  },
];

const FILTER_OPTIONS = [
  'All Categories',
  'Hotels',
  'Local Tour Guides',
  'Jeep & Transport',
];

export default function ExploreServicesPage({ currentPath, onNavigate }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [publicServices, setPublicServices] = useState([]);
  const [providerStats, setProviderStats] = useState({});
  const [servicesLoading, setServicesLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setServicesLoading(true);
    fetchPublicServices({ limit: 24 })
      .then(async (res) => {
        if (!active) return;
        const list = res.services || [];
        setPublicServices(list);
        const uniqueWallets = [...new Set(list.map((s) => s.providerWallet).filter(Boolean))];
        const entries = await Promise.all(
          uniqueWallets.map(async (w) => {
            try {
              const rev = await fetchProviderReviews(w);
              return [w, { averageRating: rev.averageRating, totalReviews: rev.totalReviews }];
            } catch {
              return [w, { averageRating: 0, totalReviews: 0 }];
            }
          })
        );
        if (active) setProviderStats(Object.fromEntries(entries));
      })
      .catch(() => {
        if (!active) return;
        setPublicServices([]);
      })
      .finally(() => {
        if (active) setServicesLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SERVICE_CATEGORIES.filter((cat) => {
      const matchesFilter =
        selectedCategory === 'All Categories' || cat.title === selectedCategory;
      const matchesSearch =
        !q ||
        cat.title.toLowerCase().includes(q) ||
        cat.description.toLowerCase().includes(q);
      return matchesFilter && matchesSearch;
    });
  }, [searchQuery, selectedCategory]);

  return (
    <TouristLayout
      currentPath={currentPath}
      onNavigate={onNavigate}
      headerTitle="Explore Services"
    >
      {/* Page Heading */}
      <section className="flex flex-col gap-3">
        <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
          Escrow-Supported Categories
        </span>
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
          Explore Services
        </h1>
        <p className="font-body text-body-lg text-light-on-surface-variant max-w-2xl text-pretty">
          Discover experiences and arrange your next journey with protected payments.
        </p>
      </section>

      {/* Search & Category Filter Bar */}
      <section className="rounded-md border border-light-outline-variant bg-pure-white p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <span
            className="material-symbols-outlined text-[20px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search region, provider, or service..."
            aria-label="Search region, provider, or service"
            className="w-full rounded border border-light-outline-variant bg-light-surface pl-10 pr-4 py-2 font-body text-body-sm text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus:outline-none focus:ring-2 focus:ring-soft-gold"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {FILTER_OPTIONS.map((option) => {
            const isActive = selectedCategory === option;
            return (
              <button
                key={option}
                type="button"
                onClick={() => setSelectedCategory(option)}
                className={`cursor-pointer rounded-full px-4 py-1.5 font-label text-label-sm whitespace-nowrap transition-colors duration-state-change ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary'
                    : 'border border-light-outline-variant bg-pure-white text-light-on-surface-variant hover:border-light-primary'
                }`}
              >
                {option}
              </button>
            );
          })}
        </div>
      </section>

      {/* Three Large Category Cards */}
      {filteredCategories.length === 0 ? (
        <section className="rounded-md border border-light-outline-variant bg-pure-white p-8 text-center flex flex-col items-center gap-3">
          <p className="font-body text-body-md text-light-on-surface-variant">
            No service categories match &ldquo;{searchQuery}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('All Categories');
            }}
            className="cursor-pointer rounded border border-light-outline-variant bg-pure-white px-4 py-2 font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
          >
            Reset Filters
          </button>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {filteredCategories.map((service) => (
            <article
              key={service.id}
              className="h-full rounded-md border border-light-outline-variant bg-pure-white overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-light-surface-container-low">
                <img
                  src={service.image}
                  alt={service.alt}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-2.5 py-0.5 text-light-on-primary-container">
                      <span className="font-label text-label-sm whitespace-nowrap">
                        Escrow Supported
                      </span>
                    </span>
                  </div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    {service.title}
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                    {service.description}
                  </p>
                </div>
                <a
                  href={`/tourist/book?category=${service.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(`/tourist/book/${service.id}`);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change hover:bg-primary-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold"
                >
                  <span className="font-label text-label-lg">Explore Category</span>
                </a>
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Published Public Services (Approved Providers Only) */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Published Provider Services
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Only active services from approved providers
          </span>
        </div>

        {servicesLoading ? (
          <div className="rounded-md border border-light-outline-variant bg-pure-white p-6 font-body text-body-sm text-light-on-surface-variant">
            Loading published services...
          </div>
        ) : publicServices.length === 0 ? (
          <div className="rounded-md border border-light-outline-variant bg-pure-white p-6 font-body text-body-sm text-light-on-surface-variant">
            No active services have been published by approved providers yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {publicServices.map((svc) => {
              const bookable = isServiceBookableInMvp(svc);
              const bookPath =
                CATEGORY_ROUTE_MAP[svc.category] || '/tourist/book/transport';
              return (
                <article
                  key={svc._id}
                  className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col justify-between gap-4"
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm uppercase text-secondary-40">
                        {svc.category} • {svc.location?.city}
                      </span>
                      <span className="font-title text-title-md text-light-primary tabular-nums">
                        {svc.price} {svc.currency}
                      </span>
                    </div>
                    <h3 className="font-title text-title-lg text-light-on-surface">
                      {svc.title}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {svc.providerProfile?.businessName || 'Approved Provider'}
                      {providerStats[svc.providerWallet]?.totalReviews > 0
                        ? ` • ★ ${providerStats[svc.providerWallet].averageRating} (${providerStats[svc.providerWallet].totalReviews} verified)`
                        : ' • No verified reviews yet'}
                    </p>
                  </div>

                  {bookable ? (
                    <a
                      href={bookPath}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(bookPath);
                      }}
                      className="w-full inline-flex items-center justify-center rounded bg-light-primary px-4 py-2.5 font-label text-label-sm text-light-on-primary hover:bg-primary-20"
                    >
                      Book with AVAX
                    </a>
                  ) : (
                    <span className="w-full inline-flex items-center justify-center rounded border border-light-outline-variant bg-light-surface-container-low px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      {svc.currency} pricing (AVAX required for MVP booking)
                    </span>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Infrastructure Clarification Banner */}
      <section className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-6 flex items-start gap-3.5">
        <span
          className="material-symbols-outlined text-[22px] text-light-primary shrink-0 mt-0.5"
          aria-hidden="true"
        >
          info
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="font-title text-title-md text-light-on-surface">
            Transaction Trust Infrastructure
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
            SafarTrust provides secure booking agreements and escrow infrastructure. Service
            details and availability are confirmed with the provider.
          </p>
        </div>
      </section>
    </TouristLayout>
  );
}
