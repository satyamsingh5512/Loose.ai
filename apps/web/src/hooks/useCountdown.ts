import { useEffect, useState } from 'react';

/**
 * Counts down from `seconds` (set again to restart; `undefined`/0 = idle). Used to honour
 * `Retry-After` on rate-limited forms. Returns the whole seconds left.
 */
export function useCountdown(seconds: number | undefined, token: unknown = seconds): number {
  const [left, setLeft] = useState(seconds ?? 0);
  useEffect(() => {
    setLeft(seconds ?? 0);
    if (!seconds) return;
    const id = setInterval(() => {
      setLeft((n) => {
        if (n <= 1) {
          clearInterval(id);
          return 0;
        }
        return n - 1;
      });
    }, 1000);
    return () => clearInterval(id);
    // `token` restarts the countdown even when the same number arrives twice.
  }, [seconds, token]);
  return left;
}
