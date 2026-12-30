import type { Mode } from '@loose/shared';
import { useCallback } from 'react';
import { useUiStore } from '@/stores/uiStore';
import { useMeQuery, useUpdateMe } from './api/auth';

/**
 * Simple/Pro mode (spec §2.2): the user's default lives in User.preferredMode.
 * Toggling is optimistic; the server may reject it (e.g. a mode locked by org
 * policy, LSE-ORG-009) in which case we fall back to the server value.
 */
export function useMode() {
  const me = useMeQuery();
  const update = useUpdateMe();
  const pendingMode = useUiStore((s) => s.pendingMode);
  const setPendingMode = useUiStore((s) => s.setPendingMode);

  const mode: Mode = pendingMode ?? me.data?.preferredMode ?? 'SIMPLE';

  const setMode = useCallback(
    async (next: Mode) => {
      setPendingMode(next);
      try {
        await update.mutateAsync({ preferredMode: next });
      } finally {
        setPendingMode(null);
      }
    },
    [setPendingMode, update],
  );

  return { mode, isPro: mode === 'PRO', setMode, isSaving: update.isPending, error: update.error };
}
