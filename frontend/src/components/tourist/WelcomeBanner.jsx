export default function WelcomeBanner({ onNavigate }) {
  return (
    <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
      <div className="flex flex-col gap-2 max-w-xl">
        <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
          Welcome back
        </span>
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
          Your journeys, protected by trust.
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
          Create booking agreements with hotels, local guides, and 4x4 operators, lock AVAX in
          smart-contract escrow, and confirm service completion on Avalanche Fuji.
        </p>
      </div>
      <div className="shrink-0">
        <a
          href="/tourist/explore"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/tourist/explore');
          }}
          className="inline-flex items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change hover:bg-primary-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold focus-visible:ring-offset-2"
        >
          <span className="font-label text-label-lg whitespace-nowrap">
            Explore Services
          </span>
        </a>
      </div>
    </section>
  );
}
