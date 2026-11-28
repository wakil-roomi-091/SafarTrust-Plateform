import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '../context/WalletContext.jsx';
import {
  pendingWithdrawals,
  TX_STATES,
  withdraw,
} from '../services/escrowContract.js';

export default function PendingWithdrawalBanner() {
  const {
    account,
    chainId,
    signer,
    isConnected,
    isCorrectNetwork,
    connectWallet,
    switchToFuji,
  } = useWallet();

  const [amountWei, setAmountWei] = useState('0');
  const [amountAvax, setAmountAvax] = useState('0.0');
  const [loading, setLoading] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [txHash, setTxHash] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const loadBalance = useCallback(async () => {
    if (!account) {
      setAmountWei('0');
      setAmountAvax('0.0');
      return;
    }
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await pendingWithdrawals(account);
      setAmountWei(res.amountWei);
      setAmountAvax(res.amountAvax);
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to read pending withdrawal balance.');
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    loadBalance();
  }, [loadBalance]);

  if (!isConnected) {
    return null;
  }

  const hasWithdrawable = BigInt(amountWei || '0') > 0n;

  const handleWithdraw = async () => {
    if (!hasWithdrawable) return;
    setWithdrawing(true);
    setErrorMessage('');
    setStatusMessage('');
    setTxHash('');
    try {
      const result = await withdraw({
        signer,
        chainId,
        onStateChange: (info) => {
          if (info.txHash) setTxHash(info.txHash);
          if (info.state === TX_STATES.AWAITING_WALLET) {
            setStatusMessage('Confirm withdrawal in MetaMask...');
          } else if (
            info.state === TX_STATES.SUBMITTED ||
            info.state === TX_STATES.PENDING
          ) {
            setStatusMessage('Withdrawal submitted. Waiting for Fuji confirmation...');
          } else if (info.state === TX_STATES.CONFIRMED) {
            setStatusMessage('Withdrawal confirmed on Avalanche Fuji.');
          }
        },
      });
      if (result?.txHash) setTxHash(result.txHash);
      await loadBalance();
    } catch (err) {
      setErrorMessage(err?.message || 'Withdrawal failed.');
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <section className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="font-label text-label-sm uppercase tracking-wider text-secondary-40">
            Pull-Payment Escrow Balance
          </span>
          <div className="flex items-baseline gap-2">
            <span className="font-headline text-headline-sm text-light-on-surface tabular-nums">
              {loading ? 'Loading...' : `${amountAvax} AVAX`}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant">
              available to withdraw
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {!isConnected ? (
            <button
              type="button"
              onClick={connectWallet}
              className="cursor-pointer rounded border border-light-outline-variant bg-pure-white px-4 py-2 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low"
            >
              Connect Wallet
            </button>
          ) : !isCorrectNetwork ? (
            <button
              type="button"
              onClick={switchToFuji}
              className="cursor-pointer rounded border border-soft-gold bg-light-secondary-container px-4 py-2 font-label text-label-sm text-light-on-secondary-container hover:bg-secondary-90"
            >
              Switch to Fuji
            </button>
          ) : (
            <button
              type="button"
              onClick={handleWithdraw}
              disabled={!hasWithdrawable || withdrawing || loading}
              className="cursor-pointer rounded bg-light-primary px-4 py-2 font-label text-label-sm text-light-on-primary hover:bg-primary-20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {withdrawing ? 'Withdrawing...' : 'Withdraw AVAX'}
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className="rounded border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-body-sm text-light-on-surface">
            {statusMessage}
          </span>
          {txHash && (
            <a
              href={`https://testnet.snowtrace.io/tx/${txHash}`}
              target="_blank"
              rel="noreferrer"
              className="font-label text-label-sm text-light-primary hover:underline"
            >
              View on Snowtrace
            </a>
          )}
        </div>
      )}

      {errorMessage && (
        <p
          className="rounded border border-light-error/30 bg-light-surface px-3.5 py-2 font-body text-body-sm text-light-error"
          role="alert"
        >
          {errorMessage}
        </p>
      )}
    </section>
  );
}
