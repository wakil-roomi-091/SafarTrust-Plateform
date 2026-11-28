import BrandLogo from '../components/BrandLogo.jsx';
import { useWallet } from '../context/WalletContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { FUJI_CHAIN_ID, NETWORK_NAME } from '../contracts/config.js';

export default function AuthSignInPage({
  requiredRole,
  onNavigate,
}) {
  const {
    shortAddress,
    isMetaMaskInstalled,
    isConnected,
    isCorrectNetwork,
    isConnecting,
    isSwitchingNetwork,
    error: walletError,
    connectWallet,
    switchToFuji,
  } = useWallet();
  const { isSigningIn, authError, signIn } = useAuth();

  const displayError = authError || walletError;

  return (
    <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col justify-center px-4 py-12">
      <div className="mx-auto w-full max-w-md rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-6">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
          className="flex items-center gap-2.5 self-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
        >
          <BrandLogo size={28} />
          <span className="font-headline text-title-lg text-light-on-surface">
            SafarTrust
          </span>
        </a>

        <div className="flex flex-col gap-2">
          <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
            Wallet Authentication
          </span>
          <h1 className="font-headline text-headline-sm text-light-on-surface">
            Sign in with MetaMask
          </h1>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {requiredRole
              ? `Sign a one-time message on ${NETWORK_NAME} (Chain ${FUJI_CHAIN_ID}) to access the ${requiredRole} portal.`
              : `Connect your wallet and sign a one-time message on ${NETWORK_NAME} (Chain ${FUJI_CHAIN_ID}).`}
          </p>
        </div>

        <div className="rounded border border-light-outline-variant bg-light-surface-container-low p-4 flex flex-col gap-2 font-body text-body-sm">
          <div className="flex justify-between">
            <span className="text-light-on-surface-variant">Wallet</span>
            <span className="text-light-on-surface tabular-nums">
              {isConnected ? shortAddress : 'Not connected'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-light-on-surface-variant">Network</span>
            <span className="text-light-on-surface">
              {!isConnected
                ? '—'
                : isCorrectNetwork
                  ? `${NETWORK_NAME} (${FUJI_CHAIN_ID})`
                  : 'Wrong Network'}
            </span>
          </div>
        </div>

        {!isMetaMaskInstalled ? (
          <a
            href="https://metamask.io/download/"
            target="_blank"
            rel="noreferrer"
            className="w-full inline-flex items-center justify-center rounded bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20"
          >
            Install MetaMask
          </a>
        ) : !isConnected ? (
          <button
            type="button"
            onClick={connectWallet}
            disabled={isConnecting}
            className="w-full inline-flex cursor-pointer items-center justify-center rounded bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
          >
            {isConnecting ? 'Connecting...' : 'Connect MetaMask'}
          </button>
        ) : !isCorrectNetwork ? (
          <button
            type="button"
            onClick={switchToFuji}
            disabled={isSwitchingNetwork}
            className="w-full inline-flex cursor-pointer items-center justify-center rounded border border-soft-gold bg-light-secondary-container px-5 py-3 font-label text-label-lg text-light-on-secondary-container hover:bg-secondary-90 disabled:opacity-60"
          >
            {isSwitchingNetwork ? 'Switching...' : 'Switch to Fuji'}
          </button>
        ) : (
          <button
            type="button"
            onClick={signIn}
            disabled={isSigningIn}
            className="w-full inline-flex cursor-pointer items-center justify-center rounded bg-light-primary px-5 py-3 font-label text-label-lg text-light-on-primary hover:bg-primary-20 disabled:opacity-60"
          >
            {isSigningIn ? 'Signing In...' : 'Sign In with MetaMask'}
          </button>
        )}

        {displayError && (
          <p
            className="rounded border border-light-error/30 bg-light-surface px-3.5 py-2.5 font-body text-body-sm text-light-error"
            role="alert"
          >
            {displayError}
          </p>
        )}

        <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between text-sm">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="font-label text-label-sm text-light-on-surface-variant hover:text-light-primary"
          >
            Back to Home
          </a>
          <a
            href="/tourist/explore"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/tourist/explore');
            }}
            className="font-label text-label-sm text-light-primary hover:underline"
          >
            Explore Services
          </a>
        </div>
      </div>
    </div>
  );
}
