import { useCallback, useEffect, useState } from 'react';
import { ethers } from 'ethers';
import { formatAddress, useWallet } from '../../context/WalletContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { FUJI_CHAIN_ID, NETWORK_NAME } from '../../contracts/config.js';
import { useAutoRefresh } from '../../hooks/useAutoRefresh.js';

export default function WalletStatusCard() {
  const {
    account,
    shortAddress,
    chainId,
    provider,
    isMetaMaskInstalled,
    isConnected,
    isCorrectNetwork,
    isConnecting,
    isSwitchingNetwork,
    error,
    connectWallet,
    switchToFuji,
    disconnectWallet,
  } = useWallet();
  const [balanceAvax, setBalanceAvax] = useState(null);

  const loadBalance = useCallback(async () => {
    if (!provider || !account) {
      setBalanceAvax(null);
      return;
    }
    try {
      const wei = await provider.getBalance(account);
      setBalanceAvax(Number(ethers.formatEther(wei)).toFixed(4));
    } catch {
      setBalanceAvax(null);
    }
  }, [account, provider]);

  useEffect(() => {
    loadBalance();
  }, [loadBalance]);

  useAutoRefresh(loadBalance, { intervalMs: 30000, enabled: isConnected });
  const {
    user,
    roles,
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
      : 'Not connected';
  const displayError = authError || error;

  return (
    <aside className="lg:col-span-4 rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col justify-between gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Wallet Status
          </h2>
          {isConnected ? (
            isCorrectNetwork ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-2.5 py-0.5 text-light-on-primary-container">
                <span className="font-label text-label-sm whitespace-nowrap">
                  Connected
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-light-secondary-container px-2.5 py-0.5 text-light-on-secondary-container">
                <span className="font-label text-label-sm whitespace-nowrap">
                  Wrong Network
                </span>
              </span>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-low px-2.5 py-0.5 text-light-on-surface-variant">
              <span className="font-label text-label-sm whitespace-nowrap">
                Disconnected
              </span>
            </span>
          )}
        </div>

        <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3.5 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            MetaMask Address
          </span>
          <span className="font-body text-body-sm text-light-on-surface tabular-nums">
            {displayAddress}
          </span>
          {isAuthenticated && (
            <span className="font-label text-label-sm text-light-primary">
              Authenticated ({roles.join(', ')})
            </span>
          )}
        </div>

        <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-3.5 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Active Network
          </span>
          <span className="font-body text-body-sm text-light-on-surface">
            {!isConnected
              ? 'Network unavailable until wallet connection'
              : isCorrectNetwork
                ? `${NETWORK_NAME} (Chain ${FUJI_CHAIN_ID})${balanceAvax !== null ? ` • ${balanceAvax} AVAX` : ''}`
                : `Unsupported Network (Chain ${chainId ?? 'Unknown'})`}
          </span>
        </div>

        {!isMetaMaskInstalled ? (
          <a
            href="https://metamask.io/download/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center rounded bg-light-primary px-4 py-2 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-primary-20"
          >
            Install MetaMask
          </a>
        ) : !isConnected ? (
          <button
            type="button"
            onClick={connectWallet}
            disabled={isConnecting}
            className="inline-flex cursor-pointer items-center justify-center rounded bg-light-primary px-4 py-2 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-primary-20 disabled:opacity-60"
          >
            {isConnecting ? 'Connecting...' : 'Connect Wallet'}
          </button>
        ) : !isCorrectNetwork ? (
          <button
            type="button"
            onClick={switchToFuji}
            disabled={isSwitchingNetwork}
            className="inline-flex cursor-pointer items-center justify-center rounded border border-soft-gold bg-light-secondary-container px-4 py-2 font-label text-label-lg text-light-on-secondary-container transition-colors duration-state-change hover:bg-secondary-90 disabled:opacity-60"
          >
            {isSwitchingNetwork ? 'Switching...' : 'Switch to Fuji'}
          </button>
        ) : isConnected && isCorrectNetwork && !isAuthenticated ? (
          <button
            type="button"
            onClick={signIn}
            disabled={isSigningIn}
            className="inline-flex cursor-pointer items-center justify-center rounded bg-light-primary px-4 py-2 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-primary-20 disabled:opacity-60"
          >
            {isSigningIn ? 'Signing In...' : 'Sign In with MetaMask'}
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              if (isAuthenticated) await logout();
              disconnectWallet();
            }}
            disabled={isLoggingOut}
            className="inline-flex cursor-pointer items-center justify-center rounded border border-light-outline-variant bg-pure-white px-4 py-2 font-label text-label-sm text-light-on-surface-variant transition-colors duration-state-change hover:bg-light-surface-container-low disabled:opacity-60"
          >
            {isLoggingOut
              ? 'Signing Out...'
              : isAuthenticated
                ? 'Sign Out'
                : 'Disconnect Wallet'}
          </button>
        )}

        {displayError && (
          <p className="font-body text-xs text-light-error" role="alert">
            {displayError}
          </p>
        )}
      </div>

      <p className="font-body text-body-sm text-light-on-surface-variant">
        Testnet environment: no real-money processing or live balances.
      </p>
    </aside>
  );
}
