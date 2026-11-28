import { formatAddress, useWallet } from '../../context/WalletContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

export default function TouristHeader({ onOpenMenu, title = 'Welcome, Traveler' }) {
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
  const { user, isAuthenticated, isSigningIn, isLoggingOut, signIn, logout } =
    useAuth();
  const displayAddress = isConnected
    ? shortAddress
    : user
      ? formatAddress(user.walletAddress)
      : '';

  return (
    <header className="sticky top-0 z-20 bg-light-surface border-b border-light-outline-variant h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className="lg:hidden inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded border border-light-outline-variant bg-pure-white text-light-on-surface shrink-0 hover:bg-light-surface-container-low"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            menu
          </span>
        </button>
        <span className="font-title text-title-md text-light-on-surface truncate">
          {title}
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
            className="inline-flex items-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3 py-1.5 font-label text-label-sm text-light-on-surface hover:border-light-primary whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px] text-secondary-40" aria-hidden="true">
              account_balance_wallet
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
            {isConnected && isCorrectNetwork && !isAuthenticated && (
              <button
                type="button"
                onClick={signIn}
                disabled={isSigningIn}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-light-primary bg-pure-white px-3 py-1.5 font-label text-label-sm text-light-primary hover:bg-light-surface-container-low whitespace-nowrap disabled:opacity-60"
              >
                {isSigningIn ? 'Signing In...' : 'Sign In'}
              </button>
            )}
            <div className="inline-flex items-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3 py-1.5">
              <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">
                account_balance_wallet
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
            <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">
              account_balance_wallet
            </span>
            <span>{isConnecting ? 'Connecting...' : 'Connect Wallet'}</span>
          </button>
        )}

        <button
          type="button"
          aria-label="Profile menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-light-outline-variant bg-pure-white text-light-on-surface"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            person
          </span>
        </button>
      </div>
    </header>
  );
}
