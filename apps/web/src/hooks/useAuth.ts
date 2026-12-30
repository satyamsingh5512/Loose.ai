import { useCallback } from 'react';
import { useLogout, useMeQuery } from './api/auth';

/** Current user + sign-out helpers. `user === null` means signed out. */
export function useAuth() {
  const me = useMeQuery();
  const logout = useLogout();

  const signOut = useCallback(
    (opts: { everywhere?: boolean } = {}) => logout.mutateAsync(opts),
    [logout],
  );

  return {
    user: me.data ?? null,
    isLoading: me.isPending,
    isAuthenticated: Boolean(me.data),
    error: me.error,
    refetch: me.refetch,
    signOut,
    isSigningOut: logout.isPending,
  };
}
