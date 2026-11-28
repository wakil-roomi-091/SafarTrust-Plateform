import { useEffect, useRef } from 'react';

/**
 * Conservative periodic polling + refresh-on-focus hook.
 * Never submits transactions; prevents overlapping in-flight refreshes.
 */
export function useAutoRefresh(refreshFn, { intervalMs = 30000, enabled = true } = {}) {
  const inFlightRef = useRef(false);
  const fnRef = useRef(refreshFn);
  fnRef.current = refreshFn;

  useEffect(() => {
    if (!enabled || typeof fnRef.current !== 'function') return undefined;

    const trigger = async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await fnRef.current();
      } catch {
        // Callers handle their own error state
      } finally {
        inFlightRef.current = false;
      }
    };

    const handleFocus = () => {
      trigger();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        trigger();
      }
    };

    const timer =
      intervalMs > 0 ? window.setInterval(trigger, intervalMs) : null;

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timer !== null) window.clearInterval(timer);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, intervalMs]);
}
