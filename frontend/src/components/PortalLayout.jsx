import { useState } from 'react';
import BrandLogo from './BrandLogo.jsx';
import { formatAddress, useWallet } from '../context/WalletContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function PortalSidebarContent({
  portalLabel,
  footerNote,
  navItems,
  currentPath,
  onNavigate,
  onClose,
}) {
  const handleLinkClick = (e, item) => {
    if (item.isAnchor) {
      if (onClose) onClose();
      return;
    }
    e.preventDefault();
    onNavigate(item.path);
    if (onClose) onClose();
  };

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="p-6 flex flex-col gap-8">
        <div className="flex items-center justify-between">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
              if (onClose) onClose();
            }}
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
          >
            <BrandLogo size={28} />
            <div className="flex flex-col">
              <span className="font-headline text-title-lg text-light-on-surface">
                SafarTrust
              </span>
              <span className="font-label text-label-sm text-secondary-40">
                {portalLabel}
              </span>
            </div>
          </a>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="lg:hidden inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          )}
        </div>

        <nav aria-label={`${portalLabel} navigation`} className="flex flex-col gap-1.5">
          {navItems.map((item) => {
            const isActive =
              !item.isAnchor &&
              (currentPath === item.path ||
                (item.matchPrefix && currentPath.startsWith(item.matchPrefix)));
            return (
              <a
                key={`${item.label}-${item.path}`}
                href={item.path}
                onClick={(e) => handleLinkClick(e, item)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded transition-colors duration-state-change ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="font-label text-label-lg">{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="p-6 border-t border-light-outline-variant flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-soft-gold shrink-0" aria-hidden="true" />
          <span className="font-label text-label-sm text-light-on-surface">
            Avalanche Fuji Testnet
          </span>
        </div>
        <span className="font-body text-body-sm text-light-on-surface-variant">
          {footerNote}
        </span>
      </div>
    </div>
  );
}

export default function PortalLayout({
  portalLabel,
  footerNote = 'Avalanche Fuji Testnet',
  navItems,
  headerTitle,
  walletIcon = 'account_balance_wallet',
  disconnectedLabel = 'Connect Wallet',
  currentPath,
  onNavigate,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const {
    shortAddress,
    chainId,
    isMetaMaskInstalled,
    isConnected,
    isCorrectNetwork,
    isConnecting,
    isSwitchingNetwork,
    connectWallet,
    switchToFuji,
  } = useWallet();
  const { user, isAuthenticated, isLoggingOut, logout } = useAuth();
  const displayAddress = isConnected
    ? shortAddress
    : user
      ? formatAddress(user.walletAddress)
      : '';

  return (
    <div className="min-h-screen flex bg-light-surface text-light-on-surface">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-pure-white border-r border-light-outline-variant min-h-screen">
        <PortalSidebarContent
          portalLabel={portalLabel}
          footerNote={footerNote}
          navItems={navItems}
          currentPath={currentPath}
          onNavigate={onNavigate}
        />
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-dark-midnight/40"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            aria-label={`Mobile ${portalLabel} navigation`}
            className="relative z-50 w-72 max-w-[80vw] bg-pure-white border-r border-light-outline-variant h-full overflow-y-auto"
          >
            <PortalSidebarContent
              portalLabel={portalLabel}
              footerNote={footerNote}
              navItems={navItems}
              currentPath={currentPath}
              onNavigate={onNavigate}
              onClose={() => setMobileMenuOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded border border-light-outline-variant bg-pure-white text-light-on-surface shrink-0 hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                menu
              </span>
            </button>
            <span className="font-title text-title-md text-light-on-surface truncate">
              {headerTitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="hidden sm:inline-flex items-center gap-2 rounded-full border border-light-outline-variant bg-pure-white px-3 py-1">
              <span
                className={`h-2 w-2 rounded-full ${
                  isConnected && !isCorrectNetwork ? 'bg-light-error' : 'bg-soft-gold'
                }`}
                aria-hidden="true"
              />
              <span className="font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                {isConnected && !isCorrectNetwork
                  ? `Wrong Network (${chainId ?? '?'})`
                  : 'Fuji Testnet'}
              </span>
            </div>

            {!isMetaMaskInstalled && !isAuthenticated ? (
              <a
                href="https://metamask.io/download/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3 py-1.5 font-label text-label-sm text-light-on-surface whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-[16px] text-secondary-40" aria-hidden="true">
                  {walletIcon}
                </span>
                <span>Install MetaMask</span>
              </a>
            ) : isConnected || isAuthenticated ? (
              <>
                {isConnected && !isCorrectNetwork && (
                  <button
                    type="button"
                    onClick={switchToFuji}
                    disabled={isSwitchingNetwork}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-soft-gold bg-light-secondary-container px-3 py-1.5 font-label text-label-sm text-light-on-secondary-container hover:bg-secondary-90 whitespace-nowrap disabled:opacity-60"
                  >
                    {isSwitchingNetwork ? 'Switching...' : 'Switch to Fuji'}
                  </button>
                )}
                <div className="inline-flex items-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3 py-1.5">
                  <span
                    className="material-symbols-outlined text-[16px] text-light-primary"
                    aria-hidden="true"
                  >
                    {walletIcon}
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface tabular-nums whitespace-nowrap">
                    {displayAddress}
                  </span>
                  {isAuthenticated && (
                    <button
                      type="button"
                      onClick={logout}
                      disabled={isLoggingOut}
                      className="cursor-pointer font-label text-label-sm text-light-on-surface-variant hover:text-light-primary disabled:opacity-60"
                    >
                      {isLoggingOut ? '...' : 'Sign Out'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={connectWallet}
                disabled={isConnecting}
                className="inline-flex cursor-pointer items-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3 py-1.5 font-label text-label-sm text-light-on-surface hover:border-light-primary hover:bg-light-surface-container-low whitespace-nowrap disabled:opacity-60"
              >
                <span
                  className="material-symbols-outlined text-[16px] text-light-primary"
                  aria-hidden="true"
                >
                  {walletIcon}
                </span>
                <span>{isConnecting ? 'Connecting...' : disconnectedLabel}</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto flex flex-col gap-6">
          {children}
        </main>
      </div>
    </div>
  );
}
