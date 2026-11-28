import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ethers } from 'ethers';
import {
  FUJI_CHAIN_ID,
  FUJI_CHAIN_ID_HEX,
  FUJI_NETWORK_PARAMS,
} from '../contracts/config';

const WalletContext = createContext(null);

export function formatAddress(address) {
  if (!address) return '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function WalletProvider({ children }) {
  const [account, setAccount] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSwitchingNetwork, setIsSwitchingNetwork] = useState(false);
  const [error, setError] = useState('');

  const isMetaMaskInstalled =
    typeof window !== 'undefined' && Boolean(window.ethereum);

  const isCorrectNetwork = chainId === FUJI_CHAIN_ID;

  const resetWalletState = useCallback(() => {
    setAccount(null);
    setChainId(null);
    setProvider(null);
    setSigner(null);
    setError('');
  }, []);

  const syncWallet = useCallback(async (requestedAccounts) => {
    if (typeof window === 'undefined' || !window.ethereum) {
      resetWalletState();
      return;
    }

    const browserProvider = new ethers.BrowserProvider(window.ethereum);
    const accounts =
      requestedAccounts ?? (await browserProvider.send('eth_accounts', []));

    if (!accounts || accounts.length === 0) {
      resetWalletState();
      return;
    }

    const network = await browserProvider.getNetwork();
    const nextSigner = await browserProvider.getSigner();
    const signerAddress = await nextSigner.getAddress();

    setProvider(browserProvider);
    setSigner(nextSigner);
    setAccount(signerAddress);
    setChainId(Number(network.chainId));
    setError('');
  }, [resetWalletState]);

  const connectWallet = useCallback(async () => {
    if (!isMetaMaskInstalled) {
      setError('MetaMask is not installed. Please install MetaMask to continue.');
      return;
    }

    setIsConnecting(true);
    setError('');
    try {
      const accounts = await window.ethereum.request({
        method: 'eth_requestAccounts',
      });
      await syncWallet(accounts);
    } catch (err) {
      setError(
        err?.code === 4001
          ? 'Connection request was rejected in MetaMask.'
          : err?.message || 'Failed to connect wallet.'
      );
    } finally {
      setIsConnecting(false);
    }
  }, [isMetaMaskInstalled, syncWallet]);

  const disconnectWallet = useCallback(() => {
    resetWalletState();
  }, [resetWalletState]);

  const switchToFuji = useCallback(async () => {
    if (!isMetaMaskInstalled) {
      setError('MetaMask is not installed.');
      return;
    }

    setIsSwitchingNetwork(true);
    setError('');
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: FUJI_CHAIN_ID_HEX }],
      });
      await syncWallet();
    } catch (switchErr) {
      if (switchErr?.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [FUJI_NETWORK_PARAMS],
          });
          await syncWallet();
        } catch (addErr) {
          setError(
            addErr?.message || 'Failed to add Avalanche Fuji Testnet to MetaMask.'
          );
        }
      } else {
        setError(
          switchErr?.code === 4001
            ? 'Network switch was rejected in MetaMask.'
            : switchErr?.message || 'Failed to switch network.'
        );
      }
    } finally {
      setIsSwitchingNetwork(false);
    }
  }, [isMetaMaskInstalled, syncWallet]);

  useEffect(() => {
    if (!isMetaMaskInstalled) return;

    const handleAccountsChanged = (accounts) => {
      if (!accounts || accounts.length === 0) {
        resetWalletState();
      } else {
        syncWallet(accounts).catch((err) => {
          setError(err?.message || 'Failed to update account.');
        });
      }
    };

    const handleChainChanged = () => {
      if (account) {
        syncWallet().catch((err) => {
          setError(err?.message || 'Failed to update network.');
        });
      } else {
        window.ethereum
          .request({ method: 'eth_chainId' })
          .then((hexId) => setChainId(parseInt(hexId, 16)))
          .catch(() => {});
      }
    };

    window.ethereum.on('accountsChanged', handleAccountsChanged);
    window.ethereum.on('chainChanged', handleChainChanged);

    return () => {
      window.ethereum.removeListener('accountsChanged', handleAccountsChanged);
      window.ethereum.removeListener('chainChanged', handleChainChanged);
    };
  }, [account, isMetaMaskInstalled, resetWalletState, syncWallet]);

  const value = useMemo(
    () => ({
      account,
      shortAddress: formatAddress(account),
      chainId,
      provider,
      signer,
      isMetaMaskInstalled,
      isConnected: Boolean(account),
      isCorrectNetwork,
      isConnecting,
      isSwitchingNetwork,
      error,
      connectWallet,
      disconnectWallet,
      switchToFuji,
    }),
    [
      account,
      chainId,
      provider,
      signer,
      isMetaMaskInstalled,
      isCorrectNetwork,
      isConnecting,
      isSwitchingNetwork,
      error,
      connectWallet,
      disconnectWallet,
      switchToFuji,
    ]
  );

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used within a WalletProvider');
  }
  return ctx;
}
