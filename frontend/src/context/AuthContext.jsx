import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useWallet } from './WalletContext.jsx';
import {
  fetchCurrentUser,
  logoutSession,
  requestAuthNonce,
  verifyAuthSignature,
} from '../services/authApi.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { account, chainId, signer, isConnected, isCorrectNetwork } =
    useWallet();

  const [user, setUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [authError, setAuthError] = useState('');

  // Restore session cookie on startup without prompting MetaMask signature
  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((res) => {
        if (!active) return;
        setUser(res.authenticated ? res.user : null);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (active) setIsAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Invalidate authenticated session if connected MetaMask account switches to a different wallet
  useEffect(() => {
    if (!user || !account) return;
    if (account.toLowerCase() !== user.walletAddress.toLowerCase()) {
      setUser(null);
      setAuthError('Wallet account changed. Please sign in with the selected account.');
      logoutSession().catch(() => {});
    }
  }, [account, user]);

  const signIn = useCallback(async () => {
    if (!isConnected || !account || !signer) {
      setAuthError('Please connect your MetaMask wallet first.');
      return false;
    }
    if (!isCorrectNetwork) {
      setAuthError('Please switch to Avalanche Fuji (Chain ID 43113) before signing in.');
      return false;
    }

    setIsSigningIn(true);
    setAuthError('');
    try {
      const { nonce, message } = await requestAuthNonce(account, chainId);
      const signature = await signer.signMessage(message);
      const result = await verifyAuthSignature({
        walletAddress: account,
        chainId,
        message,
        nonce,
        signature,
      });
      setUser(result.user);
      return true;
    } catch (err) {
      const rejected =
        err?.code === 4001 || err?.code === 'ACTION_REJECTED';
      setAuthError(
        rejected
          ? 'Signature request was rejected in MetaMask.'
          : err?.message || 'Sign-in failed.'
      );
      return false;
    } finally {
      setIsSigningIn(false);
    }
  }, [account, chainId, isConnected, isCorrectNetwork, signer]);

  const logout = useCallback(async () => {
    setIsLoggingOut(true);
    setAuthError('');
    try {
      await logoutSession();
    } catch {
      // Clear client state even if session was already expired
    } finally {
      setUser(null);
      setIsLoggingOut(false);
    }
  }, []);

  const hasRole = useCallback(
    (role) => Boolean(user?.roles?.includes(role)),
    [user]
  );

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetchCurrentUser();
      setUser(res.authenticated ? res.user : null);
      return res.authenticated ? res.user : null;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      roles: user?.roles ?? [],
      activeRole: user?.activeRole ?? null,
      providerApproved: Boolean(user?.providerApproved),
      isAuthenticated: Boolean(user),
      isAuthLoading,
      isSigningIn,
      isLoggingOut,
      authError,
      signIn,
      logout,
      hasRole,
      refreshAuth,
      clearAuthError: () => setAuthError(''),
    }),
    [
      user,
      isAuthLoading,
      isSigningIn,
      isLoggingOut,
      authError,
      signIn,
      logout,
      hasRole,
      refreshAuth,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
