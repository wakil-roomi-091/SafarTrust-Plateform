import { useEffect, useState } from 'react';
import BrandLogo from './BrandLogo.jsx';
import WalletConnect from './WalletConnect.jsx';
import { useWallet } from '../context/WalletContext.jsx';

const NAV_LINKS = [
  { href: '/#explore-services', label: 'Services' },
  { href: '/#how-it-works', label: 'How It Works' },
  { href: '/#for-providers', label: 'Providers' },
  { href: '/#trust-security', label: 'Security' },
];

export default function Navbar({ onNavigate }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isConnected, isCorrectNetwork } = useWallet();

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const handleLinkClick = (e, path) => {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(path);
    }
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 xl:px-10 h-20 flex items-center justify-between gap-4 xl:gap-6">
        {/* Brand Mark & Wordmark */}
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
        >
          <BrandLogo size={32} />
          <span className="font-headline text-headline-sm text-light-on-surface tracking-tight whitespace-nowrap">
            SafarTrust
          </span>
        </a>

        {/* Desktop Navigation Links */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-5 xl:gap-7 min-w-0">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleLinkClick(e, link.href)}
              className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
            >
              <span>{link.label}</span>
            </a>
          ))}
          <a
            href="/tourist/dashboard"
            onClick={(e) => handleLinkClick(e, '/tourist/dashboard')}
            className="font-label text-label-lg text-light-primary hover:underline whitespace-nowrap transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
          >
            <span>Tourist Portal</span>
          </a>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <div className="hidden sm:inline-flex lg:hidden xl:inline-flex items-center gap-2 rounded-full border border-light-outline-variant bg-pure-white px-3 py-1.5">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                isConnected && !isCorrectNetwork ? 'bg-light-error' : 'bg-soft-gold'
              }`}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
              Avalanche Fuji
            </span>
          </div>

          <WalletConnect />

          <a
            href="/tourist/explore"
            onClick={(e) => handleLinkClick(e, '/tourist/explore')}
            className="hidden md:inline-flex items-center justify-center rounded bg-light-primary px-4 py-2.5 font-label text-label-lg text-light-on-primary whitespace-nowrap transition-colors duration-state-change hover:bg-primary-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold"
          >
            Explore SafarTrust
          </a>

          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded border border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-light-surface-container-low shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {mobileMenuOpen ? 'close' : 'menu'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer + Click-Outside Overlay */}
      {mobileMenuOpen && (
        <>
          <div
            className="fixed inset-0 top-20 z-20 bg-dark-midnight/30 lg:hidden"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <nav
            aria-label="Mobile navigation"
            className="relative z-30 lg:hidden border-t border-light-outline-variant bg-light-surface px-4 sm:px-gutter-lg py-4"
          >
            <div className="flex flex-col gap-3">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => handleLinkClick(e, link.href)}
                  className="rounded px-2 py-2 font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors duration-state-change"
                >
                  {link.label}
                </a>
              ))}
              <a
                href="/tourist/explore"
                onClick={(e) => handleLinkClick(e, '/tourist/explore')}
                className="rounded bg-light-primary px-3 py-2 text-center font-label text-label-lg text-light-on-primary hover:bg-primary-20 transition-colors duration-state-change"
              >
                Explore SafarTrust
              </a>
              <a
                href="/tourist/dashboard"
                onClick={(e) => handleLinkClick(e, '/tourist/dashboard')}
                className="rounded px-2 py-2 font-label text-label-lg text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                Tourist Portal
              </a>
              <a
                href="/provider/dashboard"
                onClick={(e) => handleLinkClick(e, '/provider/dashboard')}
                className="rounded px-2 py-2 font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors duration-state-change"
              >
                Provider Portal
              </a>
              <a
                href="/arbitrator/dashboard"
                onClick={(e) => handleLinkClick(e, '/arbitrator/dashboard')}
                className="rounded px-2 py-2 font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors duration-state-change"
              >
                Arbitrator Portal
              </a>
              <a
                href="/curator/arbitrators"
                onClick={(e) => handleLinkClick(e, '/curator/arbitrators')}
                className="rounded px-2 py-2 font-label text-label-lg text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors duration-state-change"
              >
                Curator Console
              </a>
              <div className="sm:hidden pt-2 border-t border-light-outline-variant flex items-center gap-2 px-2">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    isConnected && !isCorrectNetwork ? 'bg-light-error' : 'bg-soft-gold'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Avalanche Fuji
                </span>
              </div>
            </div>
          </nav>
        </>
      )}
    </header>
  );
}
