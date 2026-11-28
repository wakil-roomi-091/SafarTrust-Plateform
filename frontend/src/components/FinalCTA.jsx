export default function FinalCTA({ onNavigate }) {
  const go = (e, path) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  return (
    <section className="py-20 lg:py-28 bg-light-surface">
      <div className="max-w-3xl mx-auto px-gutter-lg md:px-12 text-center flex flex-col items-center gap-6">
        <span
          className="material-symbols-outlined text-[32px] text-secondary-40"
          aria-hidden="true"
        >
          verified_user
        </span>
        <h2 className="font-display text-display-md-mobile md:text-display-md text-light-on-surface text-balance">
          Travel With Trust. Every Step of the Way.
        </h2>
        <p className="font-body text-body-lg text-light-on-surface-variant max-w-xl text-pretty">
          Explore verified stays, local guides, and mountain transport across Northern Pakistan
          backed by transparent Avalanche escrow.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-4">
          <a
            href="/tourist/explore"
            onClick={(e) => go(e, '/tourist/explore')}
            className="inline-flex items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change ease-state-change hover:bg-primary-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold focus-visible:ring-offset-2"
          >
            <span className="font-label text-label-lg">Start Exploring</span>
          </a>
          <a
            href="/tourist/dashboard"
            onClick={(e) => go(e, '/tourist/dashboard')}
            className="inline-flex items-center justify-center gap-2 rounded border border-light-primary bg-pure-white px-6 py-3 text-light-primary transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold focus-visible:ring-offset-2"
          >
            <span className="font-label text-label-lg">Tourist Portal</span>
          </a>
        </div>
      </div>
    </section>
  );
}
