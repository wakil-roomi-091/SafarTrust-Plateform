import { formatAddress, useWallet } from '../context/WalletContext';
import { useAuth } from '../context/AuthContext';

export default function WalletConnect() {
  const {
    shortAddress,
    chainId,
    isMetaMaskInstalled,
    isConnected,
    isCorrectNetwork,
    isConnecting,
    isSwitchingNetwork,
    error: walletError,
    connectWallet,
    disconnectWallet,
    switchToFuji,
  } = useWallet();

  const {
    user,
    isAuthenticated,
    isSigningIn,
    isLoggingOut,
    authError,
    signIn,
    logout,
  } = useAuth();

  const displayAddress = isConnected
    ? shortAddress
    : user
      ? formatAddress(user.walletAddress)
      : '';

  const handleDisconnect = async () => {
    if (isAuthenticated) {
      await logout();
    }
    disconnectWallet();
  };

  if (!isMetaMaskInstalled && !isAuthenticated) {
    return (
      <div className="flex flex-col items-end gap-1">
        <a
          href="https://metamask.io/download/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3.5 sm:px-5 py-2.5 text-light-on-surface whitespace-nowrap transition-colors duration-state-change ease-state-change hover:border-light-primary hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold"
        >
          <span
            className="material-symbols-outlined text-[18px] text-secondary-40 shrink-0"
            aria-hidden="true"
          >
            account_balance_wallet
          </span>
          <span className="font-label text-label-lg whitespace-nowrap">
            Install MetaMask
          </span>
        </a>
        <span className="hidden sm:block font-body text-xs text-light-on-surface-variant">
          MetaMask extension required
        </span>
      </div>
    );
  }

  const displayError = authError || walletError;

  return (
    <div className="relative flex flex-col items-end">
      <div className="flex items-center gap-2">
        {isConnected || isAuthenticated ? (
          <>
            {isConnected && !isCorrectNetwork && (
              <button
                type="button"
                onClick={switchToFuji}
                disabled={isSwitchingNetwork}
                title={`Connected to chain ${chainId ?? 'unknown'}`}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded border border-soft-gold bg-light-secondary-container px-3 sm:px-4 py-2.5 text-light-on-secondary-container whitespace-nowrap transition-colors duration-state-change ease-state-change hover:bg-secondary-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="font-label text-label-lg whitespace-nowrap">
                  {isSwitchingNetwork ? 'Switching...' : 'Switch to Fuji'}
                </span>
              </button>
            )}

            {isConnected && isCorrectNetwork && !isAuthenticated && (
              <button
                type="button"
                onClick={signIn}
                disabled={isSigningIn}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded border border-light-primary bg-pure-white px-3 sm:px-4 py-2.5 text-light-primary whitespace-nowrap transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="font-label text-label-lg whitespace-nowrap">
                  {isSigningIn ? 'Signing In...' : 'Sign In'}
                </span>
              </button>
            )}

            <div className="inline-flex items-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3 sm:px-4 py-2.5 text-light-on-surface whitespace-nowrap">
              <span
                className={`h-2 w-2 rounded-full shrink-0 ${
                  isAuthenticated
                    ? 'bg-light-primary'
                    : isCorrectNetwork
                      ? 'bg-soft-gold'
                      : 'bg-light-error'
                }`}
                aria-hidden="true"
              />
              <span className="font-label text-label-lg tabular-nums whitespace-nowrap">
                {displayAddress}
              </span>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={isLoggingOut}
                aria-label={isAuthenticated ? 'Sign out' : 'Disconnect wallet'}
                title={isAuthenticated ? 'Sign out' : 'Disconnect wallet'}
                className="ml-1 cursor-pointer font-label text-label-sm text-light-on-surface-variant hover:text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded disabled:opacity-60"
              >
                {isLoggingOut
                  ? 'Signing Out...'
                  : isAuthenticated
                    ? 'Sign Out'
                    : 'Disconnect'}
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={connectWallet}
            disabled={isConnecting}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded border border-light-outline-variant bg-pure-white px-3.5 sm:px-5 py-2.5 text-light-on-surface whitespace-nowrap transition-colors duration-state-change ease-state-change hover:border-light-primary hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span
              className="material-symbols-outlined text-[18px] text-light-primary shrink-0"
              aria-hidden="true"
            >
              account_balance_wallet
            </span>
            <span className="font-label text-label-lg whitespace-nowrap">
              {isConnecting ? 'Connecting...' : 'Connect Wallet'}
            </span>
          </button>
        )}
      </div>

      {displayError && (
        <p
          className="mt-1 text-right font-body text-xs text-light-error"
          role="alert"
        >
          {displayError}
        </p>
      )}
    </div>
  );
}
