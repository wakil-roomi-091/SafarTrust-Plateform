export default function Hero({ onNavigate }) {
  return (
    <section className="relative overflow-hidden bg-light-surface">
      {/* Right-side Full-Bleed Hunza Valley Photography with Natural Gradient Blend */}
      <div className="relative lg:absolute lg:inset-y-0 lg:right-0 lg:w-[56%] h-[340px] sm:h-[420px] lg:h-auto">
        <img
          src="https://lh3.googleusercontent.com/aida/ALJJyrD5czujTLVSCKiDPXxEhEhI292VjrUqBZr0zT1WC_X_5rdufnDiuas9IiIvW7NtIYnEzni2lCr5Mgem_ZtOriClwLFe8Ir1Xh_gYMc7K-C7H6FJsPHdOGZEAwJ_ws13vwDZFdM_esjC4uUIX-aRJlInYEFuT30tUwnpmmU-drhg557n-yva6ucGAbiCBX1xlxEwWFmlQ0YZjHuA3LECYAOwwJXTGRcpTh3zefAZYWAdbHEsQDd6gSeklzT2"
          alt="Golden hour light over snow-capped Karakoram peaks and terraced valleys in Hunza Valley, Northern Pakistan"
          className="h-full w-full object-cover object-center"
        />
        {/* Seamless left-to-right gradient blend into Warm Ivory on desktop */}
        <div
          className="hidden lg:block absolute inset-0 bg-gradient-to-r from-light-surface via-light-surface/40 to-transparent"
          aria-hidden="true"
        />
        {/* Subtle bottom-to-top blend on mobile */}
        <div
          className="lg:hidden absolute inset-0 bg-gradient-to-t from-light-surface via-transparent to-transparent"
          aria-hidden="true"
        />
      </div>

      <div className="relative z-10 max-w-[1440px] mx-auto px-gutter-lg md:px-12 py-12 lg:py-28">
        <div className="max-w-xl flex flex-col items-start gap-6">
          <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
            TRAVEL WITH CONFIDENCE
          </span>

          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
            Explore More. Worry Less.
          </h1>

          <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
            Independent blockchain trust infrastructure for tourism in Northern Pakistan. Book
            verified hotels, local mountain guides, and 4x4 transport with AVAX escrow protection
            and dual-party service verification.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <a
              href="/tourist/explore"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/tourist/explore');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded bg-light-primary px-6 py-3 text-light-on-primary transition-colors duration-state-change ease-state-change hover:bg-primary-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold focus-visible:ring-offset-2"
            >
              <span className="font-label text-label-lg">Explore Services</span>
            </a>

            <a
              href="/provider/dashboard"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/provider/dashboard');
                }
              }}
              className="inline-flex items-center justify-center gap-2 rounded border border-light-primary bg-pure-white px-6 py-3 text-light-primary transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold focus-visible:ring-offset-2"
            >
              <span className="font-label text-label-lg">Become a Provider</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
