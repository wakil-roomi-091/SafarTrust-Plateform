export default function ProviderCTA({ onNavigate }) {
  return (
    <section
      id="for-providers"
      className="py-16 lg:py-20 bg-light-surface-container-low border-b border-light-outline-variant"
    >
      <div className="max-w-[1440px] mx-auto px-gutter-lg md:px-12">
        <div className="rounded-md border border-light-outline-variant bg-pure-white p-8 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 flex flex-col gap-3">
            <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
              For Tourism Providers
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
              Guaranteed commitment for local hospitality and transport.
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant max-w-2xl text-pretty">
              Hotels, mountain guides, and 4x4 operators receive upfront proof of funded AVAX
              escrow before dispatching vehicles or holding rooms—eliminating last-minute no-shows
              while building an immutable reputation.
            </p>
          </div>
          <div className="lg:col-span-4 flex lg:justify-end">
            <a
              href="/provider/dashboard"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/provider/dashboard');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded border border-light-primary bg-pure-white px-6 py-3 text-light-primary transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold"
            >
              <span className="font-label text-label-lg">Register as a Provider</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
