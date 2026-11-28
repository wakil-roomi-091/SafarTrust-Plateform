import BrandLogo from './BrandLogo.jsx';

export default function Footer({ onNavigate }) {
  const currentYear = new Date().getFullYear();

  const go = (e, path) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(path);
    }
  };

  return (
    <footer className="bg-pure-white border-t border-light-outline-variant">
      <div className="max-w-[1440px] mx-auto px-gutter-lg md:px-12 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-light-outline-variant">
          {/* Brand Description */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <a
              href="/"
              onClick={(e) => go(e, '/')}
              className="flex items-center gap-3 self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
            >
              <BrandLogo size={28} />
              <span className="font-headline text-headline-sm text-light-on-surface">
                SafarTrust
              </span>
            </a>
            <p className="font-body text-body-sm text-light-on-surface-variant max-w-xs text-pretty">
              Independent blockchain-powered trust infrastructure for tourism services on the
              Avalanche Fuji C-Chain Testnet.
            </p>
          </div>

          {/* Platform */}
          <div className="lg:col-span-2 flex flex-col gap-3">
            <h3 className="font-label text-label-md uppercase tracking-wider text-light-on-surface">
              Platform
            </h3>
            <ul className="flex flex-col gap-2.5">
              <li>
                <a
                  href="/tourist/explore"
                  onClick={(e) => go(e, '/tourist/explore')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Explore SafarTrust
                </a>
              </li>
              <li>
                <a
                  href="/#how-it-works"
                  onClick={(e) => go(e, '/#how-it-works')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  How It Works
                </a>
              </li>
              <li>
                <a
                  href="/#explore-services"
                  onClick={(e) => go(e, '/#explore-services')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Explore Services
                </a>
              </li>
            </ul>
          </div>

          {/* Portals */}
          <div className="lg:col-span-3 flex flex-col gap-3">
            <h3 className="font-label text-label-md uppercase tracking-wider text-light-on-surface">
              Portals
            </h3>
            <ul className="flex flex-col gap-2.5">
              <li>
                <a
                  href="/tourist/dashboard"
                  onClick={(e) => go(e, '/tourist/dashboard')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Tourist Portal
                </a>
              </li>
              <li>
                <a
                  href="/provider/dashboard"
                  onClick={(e) => go(e, '/provider/dashboard')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Provider Portal
                </a>
              </li>
              <li>
                <a
                  href="/arbitrator/dashboard"
                  onClick={(e) => go(e, '/arbitrator/dashboard')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Arbitrator Portal
                </a>
              </li>
              <li>
                <a
                  href="/curator/arbitrators"
                  onClick={(e) => go(e, '/curator/arbitrators')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Curator Portal
                </a>
              </li>
            </ul>
          </div>

          {/* Trust & Information */}
          <div className="lg:col-span-3 flex flex-col gap-3">
            <h3 className="font-label text-label-md uppercase tracking-wider text-light-on-surface">
              Trust &amp; Information
            </h3>
            <ul className="flex flex-col gap-2.5">
              <li>
                <a
                  href="/#trust-security"
                  onClick={(e) => go(e, '/#trust-security')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Trust &amp; Security
                </a>
              </li>
              <li>
                <a
                  href="/terms"
                  onClick={(e) => go(e, '/terms')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Terms of Service
                </a>
              </li>
              <li>
                <a
                  href="/privacy"
                  onClick={(e) => go(e, '/privacy')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  Privacy Policy
                </a>
              </li>
              <li>
                <a
                  href="/faq"
                  onClick={(e) => go(e, '/faq')}
                  className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary"
                >
                  FAQ
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">
            &copy; {currentYear} SafarTrust Protocol — Avalanche Fuji C-Chain Testnet
          </p>
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Testnet MVP — Non-Custodial Smart Contract Escrow
          </span>
        </div>
      </div>
    </footer>
  );
}
